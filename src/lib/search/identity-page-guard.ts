import type { Product } from '@/lib/types';
import type { ProductSort } from '@/lib/persistence/product-read-types';
import { computeCurrentStorePriceStats } from '@/lib/price-utils';
import { isCatalogOfferFresh } from '@/lib/price-freshness';
import { getRecentProductOffers } from '@/lib/product/product-page-metadata';
import { buildIdentityEvidence, hasExplicitIdentityConflict } from '@/lib/quality/offer-identity';

export type IdentityPageOptions = { minPrice?: number; maxPrice?: number; sortBy?: ProductSort };

/** El mínimo SQL sale de una oferta actual con stock que la tarjeta no acepta como la misma pieza.
 * Pasa en la búsqueda agrupada por modelo: SQL compara cada oferta con el nombre de su propia fila y
 * TypeScript con el de la ganadora del grupo. También cuando el mínimo no es el precio de ninguna
 * oferta de la tarjeta (copia de la misma publicación en otra fila del grupo). Una oferta vencida no
 * cuenta acá: esa diferencia la resuelve quien llama (relee la base o rechaza la página), como antes.
 */
function hasIdentityPriceGap(product: Product): boolean {
  const currentWithStock = product.prices.some((offer) => offer.price === product.lowestPrice
    && (offer.stock === 'in-stock' || offer.stock === 'low-stock') && isCatalogOfferFresh(offer.lastUpdated));
  // Mínimo fantasma (React #441 en "ryzen 7 5700x" y "ryzen 5 7600", 09/12/2026): en los grupos por
  // modelo SQL toma el mínimo de los resúmenes de cada fila, pero la tarjeta lleva una sola copia de
  // cada publicación (DISTINCT ON tienda+URL, la más reciente). Si otra fila guarda una copia más
  // vieja y más barata de la misma URL, ninguna oferta de la tarjeta tiene ese precio: releer la base
  // devuelve lo mismo y la página terminaba en INITIAL_SEARCH_PAGE_NO_LONGER_CURRENT hasta que esa
  // copia vencía. Ese mínimo no es una oferta vencida que resuelva quien llama: se corrige acá.
  // Sin ofertas actuales que mostrar no hay con qué corregir: decide quien llama, como antes.
  const comparable = getRecentProductOffers(product).map((offer) => offer.price);
  const ghostMinimum = comparable.length > 0 && !product.prices.some((offer) => offer.price === product.lowestPrice);
  if (!currentWithStock && !ghostMinimum) return false;
  return !comparable.length || Math.min(...comparable) !== product.lowestPrice;
}

/** Corrige resúmenes que no coinciden con las ofertas que la tarjeta acepta como la misma pieza:
 * contradicciones explícitas de identidad (resúmenes antiguos) y, desde la búsqueda agrupada por
 * modelo, mínimos de otra fila del grupo. Sin esta corrección hasCurrentSearchPagePrices fallaba y la
 * página de búsqueda terminaba en error (01/12/2026). Conserva las observaciones originales y el
 * conteo SQL del llamador.
 */
export function guardIdentityPage(products: Product[], options: IdentityPageOptions = {}) {
  let identityExcludedOnPage = 0;
  let changed = false;
  const guarded: Product[] = [];
  for (const product of products) {
    const conflict = product.prices.some(offer => {
      const evidence = buildIdentityEvidence(product.name, product.category, offer.url,
        offer.sourceIdentity?.title ?? offer.identityReview?.sourceIdentity?.title);
      return evidence !== null && hasExplicitIdentityConflict(evidence);
    });
    if (!conflict && !hasIdentityPriceGap(product)) { guarded.push(product); continue; }
    changed = true;
    const stats = computeCurrentStorePriceStats(product.prices, product);
    if (!stats.comparablePrices.length
      || (options.minPrice !== undefined && stats.lowest < options.minPrice)
      || (options.maxPrice !== undefined && stats.lowest > options.maxPrice)) {
      identityExcludedOnPage++;
      continue;
    }
    guarded.push({ ...product, lowestPrice: stats.lowest, highestPrice: stats.highest, averagePrice: stats.average });
  }
  // La paginación ya ocurrió en SQL: este orden sólo describe la página recibida.
  if (changed && (options.sortBy === 'price-asc' || options.sortBy === 'price-desc')) {
    guarded.sort((a, b) => options.sortBy === 'price-asc' ? a.lowestPrice - b.lowestPrice : b.lowestPrice - a.lowestPrice);
  }
  return { products: changed ? guarded : products, identityExcludedOnPage };
}
