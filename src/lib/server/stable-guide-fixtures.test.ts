import { describe, expect, it } from 'vitest';
import { BUDGET_GUIDES } from '@/lib/seo/budget-guides-data';
import { resolveLiveGuideSlots } from '@/lib/seo/budget-builder';
import { getStableGuideProducts } from './stable-guide-fixtures';

describe('piezas sintéticas de las guías en modo estable', () => {
  it.each(BUDGET_GUIDES.map((guide) => [guide.slug, guide] as const))('%s: cuatro piezas pasan los controles reales y tres quedan pendientes', (_slug, guide) => {
    const resolved = resolveLiveGuideSlots(guide, getStableGuideProducts(guide));
    expect({ cpu: resolved.cpu.priceSource, gpu: resolved.gpu.priceSource, motherboard: resolved.motherboard.priceSource, ssd: resolved.ssd.priceSource })
      .toEqual({ cpu: 'catalog', gpu: 'catalog', motherboard: 'catalog', ssd: 'catalog' });
    expect([resolved.ram.priceSource, resolved.psu.priceSource, resolved.case.priceSource]).not.toContain('catalog');
    expect(resolved.inStockSlots).toBe(4);
    expect(resolved.fitsBudget).toBe(true);
  });

  it('usan IDs de prueba y publicaciones de CompraGamer con título e ID numérico', () => {
    for (const guide of BUDGET_GUIDES) {
      for (const product of getStableGuideProducts(guide)) {
        expect(product.id).toMatch(/^fixture-guia-/);
        expect(product.prices[0].url).toMatch(/^https:\/\/compragamer\.com\/producto\/\w+_\d+$/);
      }
    }
  });
});
