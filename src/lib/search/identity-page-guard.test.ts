import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Product } from '@/lib/types';
import { guardIdentityPage } from './identity-page-guard';
import { hasCurrentSearchPagePrices } from './search-handler-shared';
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/shared-cache', () => ({ getSharedCache: vi.fn(), setSharedCache: vi.fn() }));

function storagePageFixture() {
  const date = new Date('2026-10-09T16:00:00Z');
  const contaminated: Product = {
    id: 'agrupado-almacenamiento-kingston-dual-1tb-ylyls4', name: 'Disco Solido Ssd 1Tb Western Digital Wd Green',
    model: 'Disco Solido Ssd 1Tb Western Digital Wd Green', brand: 'Generica', category: 'almacenamiento', specs: {},
    createdAt: date, updatedAt: date, lowestPrice: 254647.83, highestPrice: 254647.83, averagePrice: 254648,
    prices: [{ storeId: 'maxtecno', storeName: 'MaxTecno', price: 254647.83, stock: 'in-stock', installment: null,
      url: 'https://maxtecno.com.ar/producto/disco-externo-hdd-western-digital-elements-1tb-usb-3-0-tipo-a-negro/',
      lastUpdated: new Date('2026-10-08T22:34:00Z') }],
  };
  const valid: Product = { ...contaminated, id: 'ssd-valid', name: 'SSD Kingston NV3 1TB', model: 'SSD Kingston NV3 1TB',
    lowestPrice: 400000, highestPrice: 400000, averagePrice: 400000,
    prices: [{ ...contaminated.prices[0], price: 400000, url: 'https://maxtecno.com.ar/producto/ssd-kingston-nv3-1tb/', lastUpdated: date }] };
  return [contaminated, valid];
}
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-09T16:41:05Z')); });
afterEach(() => vi.useRealTimers());

describe('guard de identidad para páginas SQL antiguas', () => {
  it('excluye el SSD con mínimo HDD y conserva la fila legítima sin mutar observaciones', () => {
    const products = storagePageFixture(), snapshot = JSON.stringify(products);
    const result = guardIdentityPage(products);
    expect(result.identityExcludedOnPage).toBe(1);
    expect(result.products).toEqual([products[1]]);
    expect(hasCurrentSearchPagePrices(result.products)).toBe(true);
    expect(JSON.stringify(products)).toBe(snapshot);
  });
  it('recalcula usando la siguiente oferta válida, conserva precios originales y reordena sólo esta página', () => {
    const products = storagePageFixture();
    products[0].prices.push({ ...products[1].prices[0], price: 450000,
      url: 'https://maxtecno.com.ar/producto/ssd-western-digital-wd-green-1tb/' });
    const result = guardIdentityPage(products, { sortBy: 'price-asc' });
    expect(result.identityExcludedOnPage).toBe(0);
    expect(result.products.map(product => product.lowestPrice)).toEqual([400000, 450000]);
    expect(result.products[1].prices).toBe(products[0].prices);
    expect(result.products[1].updatedAt).toBe(products[0].updatedAt);
    expect(hasCurrentSearchPagePrices(result.products)).toBe(true);
    expect(guardIdentityPage(products, { maxPrice: 425000 }).identityExcludedOnPage).toBe(1);
    expect(guardIdentityPage(products, { minPrice: 460000 }).identityExcludedOnPage).toBe(1);
    expect(guardIdentityPage(products, { minPrice: 450000, maxPrice: 450000 }).products).toHaveLength(2);
  });
  it('alinea una tarjeta agrupada cuyo mínimo SQL es una oferta actual que la ganadora no acepta', () => {
    // Búsqueda agrupada (01/12/2026): SQL tomó el mínimo de otra fila del grupo, una placa HDD con
    // stock y actual que no es la misma pieza. Antes hasCurrentSearchPagePrices fallaba y la página daba error.
    const [contaminated, valid] = storagePageFixture();
    const grouped: Product = { ...valid, lowestPrice: 254647.83, prices: [...valid.prices,
      { ...contaminated.prices[0], lastUpdated: new Date('2026-10-09T16:00:00Z') }] };
    const result = guardIdentityPage([grouped]);
    expect(result.products[0].lowestPrice).toBe(400000);
    expect(hasCurrentSearchPagePrices(result.products)).toBe(true);
    // Si el mínimo es sólo una oferta vencida, decide quien llama (relee o rechaza), como antes.
    const stale: Product = { ...valid, prices: [{ ...valid.prices[0], lastUpdated: new Date('2026-10-01T16:00:00Z') }] };
    expect(guardIdentityPage([stale])).toEqual({ products: [stale], identityExcludedOnPage: 0 });
  });
  it('deja a quien llama las ofertas vencidas o sin stock: no las convierte en exclusiones', () => {
    const product = storagePageFixture()[1];
    for (const offer of [
      { ...product.prices[0], lastUpdated: new Date('2026-10-01T16:00:00Z') },
      { ...product.prices[0], stock: 'out-of-stock' as const },
    ]) {
      const rows = [{ ...product, prices: [offer] }];
      expect(guardIdentityPage(rows)).toEqual({ products: rows, identityExcludedOnPage: 0 });
      expect(hasCurrentSearchPagePrices(rows)).toBe(false);
    }
  });
  it('corrige un mínimo SQL que no es el precio de ninguna oferta de la tarjeta agrupada', () => {
    // 09/12/2026 (React #441): otra fila del grupo guardaba una copia más vieja y más barata de la
    // misma publicación; DISTINCT ON (tienda, URL) deja en la tarjeta sólo la copia más reciente.
    const product = storagePageFixture()[1];
    const ghost: Product = { ...product, lowestPrice: 380000, averagePrice: 390000 };
    expect(hasCurrentSearchPagePrices([ghost])).toBe(false);
    const result = guardIdentityPage([ghost]);
    expect(result).toMatchObject({ identityExcludedOnPage: 0 });
    expect(result.products[0]).toMatchObject({ lowestPrice: 400000, highestPrice: 400000, averagePrice: 400000 });
    expect(result.products[0].prices).toBe(product.prices);
    expect(hasCurrentSearchPagePrices(result.products)).toBe(true);
    // Con filtro de precio, la tarjeta corregida se excluye si queda fuera del rango.
    expect(guardIdentityPage([ghost], { maxPrice: 390000 })).toEqual({ products: [], identityExcludedOnPage: 1 });
    // Sin ofertas actuales no hay con qué corregir: decide quien llama, como con una oferta vencida.
    const staleGhost: Product = { ...ghost, prices: [{ ...product.prices[0], lastUpdated: new Date('2026-10-01T16:00:00Z') }] };
    expect(guardIdentityPage([staleGhost])).toEqual({ products: [staleGhost], identityExcludedOnPage: 0 });
  });
  it('una oferta actual con revisión pendiente no queda como mínimo de la tarjeta', () => {
    // 01/12/2026: en la búsqueda agrupada esa oferta era el mínimo SQL y la página terminaba en error.
    const product = storagePageFixture()[1];
    const pending = { ...product.prices[0], identityReview: { version: 1 as const, status: 'needs-review' as const, reason: 'insufficient-evidence' as const,
      model: null, confidence: null, reviewedAt: null, subject: { name: product.name, category: product.category, url: product.prices[0].url } } };
    expect(guardIdentityPage([{ ...product, prices: [pending] }])).toEqual({ products: [], identityExcludedOnPage: 1 });
    const withValid = { ...product, lowestPrice: 300000, prices: [{ ...pending, price: 300000 }, product.prices[0]] };
    const result = guardIdentityPage([withValid]);
    expect(result.products[0].lowestPrice).toBe(400000);
    expect(hasCurrentSearchPagePrices(result.products)).toBe(true);
  });
});
