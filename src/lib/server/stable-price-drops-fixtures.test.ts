import { describe, expect, it } from 'vitest';
import { PRICE_DROP_MAX, PRICE_DROP_MIN } from '@/lib/offers/price-drops';
import { sourceContract } from '@/lib/scrapers/source-contracts';
import { getStablePriceDrops } from './stable-price-drops-fixtures';

describe('bajas sintéticas del modo estable', () => {
  const drops = getStablePriceDrops();

  it('respetan los límites y el orden de las bajas reales', () => {
    expect(drops.every((drop) => drop.dropPercent >= PRICE_DROP_MIN && drop.dropPercent <= PRICE_DROP_MAX)).toBe(true);
    expect(drops.map((drop) => drop.dropPercent)).toEqual([...drops.map((drop) => drop.dropPercent)].sort((a, b) => b - a));
    expect(drops.every((drop) => drop.lowest30 === (drop.today <= drop.min30))).toBe(true);
  });

  it('una categoría domina la lista, como en producción', () => {
    const count = (category: string) => drops.filter((drop) => drop.product.category === category).length;
    expect(count('motherboards')).toBe(14);
    expect(new Set(drops.map((drop) => drop.product.category)).size).toBe(5);
  });

  it('usan IDs de prueba y URLs del dominio de cada tienda', () => {
    for (const drop of drops) {
      expect(drop.product.id).toMatch(/^fixture-baja-/);
      const store = drop.product.prices[0];
      expect(new URL(drop.url).hostname.replace(/^www\./, '')).toBe(sourceContract(store.storeId)!.host);
    }
  });
});
