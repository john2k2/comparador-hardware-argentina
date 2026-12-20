import type { Product } from '@/lib/types';
import type { DbProductRow } from '@/lib/persistence/product-read-types';
import { mapDbGuideProduct, mapDbProduct } from '@/lib/persistence/product-read-mapper';
import { canRedirectToCanonicalProduct, mergeCanonicalDetailOffers, shareExactProductVariant } from '@/lib/persistence/product-detail-offers';
import { buildOfferPresentation } from '@/lib/product/offer-presentation';
import { isComparableStoreOffer } from '@/lib/price-utils';

export type DropListing = { target: string; source_id: string; merchant: string; link: string };

function resolveTarget(seed: Product, group: DbProductRow[]): Product | null {
  const candidates = group.filter(row => row.id.startsWith('agrupado-')).slice(0, 20);
  const visited = new Set<string>();
  let base = seed;
  while (!visited.has(base.id)) {
    visited.add(base.id);
    const target = candidates.find(row => canRedirectToCanonicalProduct(base, {
      name: row.name, category: row.category as Product['category'], specs: row.specs ?? {},
      canonicalProductKey: seed.canonicalProductKey,
    }));
    if (!target || target.id === base.id) return base;
    base = mapDbProduct(target);
    if (base.canonicalProductKey !== seed.canonicalProductKey) return null;
  }
  return null;
}

// El orden de la consulta es el de readCanonicalProductIdByKey. La clave persistida
// puede ser antigua: buscar con la clave que reconstruye mapDbProduct, como la ficha.
export function resolveDropDetails(seeds: Product[], rows: DbProductRow[]) {
  const details = new Map<string, Product>();
  const listings: DropListing[] = [];
  const groups = new Map<string, DbProductRow[]>();
  for (const row of rows) {
    if (!row.canonical_product_key) continue;
    const group = groups.get(row.canonical_product_key) ?? [];
    group.push(row);
    groups.set(row.canonical_product_key, group);
  }
  for (const seed of seeds) {
    const key = seed.canonicalProductKey;
    const group = key ? groups.get(key) ?? [] : [];
    const base = resolveTarget(seed, group);
    if (!base || details.has(base.id)) continue;
    const related = group.filter(row => row.category === base.category);
    if (related.length > 200) continue;
    // La ficha recorre los relacionados por ID, no por fecha de modificación.
    const members = related.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0).map(mapDbGuideProduct);
    const detail = mergeCanonicalDetailOffers(base, members);
    if (buildOfferPresentation(detail, detail.prices).recentPrices.length < 2) continue;
    const accepted = new Set(detail.prices.filter(p => p.url && isComparableStoreOffer({ ...p, stock: 'in-stock' }, detail))
      .map(p => JSON.stringify([p.storeId, p.url])));
    const sources = new Map([base, ...members].map(p => [p.id, p]));
    const history: DropListing[] = [];
    for (const source of sources.values()) {
      if (source.id !== base.id && !shareExactProductVariant(base, source)) continue;
      for (const p of source.prices) {
        if (accepted.has(JSON.stringify([p.storeId, p.url]))) {
          history.push({ target: base.id, source_id: source.id, merchant: p.storeId, link: p.url });
        }
      }
    }
    if (!history.length || history.length > 200) continue;
    details.set(base.id, detail);
    listings.push(...history);
  }
  return { products: [...details.values()], listings };
}
