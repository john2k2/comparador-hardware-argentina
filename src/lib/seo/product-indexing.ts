import { getAvailableComparableStorePrices, isComparableStoreOffer } from '@/lib/price-utils';
import type { Product } from '@/lib/types';

export const INDEXABLE_PRODUCT_ID_PREFIX = 'agrupado-';

/**
 * Antigüedad máxima de la oferta más nueva para que una ficha se pueda indexar.
 *
 * Medido el 06/12/2026: 55 de 120 URLs al azar del sitemap eran indexables con el aviso «precios
 * pendientes de actualizar», algunas con el último precio de mayo o julio, porque se contaban
 * tiendas sin mirar la fecha. Jonathan eligió hacerlo en dos pasos. Paso 1 (este): una ficha
 * cuya oferta comparable más nueva tiene más de 90 días no cuenta tiendas, y sale del índice y del
 * sitemap (unas 1.000–1.170 de 3.087 URLs). Paso 2 (después de cruzar con Search Console):
 * contar sólo las tiendas con oferta de 7 días o menos.
 */
export const INDEXABLE_OFFER_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;

function isRecentForIndexing(observedAt: Date | string | number | null | undefined, now: number): boolean {
  const timestamp = observedAt == null ? NaN : new Date(observedAt).getTime();
  return Number.isFinite(timestamp) && timestamp > 0
    && timestamp <= now + 60_000 && now - timestamp <= INDEXABLE_OFFER_MAX_AGE_MS;
}

/**
 * Tiendas comparables que cuentan para indexar: las de siempre, salvo que ninguna oferta comparable
 * de la ficha sea de los últimos 90 días; en ese caso, 0.
 */
export function countIndexableComparableStores(
  product: Pick<Product, 'prices' | 'name' | 'category' | 'specs'>,
  now = Date.now(),
): number {
  const hasRecentOffer = product.prices.some((price) => (
    isRecentForIndexing(price.lastUpdated, now) && isComparableStoreOffer(price, product)
  ));
  return hasRecentOffer ? getAvailableComparableStorePrices(product.prices, product).length : 0;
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
