import { describe, expect, it } from 'vitest';
import { countIndexableComparableStores, decideProductPageIndexing, INDEXABLE_OFFER_MAX_AGE_MS } from './product-indexing';
import type { Product } from '@/lib/types';

describe('decideProductPageIndexing', () => {
  it('404s missing products instead of serving a 200 noindex shell', () => {
    expect(decideProductPageIndexing({
      product: null,
      resolvedCanonicalId: null,
      comparableStoreCount: 0,
    })).toEqual({ status: 'not-found' });
  });

  it('keeps thin grouped products noindex so Google does not index 1-store fichas', () => {
    expect(decideProductPageIndexing({
      product: { id: 'agrupado-almacenamiento-seagate-12tb-44ep3a' },
      resolvedCanonicalId: 'agrupado-almacenamiento-seagate-12tb-44ep3a',
      comparableStoreCount: 1,
    })).toEqual({ status: 'noindex', reason: 'thin-offers' });
  });

  it('indexes grouped products with a self canonical and two comparable stores', () => {
    expect(decideProductPageIndexing({
      product: { id: 'agrupado-motherboards-asus-prime-am4' },
      resolvedCanonicalId: 'agrupado-motherboards-asus-prime-am4',
      comparableStoreCount: 2,
    })).toEqual({ status: 'index' });
  });
});

describe('countIndexableComparableStores', () => {
  const now = Date.parse('2026-12-06T12:00:00Z');
  const DAY = 86_400_000;
  const price = (storeId: string, ageMs: number, stock: Product['prices'][number]['stock'] = 'in-stock') => ({
    storeId, storeName: storeId, url: `https://${storeId}.example/p/ssd-kingston-nv3-1tb`, price: 90_000, stock,
    lastUpdated: new Date(now - ageMs),
  });
  const product = (prices: Product['prices']) => ({ name: 'SSD Kingston NV3 1TB M.2 NVMe', category: 'almacenamiento' as const, specs: {}, prices });

  it('con alguna oferta comparable de los últimos 90 días cuenta todas las tiendas, como antes', () => {
    expect(countIndexableComparableStores(product([price('a', 3 * DAY), price('b', 40 * DAY), price('c', 200 * DAY)]), now)).toBe(3);
    expect(countIndexableComparableStores(product([price('a', INDEXABLE_OFFER_MAX_AGE_MS - 60_000), price('b', 300 * DAY)]), now)).toBe(2);
  });

  it('si la oferta más nueva tiene más de 90 días no cuenta ninguna tienda', () => {
    expect(countIndexableComparableStores(product([price('a', INDEXABLE_OFFER_MAX_AGE_MS + 60_000), price('b', 150 * DAY)]), now)).toBe(0);
  });

  it('una oferta reciente sin stock, sin fecha o con fecha futura no rescata a la ficha', () => {
    expect(countIndexableComparableStores(product([
      price('a', DAY, 'out-of-stock'),
      { ...price('b', 0), lastUpdated: undefined as unknown as Date },
      price('c', -10 * 60_000),
      price('d', 150 * DAY),
      price('e', 160 * DAY),
    ]), now)).toBe(0);
  });
});
