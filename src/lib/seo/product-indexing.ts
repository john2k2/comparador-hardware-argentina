export const INDEXABLE_PRODUCT_ID_PREFIX = 'agrupado-';

export function isIndexableProductId(id: string): boolean {
  return id.startsWith(INDEXABLE_PRODUCT_ID_PREFIX);
}

export type ProductIndexDecision =
  | { status: 'not-found' }
  | { status: 'noindex'; reason: 'thin-offers' | 'canonical-duplicate' | 'not-grouped' }
  | { status: 'index' };

export function decideProductPageIndexing(input: {
  product: { id: string; canonicalRedirectId?: string } | null;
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
  // Una duplicada con redirección guardada nunca se indexa sola, aunque su destino ya no sirva y no
  // haya 308: si no, vuelve a haber duplicados en cuanto cambia la identidad (Rastreo, 06/12/2026).
  if (canonicalId !== input.product.id || input.product.canonicalRedirectId) {
    return { status: 'noindex', reason: 'canonical-duplicate' };
  }

  if (input.comparableStoreCount < 2) {
    return { status: 'noindex', reason: 'thin-offers' };
  }

  return { status: 'index' };
}
