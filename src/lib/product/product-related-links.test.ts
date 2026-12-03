import { describe, expect, it } from 'vitest';
import type { Product } from '@/lib/types';
import { COMPARISONS } from '@/lib/seo/comparisons-data';
import { BUDGET_GUIDES } from '@/lib/seo/budget-guides-data';
import { buildProductRelatedLinks } from './product-related-links';

function makeProduct(overrides: Partial<Product>): Product {
  return {
    id: 'agrupado-prueba', name: '', category: 'procesadores', brand: '', model: '', specs: {}, prices: [],
    lowestPrice: 0, highestPrice: 0, averagePrice: 0, createdAt: new Date('2026-12-01'), updatedAt: new Date('2026-12-01'),
    ...overrides,
  };
}

describe('enlaces relacionados de la ficha', () => {
  it('pone primero la comparativa que nombra el modelo y enlaza su categoría', () => {
    const links = buildProductRelatedLinks(makeProduct({
      category: 'tarjetas-graficas', name: 'VIDEO RADEON RX 7600 8GB SAPPHIRE PULSE OC', model: 'RX 7600 Pulse',
    }));
    expect(links.category).toEqual({ href: '/comparar/placas-de-video', label: 'Placas de video: comparar precios entre tiendas' });
    expect(links.comparisons[0]).toEqual({ href: '/comparativa/rtx-4060-vs-rx-7600', label: 'RTX 4060 vs RX 7600' });
    expect(links.comparisons.length).toBeLessThanOrEqual(3);
    expect(links.comparisons.every((link) => link.href.startsWith('/comparativa/'))).toBe(true);
  });

  it('adelanta la comparativa del modelo aunque no sea la primera de su categoría', () => {
    const cpuSlugs = COMPARISONS.filter((comparison) => comparison.product1.category === 'procesadores').map((comparison) => comparison.slug);
    expect(cpuSlugs[0]).not.toBe('ryzen-7-9800x3d-vs-i9-14900k');
    const links = buildProductRelatedLinks(makeProduct({ name: 'Procesador AMD Ryzen 7 9800X3D AM5', model: 'Ryzen 7 9800X3D' }));
    expect(links.comparisons[0].href).toBe('/comparativa/ryzen-7-9800x3d-vs-i9-14900k');
  });

  it('compara palabras completas: un 7600 no toma como propias las comparativas del 7600X', () => {
    const cpuLinks = COMPARISONS
      .filter((comparison) => comparison.product1.category === 'procesadores' || comparison.product2.category === 'procesadores')
      .slice(0, 3)
      .map((comparison) => `/comparativa/${comparison.slug}`);
    const links = buildProductRelatedLinks(makeProduct({ name: 'Micro AMD Ryzen 5 7600 5.1 Ghz AM5', model: 'Micro AMD Ryzen 5 7600 5.1 Ghz AM5' }));
    // Sin coincidencia exacta conserva el orden editorial; si "7600" coincidiera con "7600X",
    // la comparativa i5-14600K vs 7600X pasaría al segundo lugar.
    expect(links.comparisons.map((link) => link.href)).toEqual(cpuLinks);
  });

  it('ofrece las guías de presupuesto sólo para piezas que entran en un armado', () => {
    const cpu = buildProductRelatedLinks(makeProduct({ name: 'Intel Core i5 12400F' }));
    expect(cpu.guides.map((link) => link.href)).toEqual([...BUDGET_GUIDES.map((guide) => `/guia/${guide.slug}`), '/guia/armar']);
    expect(cpu.guides[0].label).toMatch(/^PC gamer de \$/);
    expect(buildProductRelatedLinks(makeProduct({ category: 'perifericos', name: 'Teclado Logitech' })).guides).toEqual([]);
  });

  it('no inventa comparativas para categorías sin ninguna', () => {
    const links = buildProductRelatedLinks(makeProduct({ category: 'perifericos', name: 'Mouse Razer Viper V3' }));
    expect(links.comparisons).toEqual([]);
    expect(links.category.href).toBe('/comparar/perifericos');
  });
});
