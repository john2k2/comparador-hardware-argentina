import type { Product } from '@/lib/types';

/**
 * Las filas de la auditoría del 09/10 con sus dictámenes de atributos exactos pasados a dictámenes de
 * texto (Jev), que siguen atados al nombre de su fila. Desde el 06/12/2026 una prueba exact-attributes
 * se recalcula contra el nombre de la tarjeta y deja de impedir la fusión; con dictámenes de texto se
 * sigue probando que una fusión que perdería ofertas elegibles no ocurre.
 */
export function withTextReviews(products: Product[]): Product[] {
  return products.map(product => ({ ...product, prices: product.prices.map(offer => {
    const review = offer.identityReview;
    if (review?.reason !== 'exact-attributes') return offer;
    const { proof: _proof, ...rest } = review;
    void _proof;
    return { ...offer, identityReview: { ...rest, reason: 'consistent-text' as const, model: 'jev-auditoria', confidence: 0.95 } };
  }) }));
}
