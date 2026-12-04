import { describe, expect, it } from 'vitest';
import { COMPARISONS } from './comparisons-data';
import { groupComparisonsByCategory } from './comparison-groups';

describe('groupComparisonsByCategory', () => {
  it('agrupa por tipo en el orden de aparición, con nombre público y landing', () => {
    const groups = groupComparisonsByCategory(COMPARISONS);

    expect(groups.map(({ label, landingPath }) => [label, landingPath])).toEqual([
      ['Placas de video', '/comparar/placas-de-video'],
      ['Procesadores', '/comparar/procesadores'],
      ['Memoria RAM', '/comparar/memoria-ram'],
    ]);
    // Ninguna se pierde ni se repite.
    expect(groups.flatMap((group) => group.comparisons.map((comparison) => comparison.slug)).sort()).toEqual(
      COMPARISONS.map((comparison) => comparison.slug).sort(),
    );
  });

  it('cada comparativa compara productos del mismo tipo', () => {
    for (const comparison of COMPARISONS) {
      expect(comparison.product2.category).toBe(comparison.product1.category);
    }
  });
});
