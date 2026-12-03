import type { SupabaseClient } from '@supabase/supabase-js';
import { mapDbGuideProduct, mapDbProduct } from '@/lib/persistence/product-read-mapper';
import { PRODUCT_SELECT_FIELDS } from '@/lib/persistence/product-read-helpers';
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
 * `select` de la ficha, 3.500 caracteres de valores dejan margen. Otras lecturas por id usan 40.
 */
const CHUNK_MAX_CHARS = 3_500;
const CHUNK_MAX_ITEMS = 50;
const READ_CONCURRENCY = 4;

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

async function mapLimited<T, R>(values: T[], limit: number, task: (value: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(values.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, values.length) }, async () => {
    while (next < values.length) {
      const index = next++;
      results[index] = await task(values[index]);
    }
  }));
  return results;
}

async function readRowsById(supabase: SupabaseClient, ids: string[], signal: AbortSignal): Promise<DbProductRow[]> {
  const { data, error } = await supabase.from('products').select(PRODUCT_SELECT_FIELDS)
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
): Promise<void> {
  const { data, error } = await supabase.from('products').select(PRODUCT_SELECT_FIELDS)
    .in('canonical_product_key', keys).order('id').limit(REST_MAX_ROWS).abortSignal(signal);
  if (error || !Array.isArray(data)) throw new Error(`sitemap indexability keys: ${error?.message ?? 'invalid response'}`);
  if (data.length >= REST_MAX_ROWS) {
    if (keys.length === 1) return;
    const middle = Math.ceil(keys.length / 2);
    await readRowsByKeys(supabase, keys.slice(0, middle), signal, complete);
    await readRowsByKeys(supabase, keys.slice(middle), signal, complete);
    return;
  }
  for (const key of keys) complete.set(key, []);
  for (const row of data as unknown as DbProductRow[]) {
    if (row.canonical_product_key) complete.get(row.canonical_product_key)?.push(row);
  }
}

/** Lee en lote lo que la ficha necesita y devuelve su decisión para cada id. */
export async function readSitemapProductDecisions(
  supabase: SupabaseClient,
  ids: string[],
  signal: AbortSignal,
): Promise<Map<string, SitemapProductDecision>> {
  const uniqueIds = [...new Set(ids)];
  const baseRows = new Map<string, DbProductRow>();
  for (const rows of await mapLimited(chunkForInFilter(uniqueIds), READ_CONCURRENCY,
    (part) => readRowsById(supabase, part, signal))) {
    for (const row of rows) baseRows.set(row.id, row);
  }
  const keys = [...new Set([...baseRows.values()]
    .map((row) => mapDbProduct(row).canonicalProductKey)
    .filter((key): key is string => Boolean(key)))];
  const related = new Map<string, DbProductRow[]>();
  await mapLimited(chunkForInFilter(keys), READ_CONCURRENCY, (part) => readRowsByKeys(supabase, part, signal, related));
  const decisions = new Map<string, SitemapProductDecision>();
  for (const id of uniqueIds) {
    const baseRow = baseRows.get(id);
    const key = baseRow ? mapDbProduct(baseRow).canonicalProductKey : undefined;
    decisions.set(id, decideSitemapProduct(id, baseRow, key ? related.get(key) : undefined));
  }
  return decisions;
}

/** Plazo del filtro: sumado a la RPC de la página queda por debajo de los 15 s del Worker del catálogo. */
export const SITEMAP_FILTER_TIMEOUT_MS = 5_000;

export type IndexableSitemapRows<T extends { id: string }> = {
  rows: T[];
  filter: 'applied' | 'skipped';
  dropped: number;
};

/**
 * Deja en la página del sitemap sólo las fichas que la ficha misma declararía indexables.
 * Si la lectura falla devuelve la página sin filtrar (como antes): un sitemap con algunas URLs
 * noindex es mejor que un 503. Una ficha que no se pudo decidir ('unknown') se conserva.
 */
export async function keepIndexableSitemapRows<T extends { id: string }>(rows: T[]): Promise<IndexableSitemapRows<T>> {
  const skipped = { rows, filter: 'skipped' as const, dropped: 0 };
  // El lector SQL (D1/Mac) no está en producción; conserva su universo sin este filtro.
  if (rows.length === 0 || isD1CatalogEnabled()) return skipped;
  const supabase = getServerSupabaseReadClient();
  if (!supabase) return skipped;
  try {
    const decisions = await readSitemapProductDecisions(supabase, rows.map((row) => row.id),
      AbortSignal.timeout(SITEMAP_FILTER_TIMEOUT_MS));
    const kept = rows.filter((row) => {
      const decision = decisions.get(row.id);
      return decision === 'index' || decision === 'unknown';
    });
    return { rows: kept, filter: 'applied', dropped: rows.length - kept.length };
  } catch (error) {
    logger.warn('Filtro de indexación del sitemap no disponible', { error: error instanceof Error ? error.message : String(error) });
    return skipped;
  }
}
