import { getCategoryLabel } from '@/lib/search/search-seo';
import { buildCategoryLandingPath } from '@/lib/seo/category-landing-routes';
import type { BudgetGuideDefinition } from '@/lib/seo/budget-guides-data';
import type { ComparisonDefinition } from '@/lib/seo/comparisons-data';
import { buildCanonicalUrl } from '@/lib/seo/metadata';

export type BreadcrumbEntry = { name: string; path: string };

// Guías y comparativas tenían breadcrumb visible pero no BreadcrumbList: en Search
// Console (02/12/2026) sólo 6 páginas del sitio tenían rutas de exploración válidas.
// La misma lista arma el breadcrumb visible y el JSON-LD, así no pueden diferir.

export function buildGuideBreadcrumbs(guide: Pick<BudgetGuideDefinition, 'slug' | 'budget'>): BreadcrumbEntry[] {
  return [
    { name: 'Inicio', path: '/' },
    { name: 'Guías', path: '/guia' },
    { name: `PC Gamer de $${(guide.budget / 1_000_000).toFixed(0)}M`, path: `/guia/${guide.slug}` },
  ];
}

export function buildComparisonBreadcrumbs(
  comparison: Pick<ComparisonDefinition, 'slug'> & {
    product1: Pick<ComparisonDefinition['product1'], 'name' | 'category'>;
    product2: Pick<ComparisonDefinition['product2'], 'name'>;
  },
): BreadcrumbEntry[] {
  const category = comparison.product1.category;
  return [
    { name: 'Inicio', path: '/' },
    { name: 'Comparativas', path: '/comparativa' },
    {
      name: category === 'procesadores' ? 'Comparar procesadores' : (getCategoryLabel(category) ?? category),
      path: buildCategoryLandingPath(category),
    },
    { name: `${comparison.product1.name} vs ${comparison.product2.name}`, path: `/comparativa/${comparison.slug}` },
  ];
}

/** Nodo BreadcrumbList para sumar a un @graph de JSON-LD. */
export function buildBreadcrumbListNode(entries: BreadcrumbEntry[]) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: entries.map((entry, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: entry.name,
      item: buildCanonicalUrl(entry.path),
    })),
  };
}
