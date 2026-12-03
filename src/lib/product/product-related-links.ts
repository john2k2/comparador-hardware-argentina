import { COMPARABLE_CATEGORIES } from '@/lib/comparison/dynamic-comparison';
import { formatPriceARS } from '@/lib/price-utils';
import { BUDGET_GUIDES } from '@/lib/seo/budget-guides-data';
import { buildCategoryLandingPath } from '@/lib/seo/category-landing-routes';
import { COMPARISONS, type ComparisonDefinition } from '@/lib/seo/comparisons-data';
import type { HardwareCategory, Product } from '@/lib/types';

export type RelatedLink = { href: string; label: string };

export type ProductRelatedLinks = {
  category: RelatedLink;
  comparisons: RelatedLink[];
  guides: RelatedLink[];
};

// Auditoría SEO (03/12/2026): las fichas sólo enlazaban el menú y el pie. Las landings
// de categoría, las guías y las comparativas son las páginas con impresiones en Search
// Console (28 días al 01/12: 3.046, 1.773 y 1.184) y posición 7–10; las ~5.000 fichas
// del sitemap no les pasaban ningún enlace contextual.

const MAX_COMPARISONS = 3;

// Piezas que forman parte de los armados de las guías de presupuesto.
const GUIDE_CATEGORIES = new Set<HardwareCategory>([
  'procesadores', 'tarjetas-graficas', 'motherboards', 'memoria-ram',
  'almacenamiento', 'fuentes-alimentacion', 'gabinetes', 'refrigeracion',
]);

function tokens(value: string): string[] {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

// Palabras completas: "rtx 4060" no coincide con "RTX 40600" ni "7600" con "7600X".
function matchesTerms(productTokens: Set<string>, terms: string[]): boolean {
  return terms.some((term) => {
    const words = tokens(term).filter((word) => word.length > 1);
    return words.length > 0 && words.every((word) => productTokens.has(word));
  });
}

function mentionsProduct(comparison: ComparisonDefinition, product: Product, productTokens: Set<string>): boolean {
  return [comparison.product1, comparison.product2].some((side) =>
    side.category === product.category && matchesTerms(productTokens, side.searchTerms));
}

function comparisonLink(comparison: ComparisonDefinition): RelatedLink {
  return { href: `/comparativa/${comparison.slug}`, label: `${comparison.product1.name} vs ${comparison.product2.name}` };
}

export function buildProductRelatedLinks(product: Product): ProductRelatedLinks {
  const categoryLabel = COMPARABLE_CATEGORIES.find((entry) => entry.id === product.category)?.label ?? product.category;
  const productTokens = new Set(tokens([product.name, product.model, product.normalizedTitle ?? ''].join(' ')));

  // Primero las comparativas que nombran este modelo; después, otras de la misma categoría.
  const exact = COMPARISONS.filter((comparison) => mentionsProduct(comparison, product, productTokens));
  const sameCategory = COMPARISONS.filter((comparison) => !exact.includes(comparison)
    && (comparison.product1.category === product.category || comparison.product2.category === product.category));

  return {
    category: {
      href: buildCategoryLandingPath(product.category),
      label: `${categoryLabel}: comparar precios entre tiendas`,
    },
    comparisons: [...exact, ...sameCategory].slice(0, MAX_COMPARISONS).map(comparisonLink),
    guides: GUIDE_CATEGORIES.has(product.category)
      ? [
          ...BUDGET_GUIDES.map((guide) => ({ href: `/guia/${guide.slug}`, label: `PC gamer de ${formatPriceARS(guide.budget)}` })),
          { href: '/guia/armar', label: 'Armá tu PC con tu presupuesto' },
        ]
      : [],
  };
}
