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
  const price = (storeId: string, ageMs: number, stock: Product['prices'][number]['stock'] = 'in-stock') => ({
    storeId, storeName: storeId, url: `https://${storeId}.example/p/ssd-kingston-nv3-1tb`, price: 90_000, stock,
    lastUpdated: new Date(now - ageMs),
  });
  const product = (prices: Product['prices']) => ({ name: 'SSD Kingston NV3 1TB M.2 NVMe', category: 'almacenamiento' as const, specs: {}, prices });

  it('cuenta las tiendas con oferta de la última semana y deja afuera las más viejas', () => {
    expect(countIndexableComparableStores(product([
      price('a', 3_600_000),
      price('b', INDEXABLE_OFFER_MAX_AGE_MS - 60_000),
      price('c', INDEXABLE_OFFER_MAX_AGE_MS + 60_000),
      price('d', 150 * 86_400_000),
    ]), now)).toBe(2);
  });

  it('sin fecha, con fecha futura o sin stock no cuenta', () => {
    expect(countIndexableComparableStores(product([
      { ...price('a', 0), lastUpdated: undefined as unknown as Date },
      price('b', -10 * 60_000),
      price('c', 3_600_000, 'out-of-stock'),
    ]), now)).toBe(0);
  });
});
