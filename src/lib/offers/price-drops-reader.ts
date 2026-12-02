import 'server-only';
import { getServerSupabaseReadClient } from '@/lib/server/supabase-server';
import { PRODUCT_SELECT_FIELDS } from '@/lib/persistence/product-read-helpers';
import { mapDbGuideProduct } from '@/lib/persistence/product-read-mapper';
import type { DbProductRow } from '@/lib/persistence/product-read-types';
import { logger } from '@/lib/logger';
import { isStableRuntimeMode } from '@/lib/server/runtime-flags';
import { getStablePriceDrops } from '@/lib/server/stable-price-drops-fixtures';
import { buildPriceDrops, PRICE_DROP_MIN, type PriceDrop, type PriceDropRow } from './price-drops';

// URLs largas: leer las fichas de a 40 IDs (mismo límite que product-catalog, READ_CHUNK_SIZE).
const READ_CHUNK = 40;

/** Bajas reales para /ofertas. null si la base no respondió: la página lo dice en vez de mostrar "sin bajas". */
export async function readPriceDrops(limit = 60): Promise<PriceDrop[] | null> {
  if (isStableRuntimeMode()) return getStablePriceDrops().slice(0, limit);
  const client = getServerSupabaseReadClient();
  if (!client) return null;
  try {
    const { data, error } = await client.rpc('catalog_price_drops', { p_min_drop: PRICE_DROP_MIN, p_min_days: 5, p_limit: 150 })
      .abortSignal(AbortSignal.timeout(10_000));
    if (error || !Array.isArray(data)) return null;
    const rows = data as PriceDropRow[];
    const ids = [...new Set(rows.map((row) => row.product_id).filter((id) => typeof id === 'string'))];
    const products = [];
    for (let index = 0; index < ids.length; index += READ_CHUNK) {
      const { data: chunk, error: readError } = await client.from('products').select(PRODUCT_SELECT_FIELDS)
        .in('id', ids.slice(index, index + READ_CHUNK)).abortSignal(AbortSignal.timeout(10_000));
      if (readError || !Array.isArray(chunk)) return null;
      products.push(...(chunk as DbProductRow[]).map(mapDbGuideProduct));
    }
    return buildPriceDrops(rows, products, limit);
  } catch {
    logger.warn('No se pudieron leer las bajas de precio');
    return null;
  }
}
