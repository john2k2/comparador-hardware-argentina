import { describe, expect, it } from 'vitest';
import { decideProductPageIndexing } from './product-indexing';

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

  it('indexa una ficha de variante con ofertas propias, canónica de sí misma', () => {
    expect(decideProductPageIndexing({
      product: { id: 'agrupado-procesadores-ryzen-7-9700x-oem', canonicalProductKey: 'procesadores::cpu:ryzen79700x|packaging=oem|cooler=excluded' },
      resolvedCanonicalId: 'agrupado-procesadores-ryzen-7-9700x-oem',
      comparableStoreCount: 2,
    })).toEqual({ status: 'index' });
  });

  it('deja noindex una ficha con cooler en conflicto aunque tenga ofertas', () => {
    expect(decideProductPageIndexing({
      product: { id: 'agrupado-procesadores-ryzen-5-5600-x', canonicalProductKey: 'procesadores::cpu:ryzen55600|cooler=conflict' },
      resolvedCanonicalId: 'agrupado-procesadores-ryzen-5-5600-x',
      comparableStoreCount: 6,
    })).toEqual({ status: 'noindex', reason: 'variant-conflict' });
  });
});
