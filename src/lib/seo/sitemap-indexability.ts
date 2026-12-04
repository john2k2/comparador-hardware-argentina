import type { SupabaseClient } from '@supabase/supabase-js';
import { mapDbGuideProduct, mapDbProduct } from '@/lib/persistence/product-read-mapper';
import type { DbProductRow } from '@/lib/persistence/product-read-types';
import { canRedirectToCanonicalProduct, mergeCanonicalDetailOffers } from '@/lib/persistence/product-detail-offers';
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
  id, name, category, brand, model, normalized_title, canonical_product_key, specs, updated_at,
  product_prices (store_id, url, price, stock, last_updated, identity_review, source_identity)
`;

export type SitemapProductDecision = 'index' | 'noindex' | 'redirect' | 'not-found' | 'unknown';

type CanonicalCandidateRow = Pick<DbProductRow, 'id' | 'name' | 'category' | 'specs' | 'updated_at'>;

function compareCandidates(first: CanonicalCandidateRow, second: CanonicalCandidateRow): number {
  // order('updated_at', desc).order('id', asc), como readCanonicalProductIdByKey. Los ids se comparan
  // por código; PostgreSQL puede usar otra collation, pero sólo pesa si dos candidatos empatan en fecha.
  const byDate = Date.parse(second.updated_at) - Date.parse(first.updated_at);
  if (byDate) return byDate;
  return first.id < second.id ? -1 : first.id > second.id ? 1 : 0;
}

/**
 * Decisión pura de la ficha para una URL del sitemap.
 * `relatedRows` son todas las filas cuya canonical_product_key es la clave mapeada de la base
 * (cualquier categoría); `undefined` cuando esa lectura no está completa.
 */
export function decideSitemapProduct(
  id: string,
  baseRow: DbProductRow | undefined,
  relatedRows: DbProductRow[] | undefined,
): SitemapProductDecision {
  if (!baseRow) return 'not-found';
  const base = mapDbProduct(baseRow);
  const key = base.canonicalProductKey;
  let detail = base;
  let canonicalId: string | null = null;
  if (key) {
    if (!relatedRows) return 'unknown';
    const candidates = relatedRows.filter((row) => row.id.startsWith('agrupado-'))
      .sort(compareCandidates)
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
    if (sameCategory.length > DETAIL_RELATED_LIMIT) return 'not-found';
    detail = mergeCanonicalDetailOffers(base, sameCategory.map(mapDbGuideProduct));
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

/** Filas por clave; si la respuesta llega llena se parte el lote. Una sola clave llena queda sin decidir. */
async function readRowsByKeys(
  supabase: SupabaseClient,
  keys: string[],
  signal: AbortSignal,
  complete: Map<string, DbProductRow[]>,
  report: SitemapReadReport,
): Promise<void> {
  const { data, error } = await supabase.from('products').select(SITEMAP_DECISION_SELECT)
    .in('canonical_product_key', keys).order('id').limit(REST_MAX_ROWS).abortSignal(signal);
  if (error || !Array.isArray(data)) throw new Error(`sitemap indexability keys: ${error?.message ?? 'invalid response'}`);
  report.relatedRows = (report.relatedRows ?? 0) + data.length;
  if (data.length >= REST_MAX_ROWS) {
    if (keys.length === 1) return;
    const middle = Math.ceil(keys.length / 2);
    await readRowsByKeys(supabase, keys.slice(0, middle), signal, complete, report);
    await readRowsByKeys(supabase, keys.slice(middle), signal, complete, report);
    return;
  }
  for (const key of keys) complete.set(key, []);
  for (const row of data as unknown as DbProductRow[]) {
    if (row.canonical_product_key) complete.get(row.canonical_product_key)?.push(row);
  }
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
  const keys = [...new Set([...baseRows.values()]
    .map((row) => mapDbProduct(row).canonicalProductKey)
    .filter((key): key is string => Boolean(key)))];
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
    const key = baseRow ? mapDbProduct(baseRow).canonicalProductKey : undefined;
    decisions.set(id, decideSitemapProduct(id, baseRow, key ? related.get(key) : undefined));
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

export type SitemapReadPhases = { idsMs: number; keysMs: number; keyCount: number; relatedRows: number };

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
  };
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
    + `; keyCount=${reads.keyCount}; relatedRows=${reads.relatedRows}` : '';
  return `${filter}; dropped=${dropped}; undecided=${undecided}; ${ms}${phases}`;
}
