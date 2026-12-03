import { describe, expect, it } from 'vitest';
import { getBudgetGuideBySlug } from '@/lib/seo/budget-guides-data';
import { COMPARISONS, getComparisonBySlug } from '@/lib/seo/comparisons-data';
import { SITE_URL } from '@/lib/site-config';
import { buildBreadcrumbListNode, buildComparisonBreadcrumbs, buildGuideBreadcrumbs } from './page-breadcrumbs';

describe('breadcrumbs de guías y comparativas', () => {
  it('arma Inicio › Guías › guía con URLs absolutas y posiciones correlativas', () => {
    const node = buildBreadcrumbListNode(buildGuideBreadcrumbs(getBudgetGuideBySlug('pc-gamer-1-millon')!));
    expect(node).toEqual({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${SITE_URL}/` },
        { '@type': 'ListItem', position: 2, name: 'Guías', item: `${SITE_URL}/guia` },
        { '@type': 'ListItem', position: 3, name: 'PC Gamer de $1M', item: `${SITE_URL}/guia/pc-gamer-1-millon` },
      ],
    });
  });

  it('pasa por la categoría de la comparativa antes de la página actual', () => {
    const entries = buildComparisonBreadcrumbs(getComparisonBySlug('rtx-4060-vs-rx-7600')!);
    expect(entries.map((entry) => entry.name)).toEqual(['Inicio', 'Comparativas', 'Placas de video', 'RTX 4060 vs RX 7600']);
    expect(entries[2].path).toBe('/comparar/placas-de-video');
    expect(buildComparisonBreadcrumbs(getComparisonBySlug('ryzen-5-7600x-vs-ryzen-7-5700x')!)[2])
      .toEqual({ name: 'Comparar procesadores', path: '/comparar/procesadores' });
  });

  it('cada comparativa publicada termina en su propia URL', () => {
    for (const comparison of COMPARISONS) {
      const entries = buildComparisonBreadcrumbs(comparison);
      expect(entries.at(-1)!.path).toBe(`/comparativa/${comparison.slug}`);
      expect(entries.every((entry) => entry.name.trim().length > 0)).toBe(true);
    }
  });
});
