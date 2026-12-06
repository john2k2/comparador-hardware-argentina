import { getAvailableComparableStorePrices } from '@/lib/price-utils';
import type { Product } from '@/lib/types';

export const INDEXABLE_PRODUCT_ID_PREFIX = 'agrupado-';

/**
 * Antigüedad máxima de una oferta para que cuente al decidir la indexación.
 *
 * Medido el 06/12/2026: 55 de 120 URLs al azar del sitemap eran indexables con el aviso «precios
 * pendientes de actualizar» (algunas con el último precio en julio), porque se contaban tiendas sin
 * mirar la fecha. Una semana saca eso del índice sin que un día de scraper caído haga entrar y
 * salir fichas; la página sigue mostrando como referencia las ofertas de 24 h.
 */
export const INDEXABLE_OFFER_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function isRecentForIndexing(observedAt: Date | string | number | null | undefined, now: number): boolean {
  const timestamp = observedAt == null ? NaN : new Date(observedAt).getTime();
  return Number.isFinite(timestamp) && timestamp > 0
    && timestamp <= now + 60_000 && now - timestamp <= INDEXABLE_OFFER_MAX_AGE_MS;
}

/** Tiendas comparables con oferta de la última semana: el número que decide la indexación. */
export function countIndexableComparableStores(
  product: Pick<Product, 'prices' | 'name' | 'category' | 'specs'>,
  now = Date.now(),
): number {
  const recent = product.prices.filter((price) => isRecentForIndexing(price.lastUpdated, now));
  return getAvailableComparableStorePrices(recent, product).length;
}

export function isIndexableProductId(id: string): boolean {
  return id.startsWith(INDEXABLE_PRODUCT_ID_PREFIX);
}

export type ProductIndexDecision =
  | { status: 'not-found' }
  | { status: 'noindex'; reason: 'thin-offers' | 'canonical-duplicate' | 'not-grouped' }
  | { status: 'index' };

export function decideProductPageIndexing(input: {
  product: { id: string } | null;
  resolvedCanonicalId: string | null;
  comparableStoreCount: number;
}): ProductIndexDecision {
  if (!input.product) {
    return { status: 'not-found' };
  }

  if (!isIndexableProductId(input.product.id)) {
    return { status: 'noindex', reason: 'not-grouped' };
  }

  const canonicalId = input.resolvedCanonicalId ?? input.product.id;
  if (canonicalId !== input.product.id) {
    return { status: 'noindex', reason: 'canonical-duplicate' };
  }

  if (input.comparableStoreCount < 2) {
    return { status: 'noindex', reason: 'thin-offers' };
  }

  return { status: 'index' };
}
