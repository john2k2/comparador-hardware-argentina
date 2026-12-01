import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Product } from '@/lib/types';
import { buildPriceDrops, type PriceDropRow } from './price-drops';

const now = new Date('2026-12-01T15:00:00Z');
const product = (id: string, name: string, offers: Array<{ price: number; url: string; stock?: Product['prices'][number]['stock']; hoursAgo?: number }>): Product => ({
  id, name, model: name, brand: 'AMD', category: 'procesadores', specs: {}, createdAt: now, updatedAt: now,
  lowestPrice: Math.min(...offers.map((offer) => offer.price)), highestPrice: 0, averagePrice: 0,
  prices: offers.map((offer) => ({ storeId: 'mexx', storeName: 'Mexx', price: offer.price, url: offer.url, stock: offer.stock ?? 'in-stock',
    installment: null, lastUpdated: new Date(now.getTime() - (offer.hoursAgo ?? 1) * 3_600_000) })),
});
const row = (product_id: string, typical: number, min30 = typical): PriceDropRow => ({ product_id, lowest: 0, typical, min30, days: 10, drop_pct: 0 });

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now); });
afterEach(() => vi.useRealTimers());

describe('buildPriceDrops', () => {
  it('recalcula la baja con la oferta actual comparable y marca el mínimo de 30 días', () => {
    const cpu = product('cpu', 'Procesador AMD Ryzen 7 7700X', [{ price: 520000, url: 'https://www.mexx.com.ar/productos-rubro/procesadores/1-procesador-amd-ryzen-7-7700x.html' }]);
    const [drop] = buildPriceDrops([row('cpu', 650000, 600000)], [cpu]);
    expect(drop).toMatchObject({ today: 520000, typical: 650000, storeName: 'Mexx', lowest30: true });
    expect(drop.dropPercent).toBeCloseTo(0.2, 5);
  });

  it('descarta bajas chicas, sospechosas, sin oferta actual o sin ficha', () => {
    const small = product('small', 'Procesador AMD Ryzen 5 7600', [{ price: 980, url: 'https://www.mexx.com.ar/productos-rubro/procesadores/2-procesador-amd-ryzen-5-7600.html' }]);
    const huge = product('huge', 'Procesador AMD Ryzen 9 9950X', [{ price: 300, url: 'https://www.mexx.com.ar/productos-rubro/procesadores/3-procesador-amd-ryzen-9-9950x.html' }]);
    const stale = product('stale', 'Procesador AMD Ryzen 5 9600X', [{ price: 500, url: 'https://www.mexx.com.ar/productos-rubro/procesadores/4-procesador-amd-ryzen-5-9600x.html', hoursAgo: 72 }]);
    expect(buildPriceDrops([row('small', 1000), row('huge', 1000), row('stale', 1000), row('missing', 1000)], [small, huge, stale])).toEqual([]);
  });

  it('ordena por mayor baja y respeta el límite', () => {
    const a = product('a', 'Procesador AMD Ryzen 7 7700X', [{ price: 900, url: 'https://www.mexx.com.ar/productos-rubro/procesadores/5-procesador-amd-ryzen-7-7700x.html' }]);
    const b = product('b', 'Procesador AMD Ryzen 7 9700X', [{ price: 700, url: 'https://www.mexx.com.ar/productos-rubro/procesadores/6-procesador-amd-ryzen-7-9700x.html' }]);
    expect(buildPriceDrops([row('a', 1000), row('b', 1000)], [a, b]).map((drop) => drop.product.id)).toEqual(['b', 'a']);
    expect(buildPriceDrops([row('a', 1000), row('b', 1000)], [a, b], 1)).toHaveLength(1);
  });
});
