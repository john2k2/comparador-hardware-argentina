import 'server-only';
import { getServerSupabaseReadClient } from '@/lib/server/supabase-server';
import { PRODUCT_SELECT_FIELDS } from '@/lib/persistence/product-read-helpers';
import { mapDbProduct } from '@/lib/persistence/product-read-mapper';
import type { DbProductRow } from '@/lib/persistence/product-read-types';
import { resolveDropDetails } from './drop-details';
import { logger } from '@/lib/logger';
import { buildOfferPresentation } from '@/lib/product/offer-presentation';
import { DROP_KEY, DROP_SCOPE, DROP_TTL, readDropSnapshot } from './drop-snapshot';
import type { SupabaseClient } from '@supabase/supabase-js';
import { buildPriceDrops, PRICE_DROP_MIN, type PriceDrop, type PriceDropRow } from './price-drops';

// URLs largas: leer las fichas de a 40 IDs (mismo límite que product-catalog, READ_CHUNK_SIZE).
const READ_CHUNK = 40;
const HISTORY_BATCH = 1000;

/** Bajas reales para /ofertas. null si la base no respondió: la página lo dice en vez de mostrar "sin bajas". */
export async function computePriceDrops(limit = 150): Promise<PriceDrop[] | null> {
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

// El segundo precio más reciente fija hasta cuándo quedan dos tiendas.
// Si vence el ganador antes, la tarjeta también se retira hasta el próximo cálculo.
export function makeDropSnapshot(drops: PriceDrop[], generatedAt: number) {
  const cards = drops.flatMap(drop => {
    const { product, observedAt, today, typical, min30, days, storeName, url } = drop;
    const { recentPrices, bestOffer } = buildOfferPresentation(product, product.prices, generatedAt);
    if (recentPrices.length < 2 || bestOffer?.url !== url || bestOffer.price !== today) return [];
    const times = recentPrices.map(p => p.lastUpdated.getTime()).sort((a, b) => b - a);
    return [{
      product: { id: product.id, name: product.name, category: product.category },
      observedAt: observedAt.getTime(), supportingAt: times[1], today, typical, min30, days,
      storeId: bestOffer.storeId, storeName, url,
    }];
  });
  return { generatedAt, cards };
}

export async function refreshPriceDrops(client: SupabaseClient) {
  const drops = await computePriceDrops();
  if (!drops) throw new Error('OFFERS_READ_FAILED');
  const now = Date.now();
  const payload = makeDropSnapshot(drops, now);
  const expiresAt = new Date(now + DROP_TTL).toISOString();
  if (readDropSnapshot(payload, expiresAt, now)?.length !== payload.cards.length) {
    throw new Error('OFFERS_INVALID');
  }
  // Una sola escritura al terminar todos los lotes. Los fallos no renuevan la muestra anterior.
  const { error } = await client.from('api_cache_entries').upsert({
    cache_key: DROP_KEY, scope: DROP_SCOPE, payload, expires_at: expiresAt, updated_at: new Date(now).toISOString(),
  }, { onConflict: 'cache_key' }).abortSignal(AbortSignal.timeout(5000));
  if (error) throw new Error('OFFERS_WRITE_FAILED');
  return { status: 'ok', count: payload.cards.length, expiresAt };
}
