import type { HardwareCategory } from '@/lib/types';
import { COMPARABLE_CATEGORIES } from '@/lib/comparison/dynamic-comparison';
import { buildCategoryLandingPath } from './category-landing-routes';
import type { ComparisonDefinition } from './comparisons-data';

export type ComparisonGroup = {
  category: HardwareCategory;
  /** Nombre público de la categoría ("Placas de video"), el mismo de la ficha y su JSON-LD. */
  label: string;
  /** Landing de la categoría, para enlazar los precios del catálogo desde el índice. */
  landingPath: string;
  comparisons: ComparisonDefinition[];
};

/**
 * Agrupa las comparativas por categoría, en el orden en que aparece cada una en `comparisons`.
 *
 * Una comparativa es de un solo tipo: se agrupa por la categoría del primer producto.
 */
export function groupComparisonsByCategory(comparisons: readonly ComparisonDefinition[]): ComparisonGroup[] {
  const groups = new Map<HardwareCategory, ComparisonGroup>();
  for (const comparison of comparisons) {
    const category = comparison.product1.category;
    let group = groups.get(category);
    if (!group) {
      group = {
        category,
        label: COMPARABLE_CATEGORIES.find((entry) => entry.id === category)?.label ?? category,
        landingPath: buildCategoryLandingPath(category),
        comparisons: [],
      };
      groups.set(category, group);
    }
    group.comparisons.push(comparison);
  }
  return [...groups.values()];
}
