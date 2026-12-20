import 'server-only';
import { getServerSupabaseReadClient } from '@/lib/server/supabase-server';
import { PRODUCT_SELECT_FIELDS } from '@/lib/persistence/product-read-helpers';
import { mapDbProduct } from '@/lib/persistence/product-read-mapper';
import type { DbProductRow } from '@/lib/persistence/product-read-types';
import { resolveDropDetails } from './drop-details';
import { logger } from '@/lib/logger';
import { isStableRuntimeMode } from '@/lib/server/runtime-flags';
import { getStablePriceDrops } from '@/lib/server/stable-price-drops-fixtures';
import { buildPriceDrops, PRICE_DROP_MIN, type PriceDrop, type PriceDropRow } from './price-drops';

// URLs largas: leer las fichas de a 40 IDs (mismo límite que product-catalog, READ_CHUNK_SIZE).
const READ_CHUNK = 40;
const HISTORY_BATCH = 1000;

/** Bajas reales para /ofertas. null si la base no respondió: la página lo dice en vez de mostrar "sin bajas". */
export async function readPriceDrops(limit = 60): Promise<PriceDrop[] | null> {
  if (isStableRuntimeMode()) return getStablePriceDrops().slice(0, limit);
  const client = getServerSupabaseReadClient();
  if (!client) return null;
  try {
    const { data, error } = await client.rpc('catalog_price_drops', { p_min_drop: PRICE_DROP_MIN, p_min_days: 5, p_limit: 150 })
      .abortSignal(AbortSignal.timeout(10_000));
    if (error || !Array.isArray(data)) return null;
    const rows = data as { product_id: string }[];
    const ids = [...new Set(rows.map((row) => row.product_id).filter((id) => typeof id === 'string'))];
    const seeds = [];
    for (let index = 0; index < ids.length; index += READ_CHUNK) {
      const { data: chunk, error: readError } = await client.from('products').select(PRODUCT_SELECT_FIELDS)
        .in('id', ids.slice(index, index + READ_CHUNK)).abortSignal(AbortSignal.timeout(10_000));
      if (readError || !Array.isArray(chunk)) return null;
      seeds.push(...(chunk as DbProductRow[]).map(mapDbProduct));
    }
    // El ranking SQL sólo propone candidatos. Nunca aplicar la mediana de
    // una fila al precio de otra, ni consultar cada ficha por separado.
    const keys = [...new Set(seeds.flatMap(p => p.canonicalProductKey ? [p.canonicalProductKey] : []))];
    const related: DbProductRow[] = [];
    for (let i = 0; i < keys.length; i += READ_CHUNK) {
      const { data: group, error: groupError, count } = await client.from('products')
        .select(PRODUCT_SELECT_FIELDS, { count: 'exact' })
        .in('canonical_product_key', keys.slice(i, i + READ_CHUNK))
        .order('updated_at', { ascending: false }).order('id')
        .abortSignal(AbortSignal.timeout(10_000));
      if (groupError || !Array.isArray(group) || count !== group.length) return null;
      related.push(...group as DbProductRow[]);
    }
    const { products, listings } = resolveDropDetails(seeds, related);
    if (!products.length) return [];
    const references: PriceDropRow[] = [];
    // No dividir el historial de una misma ficha entre dos llamadas.
    for (let i = 0; i < listings.length;) {
      let end = Math.min(i + HISTORY_BATCH, listings.length);
      while (end > i && end < listings.length && listings[end].target === listings[end - 1].target) end--;
      if (end === i) return null;
      const result = await client.rpc('catalog_drop_references', { p_listings: listings.slice(i, end) })
        .abortSignal(AbortSignal.timeout(10_000));
      if (result.error || !Array.isArray(result.data)) return null;
      references.push(...result.data as PriceDropRow[]);
      i = end;
    }
    return buildPriceDrops(references, products, limit);
  } catch {
    logger.warn('No se pudieron leer las bajas de precio');
    return null;
  }
}
