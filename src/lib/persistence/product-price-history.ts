import { getServerSupabaseReadClient } from '@/lib/server/supabase-server';
import { isComparableStoreOffer } from '@/lib/price-utils';
import type { PriceHistoryRow } from '@/lib/product/price-history-summary';
import type { Product } from '@/lib/types';

const MAX_OFFER_URLS = 60;

/** Publicaciones que la ficha acepta como la misma pieza, con o sin stock hoy. */
export function historyOfferUrls(product: Product): string[] {
  const urls = new Set<string>();
  for (const price of product.prices) {
    if (!price.url || price.url.length > 2000) continue;
    // El stock de hoy no decide si la publicación es la misma pieza: el historial filtra su propio stock.
    if (!isComparableStoreOffer({ ...price, stock: 'in-stock' }, product)) continue;
    urls.add(price.url);
    if (urls.size >= MAX_OFFER_URLS) break;
  }
  return [...urls];
}

/** Historial de 90 días con stock (migración 20261129010000). null si no se pudo leer: la ficha sigue sin el bloque. */
export async function readProductPriceHistory(product: Product): Promise<PriceHistoryRow[] | null> {
  const urls = historyOfferUrls(product);
  const client = getServerSupabaseReadClient();
  if (!urls.length || !client || product.id.length > 300) return null;
  try {
    const { data, error } = await client.rpc('product_price_history', { p_product_id: product.id, p_offer_urls: urls })
      .abortSignal(AbortSignal.timeout(4000));
    if (error || !Array.isArray(data)) return null;
    return data.flatMap((row: unknown) => {
      if (!row || typeof row !== 'object') return [];
      const { store_id, offer_url, price, recorded_at } = row as Record<string, unknown>;
      const amount = typeof price === 'number' ? price : typeof price === 'string' ? Number(price) : NaN;
      return typeof store_id === 'string' && typeof offer_url === 'string' && typeof recorded_at === 'string' && Number.isFinite(amount)
        ? [{ storeId: store_id, offerUrl: offer_url, price: amount, recordedAt: recorded_at }]
        : [];
    });
  } catch {
    return null;
  }
}
