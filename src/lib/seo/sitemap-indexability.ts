import type { SupabaseClient } from '@supabase/supabase-js';
import { mapDbGuideProduct, mapDbProduct } from '@/lib/persistence/product-read-mapper';
import type { Product } from '@/lib/types';
import type { DbProductRow } from '@/lib/persistence/product-read-types';
import { asRedirectedSibling, canRedirectToCanonicalProduct, isValidCanonicalRedirect, mergeCanonicalDetailOffers, shareExactProductVariant } from '@/lib/persistence/product-detail-offers';
import { compareCanonicalCandidates } from '@/lib/persistence/canonical-order';
import { getAvailableComparableStorePrices } from '@/lib/price-utils';
import { decideProductPageIndexing } from './product-indexing';
import { isD1CatalogEnabled } from '@/lib/catalog/catalog-backend';
import { getServerSupabaseReadClient } from '@/lib/server/supabase-server';
import { logger } from '@/lib/logger';

// El sitemap sale de una RPC que cuenta tiendas en SQL; la ficha decide con las reglas de identidad
// de TypeScript y con las ofertas del agrupado canónico. En una muestra del 03/12/2026 (202 de 4.022
// URLs) el 17 % de las URLs del sitemap eran noindex y el 4 % redirigía con 308. Estas reglas no se
// pueden copiar en SQL, así que se repite acá la misma decisión que toma la ficha, en lote:
// - fila base: readProductByIdFromDatabase (mapDbProduct);
// - redirección: readCanonicalProductIdByKey (candidatos agrupados por la clave ya mapeada, 20 primeros);
// - ofertas: readProductDetailByIdFromDatabase (misma clave y categoría, hasta 200 filas);
// - indexación: decideProductPageIndexing con las tiendas comparables disponibles.

/** Mismos topes que las lecturas de la ficha en product-read.ts. */
const DETAIL_RELATED_LIMIT = 200;
const CANONICAL_CANDIDATE_LIMIT = 20;
/** PostgREST corta cada respuesta en 1.000 filas: una respuesta llena puede estar truncada. */
const REST_MAX_ROWS = 1000;
/**
 * Lotes por largo de URL: en el VPS la lectura pasa por nginx (`api-nginx.conf`), que corta la línea
 * del pedido en 8 KB, y PostgREST repite la consulta en Content-Location (buffer de 16 KB). Con el
 * `select` completo de la ficha 3.500 caracteres de valores ya dejaban margen; el recorte de abajo es
 * más corto. Otras lecturas por id usan 40.
 */
const CHUNK_MAX_CHARS = 3_500;
const CHUNK_MAX_ITEMS = 50;
const READ_CONCURRENCY = 4;
/**
 * Columnas que usa la decisión, tanto de la fila base como de las filas del agrupado:
 * - fila: id, nombre, categoría y specs (candidatos y variante exacta), fecha (orden de candidatos) y lo
 *   que mapDbProduct usa para recalcular la clave (título normalizado, marca, modelo, clave guardada);
 * - ofertas: tienda, URL, precio, stock, fecha de observación, dictamen de identidad e identidad de la
 *   fuente, que es todo lo que miran getAvailableComparableStorePrices y mergeCanonicalDetailOffers.
 * La ficha lee PRODUCT_SELECT_FIELDS completo (`product_prices (*)`, descripción, imagen, estadísticas):
 * este recorte vive sólo en el sitemap. Lo que falta el mapeo lo rellena (descripción → nombre, imagen
 * genérica, fechas, cuotas) y la regla de indexación no lo mira. Lo cuida la prueba de paridad, que
 * proyecta cada lectura según su `select`.
 */
export const SITEMAP_DECISION_SELECT = `
  id, name, category, brand, model, normalized_title, canonical_product_key, specs, created_at, updated_at, canonical_redirect_id,
  product_prices (store_id, url, price, stock, last_updated, identity_review, source_identity)
`;

export type SitemapProductDecision = 'index' | 'noindex' | 'redirect' | 'not-found' | 'unknown';

type CanonicalCandidateRow = Pick<DbProductRow, 'id' | 'name' | 'category' | 'specs' | 'created_at' | 'canonical_redirect_id'>;

/**
 * El orden de canonical-order.ts, como readCanonicalProductIdByKey, el lector D1 y la RPC del sitemap:
 * sin las duplicadas con redirección guardada, created_at asc y después id. Nunca updated_at, que
 * cambia con cada escritura. Los ids se comparan por código; PostgreSQL puede usar otra collation,
 * pero sólo pesa si dos candidatos empatan en fecha. La fecha se lee una vez por fila: con
 * Date.parse dentro del comparador, ordenar era el 8 % de la CPU.
 */
function sortCandidates<T extends CanonicalCandidateRow>(rows: T[]): T[] {
  return rows.filter((row) => !row.canonical_redirect_id)
    .map((row) => ({ row, order: { id: row.id, createdAt: Date.parse(row.created_at) } }))
    .sort((first, second) => compareCanonicalCandidates(first.order, second.order))
    .map(({ row }) => row);
}

/**
 * Clave canónica de una fila tal como la calcula la ficha, sin mapear sus ofertas: la clave sale del
 * nombre, la categoría, el título, la marca, el modelo y la clave guardada, nunca de los precios, y
 * mapear los precios (evidencia de identidad por oferta, estadísticas) es lo caro.
 */
export function sitemapIdentityKey(row: DbProductRow): string | undefined {
  return mapDbProduct({ ...row, product_prices: [] }).canonicalProductKey;
}

/**
 * Decisión pura de la ficha para una URL del sitemap.
 * `relatedRows` son todas las filas cuya canonical_product_key es la clave mapeada de la base
 * (cualquier categoría); `undefined` cuando esa lectura no está completa.
 * `redirect.target` es la fila a la que redirige la base si tiene canonical_redirect_id (null si no
 * existe); `redirect.losers`, las duplicadas que redirigen a la base, cuyas tiendas suma la ficha.
 */
export function decideSitemapProduct(
  id: string,
  baseRow: DbProductRow | undefined,
  relatedRows: DbProductRow[] | undefined,
  // La ficha ya mapeada, si quien llama la tiene. Medido el 03/12/2026: conviene mapearla justo antes
  // de decidir, porque deja calientes las cachés de identidad por texto (256 entradas) que usan las
  // comparaciones con sus filas hermanas; mapear todas las fichas antes duplicaba el tiempo.
  mappedBase?: Product,
  redirect: { target?: DbProductRow | null; losers?: DbProductRow[] } = {},
): SitemapProductDecision {
  if (!baseRow) return 'not-found';
  const base = mappedBase ?? mapDbProduct(baseRow);
  if (base.canonicalRedirectId) {
    // Como readCanonicalProductIdForProductId: un salto válido es 308; si no, noindex (canonical-duplicate).
    // La página sólo busca la canónica de una ficha con clave: sin clave no hay 308.
    if (!base.canonicalProductKey) return 'noindex';
    if (redirect.target === undefined) return 'unknown';
    return isValidCanonicalRedirect(base, redirect.target ? mapDbProduct(redirect.target) : null) ? 'redirect' : 'noindex';
  }
  const key = base.canonicalProductKey;
  let detail = base;
  let canonicalId: string | null = null;
  if (key) {
    if (!relatedRows) return 'unknown';
    const candidates = sortCandidates(relatedRows.filter((row) => row.id.startsWith('agrupado-')))
      .slice(0, CANONICAL_CANDIDATE_LIMIT);
    // La ficha pasa la fila cruda: specs null no es lo mismo que ausente para las reglas de RAM.
    canonicalId = candidates.find((candidate) => canRedirectToCanonicalProduct(base, {
      name: candidate.name,
      category: candidate.category as typeof base.category,
      specs: candidate.specs as typeof base.specs,
      canonicalProductKey: key,
    }))?.id ?? null;
    // La ficha redirige con 308 a la variante canónica.
    if (canonicalId && canonicalId !== id) return 'redirect';
    const sameCategory = relatedRows.filter((row) => row.category === base.category)
      .sort((first, second) => (first.id < second.id ? -1 : first.id > second.id ? 1 : 0));
    // Con más de 200 filas la ficha no arma el detalle (error): no es una URL para el sitemap.
    // Cuentan todas, también las que no tienen ofertas.
    if (sameCategory.length > DETAIL_RELATED_LIMIT) return 'not-found';
    // Al combinar sólo se suman precios de filas de la misma variante exacta. Una fila sin ofertas no
    // aporta nada, y la variante (nombre, categoría, clave y specs, nunca precios) se comprueba con un
    // mapeo sin ofertas: sólo se mapean completas las que la comparten. mergeCanonicalDetailOffers
    // vuelve a comprobarla con la fila completa, así que el resultado es el mismo.
    const sameVariant = sameCategory.filter((row) => row.product_prices?.length
      && shareExactProductVariant(base, mapDbGuideProduct({ ...row, product_prices: [] })));
    // Duplicadas que redirigen a esta ficha con otra clave guardada: como readProductDetailByIdFromDatabase.
    const seen = new Set(sameCategory.map((row) => row.id));
    const losers = (redirect.losers ?? []).filter((row) => row.category === base.category && !seen.has(row.id));
    if (losers.length > DETAIL_RELATED_LIMIT) return 'not-found';
    detail = mergeCanonicalDetailOffers(base, [...sameVariant.map(mapDbGuideProduct),
      ...losers.filter((row) => row.product_prices?.length).map((row) => asRedirectedSibling(mapDbGuideProduct(row), base))]);
  }
  const decision = decideProductPageIndexing({
    product: detail,
    resolvedCanonicalId: canonicalId ?? id,
    comparableStoreCount: getAvailableComparableStorePrices(detail.prices, detail).length,
  });
  return decision.status === 'index' ? 'index' : decision.status === 'noindex' ? 'noindex' : 'not-found';
}

export function chunkForInFilter(values: string[], maxChars = CHUNK_MAX_CHARS, maxItems = CHUNK_MAX_ITEMS): string[][] {
  const chunks: string[][] = [];
  let current: string[] = [], size = 0;
  for (const value of values) {
    // Largo tal como viaja en la URL, con la coma que lo separa.
    const length = encodeURIComponent(value).length + 3;
    if (current.length && (current.length >= maxItems || size + length > maxChars)) { chunks.push(current); current = []; size = 0; }
    current.push(value); size += length;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

/**
 * Lecturas que fallaron o no llegaron a hacerse antes del plazo, y cuánto tardó cada fase:
 * por id (filas base) y por clave (filas del agrupado), con cuántas claves y filas trajo la segunda.
 */
export type SitemapReadReport = {
  failedReads: number;
  firstError?: string;
  idsMs?: number;
  keysMs?: number;
  keyCount?: number;
  relatedRows?: number;
  /** Filas del agrupado más grande leído completo (una clave que llena una respuesta cuenta 1.000). */
  largestGroup?: number;
  largestGroupKey?: string;
};

/**
 * Corre las lecturas de a `limit`. Una lectura que falla no corta las demás: deja sus ids sin decidir.
 * Con el plazo vencido no se empiezan lecturas nuevas.
 */
async function eachLimited<T>(values: T[], limit: number, signal: AbortSignal, report: SitemapReadReport,
  task: (value: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, values.length) }, async () => {
    while (next < values.length) {
      const value = values[next++];
      try {
        signal.throwIfAborted();
        await task(value);
      } catch (error) {
        report.failedReads += 1;
        report.firstError ??= error instanceof Error ? error.message : String(error);
      }
    }
  }));
}

/** Las filas llegan recortadas a SITEMAP_DECISION_SELECT: sirven para decidir, no para mostrar una ficha. */
async function readRowsById(supabase: SupabaseClient, ids: string[], signal: AbortSignal): Promise<DbProductRow[]> {
  const { data, error } = await supabase.from('products').select(SITEMAP_DECISION_SELECT)
    .in('id', ids).abortSignal(signal);
  if (error || !Array.isArray(data)) throw new Error(`sitemap indexability ids: ${error?.message ?? 'invalid response'}`);
  return data as unknown as DbProductRow[];
}

/** Duplicadas que redirigen a alguna de estas fichas (canonical_redirect_id). */
async function readRowsRedirectingTo(supabase: SupabaseClient, ids: string[], signal: AbortSignal): Promise<DbProductRow[]> {
  const { data, error } = await supabase.from('products').select(SITEMAP_DECISION_SELECT)
    .in('canonical_redirect_id', ids).abortSignal(signal);
  if (error || !Array.isArray(data)) throw new Error(`sitemap indexability redirects: ${error?.message ?? 'invalid response'}`);
  return data as unknown as DbProductRow[];
}

function noteGroup(report: SitemapReadReport, key: string, rows: number): void {
  if (rows > (report.largestGroup ?? 0)) { report.largestGroup = rows; report.largestGroupKey = key; }
}

/**
 * Filas por clave, ordenadas por clave y después por id: las filas de una clave vienen juntas.
 * Si la respuesta llega llena (PostgREST corta en 1.000), toda clave que aparece antes de la última
 * fila está completa; sólo se vuelven a pedir la última clave (puede estar cortada) y las que no
 * aparecieron (pueden estar después del corte). Antes se partía el lote en mitades y cada nivel
 * volvía a traer 1.000 filas: en la página 0, 9.750–11.750 filas leídas contra ~3.000 en las demás.
 * No compara textos en JavaScript (la collation de PostgreSQL puede ordenar distinto): sólo mira
 * qué claves vinieron. Una clave que sola llena la respuesta no entra y queda sin decidir.
 */
async function readRowsByKeys(
  supabase: SupabaseClient,
  keys: string[],
  signal: AbortSignal,
  complete: Map<string, DbProductRow[]>,
  report: SitemapReadReport,
): Promise<void> {
  const { data, error } = await supabase.from('products').select(SITEMAP_DECISION_SELECT)
    .in('canonical_product_key', keys).order('canonical_product_key').order('id').limit(REST_MAX_ROWS).abortSignal(signal);
  if (error || !Array.isArray(data)) throw new Error(`sitemap indexability keys: ${error?.message ?? 'invalid response'}`);
  report.relatedRows = (report.relatedRows ?? 0) + data.length;
  const rows = data as unknown as DbProductRow[];
  const byKey = new Map<string, DbProductRow[]>();
  for (const row of rows) {
    if (!row.canonical_product_key) continue;
    const group = byKey.get(row.canonical_product_key);
    if (group) group.push(row); else byKey.set(row.canonical_product_key, [row]);
  }
  if (rows.length < REST_MAX_ROWS) {
    for (const key of keys) {
      const group = byKey.get(key) ?? [];
      complete.set(key, group);
      noteGroup(report, key, group.length);
    }
    return;
  }
  const lastKey = rows[rows.length - 1].canonical_product_key;
  for (const [key, group] of byKey) {
    if (key === lastKey) continue;
    complete.set(key, group);
    noteGroup(report, key, group.length);
  }
  // Si la última clave es la única que vino, ella sola llena la respuesta: no entra y se sigue sin ella.
  const alone = byKey.size === 1;
  if (alone && lastKey) noteGroup(report, lastKey, REST_MAX_ROWS);
  const pending = keys.filter((key) => !byKey.has(key) || (key === lastKey && !alone));
  if (pending.length) await readRowsByKeys(supabase, pending, signal, complete, report);
}

/**
 * Lee en lote lo que la ficha necesita y devuelve su decisión para cada id.
 * Un lote que falla o queda afuera del plazo deja sus ids en 'unknown' (nunca 'not-found') y se
 * cuenta en `report`; los demás lotes se deciden igual.
 */
export async function readSitemapProductDecisions(
  supabase: SupabaseClient,
  ids: string[],
  signal: AbortSignal,
  report: SitemapReadReport = { failedReads: 0 },
): Promise<Map<string, SitemapProductDecision>> {
  const uniqueIds = [...new Set(ids)];
  const baseRows = new Map<string, DbProductRow>();
  const readIds = new Set<string>();
  const idsStartedAt = Date.now();
  await eachLimited(chunkForInFilter(uniqueIds), READ_CONCURRENCY, signal, report, async (part) => {
    for (const row of await readRowsById(supabase, part, signal)) baseRows.set(row.id, row);
    for (const id of part) readIds.add(id);
  });
  report.idsMs = Date.now() - idsStartedAt;
  // Una sola clave por fila base (mapeo sin ofertas, lo barato): sirve para las perdedoras y para las claves.
  const keyById = new Map([...baseRows.values()].map((row) => [row.id, sitemapIdentityKey(row)]));
  // Destinos de las duplicadas (para validar el salto) y duplicadas que apuntan a cada ficha con clave
  // (para sumar sus tiendas; sin clave la ficha no suma nada), como en la ficha. Un lote fallido deja
  // sus ids en 'unknown'.
  const targetIds = [...new Set([...baseRows.values()].map((row) => row.canonical_redirect_id)
    .filter((target): target is string => Boolean(target)))];
  const targets = new Map<string, DbProductRow>(), targetsRead = new Set<string>();
  const losersByTarget = new Map<string, DbProductRow[]>(), losersRead = new Set<string>();
  await eachLimited(chunkForInFilter(targetIds), READ_CONCURRENCY, signal, report, async (part) => {
    for (const row of await readRowsById(supabase, part, signal)) targets.set(row.id, row);
    for (const target of part) targetsRead.add(target);
  });
  const keyedIds = [...baseRows.values()].filter((row) => !row.canonical_redirect_id && keyById.get(row.id)).map((row) => row.id);
  await eachLimited(chunkForInFilter(keyedIds), READ_CONCURRENCY, signal, report, async (part) => {
    for (const row of await readRowsRedirectingTo(supabase, part, signal)) {
      const group = losersByTarget.get(row.canonical_redirect_id!);
      if (group) group.push(row); else losersByTarget.set(row.canonical_redirect_id!, [row]);
    }
    for (const id of part) losersRead.add(id);
  });
  const keys = [...new Set([...keyById.values()].filter((key): key is string => Boolean(key)))];
  report.keyCount = keys.length;
  const related = new Map<string, DbProductRow[]>();
  const keysStartedAt = Date.now();
  await eachLimited(chunkForInFilter(keys), READ_CONCURRENCY, signal, report,
    (part) => readRowsByKeys(supabase, part, signal, related, report));
  report.keysMs = Date.now() - keysStartedAt;
  const decisions = new Map<string, SitemapProductDecision>();
  for (const id of uniqueIds) {
    if (!readIds.has(id)) { decisions.set(id, 'unknown'); continue; }
    const baseRow = baseRows.get(id);
    // Una sola vez por ficha, justo antes de decidir (ver decideSitemapProduct).
    const base = baseRow ? mapDbProduct(baseRow) : undefined;
    const key = base?.canonicalProductKey;
    if (key && !base?.canonicalRedirectId && !losersRead.has(id)) { decisions.set(id, 'unknown'); continue; }
    const targetId = baseRow?.canonical_redirect_id;
    const target = !targetId ? undefined : targetsRead.has(targetId) ? targets.get(targetId) ?? null : undefined;
    decisions.set(id, decideSitemapProduct(id, baseRow, key ? related.get(key) : undefined, base,
      { target, losers: losersByTarget.get(id) ?? [] }));
  }
  return decisions;
}

/**
 * Presupuesto de la ruta del sitemap: la RPC de la página más el filtro. El Worker del catálogo
 * corta a los 15 s; quedan 3 s para armar el XML y cruzar el túnel.
 * Medido el 03/12/2026 sin cachés: la página tarda 3,5–7,0 s en total y el índice (sólo la RPC de
 * conteo) 1,0–1,6 s, así que el filtro ronda 3–5,5 s. Con el plazo fijo de 5 s, el primer pedido
 * de la página 1 tras el despliegue salió sin filtrar (`skipped`) y quedó en la caché del borde.
 */
export const SITEMAP_ROUTE_BUDGET_MS = 12_000;
/** Con menos tiempo que esto no vale la pena empezar a leer. */
export const SITEMAP_FILTER_MIN_MS = 1_000;

/** Plazo del filtro: lo que le queda al presupuesto de la ruta después de la RPC de la página. */
export function sitemapFilterTimeoutMs(elapsedMs: number): number {
  return Math.max(0, Math.min(SITEMAP_ROUTE_BUDGET_MS, SITEMAP_ROUTE_BUDGET_MS - elapsedMs));
}

export type IndexableSitemapRows<T extends { id: string }> = {
  rows: T[];
  /** applied: se decidió todo lo que se pudo leer; partial: algunos lotes fallaron o no entraron en el plazo. */
  filter: 'applied' | 'partial' | 'skipped';
  dropped: number;
  /** Fichas conservadas sin decisión (lote que falló o agrupado que no entra en una respuesta). */
  undecided: number;
  /** Duración del filtro, para medirlo en producción desde la cabecera. */
  elapsedMs: number;
  /** Duración de cada fase de lectura, para decidir con datos entre más paralelismo o lecturas más livianas. */
  reads?: SitemapReadPhases;
};

export type SitemapReadPhases = {
  idsMs: number; keysMs: number; keyCount: number; relatedRows: number; largestGroup: number;
  /** Sólo cuando el agrupado pasa las 200 filas de la ficha: la clave a revisar en el emparejamiento. */
  largestGroupKey?: string;
};

/**
 * Deja en la página del sitemap sólo las fichas que la ficha misma declararía indexables.
 * Si no se pudo leer nada devuelve la página sin filtrar (como antes): un sitemap con algunas URLs
 * noindex es mejor que un 503. Si se pudo leer una parte, saca lo decidido y conserva el resto.
 */
export async function keepIndexableSitemapRows<T extends { id: string }>(
  rows: T[],
  { timeoutMs = SITEMAP_ROUTE_BUDGET_MS, now = Date.now }: { timeoutMs?: number; now?: () => number } = {},
): Promise<IndexableSitemapRows<T>> {
  const startedAt = now();
  const skipped = () => ({ rows, filter: 'skipped' as const, dropped: 0, undecided: rows.length, elapsedMs: now() - startedAt });
  // El lector SQL (D1/Mac) no está en producción; conserva su universo sin este filtro.
  if (rows.length === 0 || isD1CatalogEnabled()) return skipped();
  const supabase = getServerSupabaseReadClient();
  if (!supabase || timeoutMs < SITEMAP_FILTER_MIN_MS) return skipped();
  const report: SitemapReadReport = { failedReads: 0 };
  let decisions: Map<string, SitemapProductDecision>;
  try {
    decisions = await readSitemapProductDecisions(supabase, rows.map((row) => row.id), AbortSignal.timeout(timeoutMs), report);
  } catch (error) {
    report.failedReads += 1;
    report.firstError ??= error instanceof Error ? error.message : String(error);
    decisions = new Map();
  }
  let undecided = 0;
  const kept = rows.filter((row) => {
    const decision = decisions.get(row.id) ?? 'unknown';
    if (decision === 'unknown') undecided += 1;
    return decision === 'index' || decision === 'unknown';
  });
  const elapsedMs = now() - startedAt;
  const reads: SitemapReadPhases | undefined = report.idsMs === undefined ? undefined : {
    idsMs: report.idsMs, keysMs: report.keysMs ?? 0, keyCount: report.keyCount ?? 0, relatedRows: report.relatedRows ?? 0,
    largestGroup: report.largestGroup ?? 0,
    ...((report.largestGroup ?? 0) > DETAIL_RELATED_LIMIT && report.largestGroupKey ? { largestGroupKey: report.largestGroupKey } : {}),
  };
  // Un agrupado con más filas que las que la ficha arma suele ser una clave mal emparejada: queda en el
  // registro del servidor y en la cabecera (nadie lee el registro sin acceso al VPS). El sitemap sólo lo deja afuera.
  if ((report.largestGroup ?? 0) > DETAIL_RELATED_LIMIT) {
    logger.warn('Agrupado grande en el sitemap', { key: report.largestGroupKey, rows: report.largestGroup });
  }
  if (report.failedReads > 0) {
    logger.warn('Filtro de indexación del sitemap incompleto', { failedReads: report.failedReads, error: report.firstError, undecided, elapsedMs });
    // Sin ninguna ficha decidida no hubo filtro: se dice `skipped` para que el borde no lo tome por bueno.
    if (undecided === rows.length) return skipped();
  }
  return { rows: kept, filter: report.failedReads > 0 ? 'partial' : 'applied', dropped: rows.length - kept.length, undecided, elapsedMs, reads };
}

/** Cabecera para medir el filtro en producción. El Worker del catálogo mira sólo la primera palabra. */
export function sitemapFilterHeader({ filter, dropped, undecided, elapsedMs, reads }: IndexableSitemapRows<{ id: string }>): string {
  const ms = `ms=${Math.round(elapsedMs)}`;
  if (filter === 'skipped') return `skipped; ${ms}`;
  const phases = reads ? `; idsMs=${Math.round(reads.idsMs)}; keysMs=${Math.round(reads.keysMs)}`
    + `; keyCount=${reads.keyCount}; relatedRows=${reads.relatedRows}; largestGroup=${reads.largestGroup}`
    // La clave va codificada: una cabecera sólo admite ASCII y la clave puede traer `;` o acentos.
    + (reads.largestGroupKey ? `; largestGroupKey=${encodeURIComponent(reads.largestGroupKey)}` : '') : '';
  return `${filter}; dropped=${dropped}; undecided=${undecided}; ${ms}${phases}`;
}
