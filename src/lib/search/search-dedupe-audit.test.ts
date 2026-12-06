import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Product } from '@/lib/types';
import { hydrateProducts } from '@/lib/product-serialization';
import { getRecentProductOffers } from '@/lib/product/product-page-metadata';
import { isComparableStoreOffer } from '@/lib/price-utils';
import { isCatalogOfferFresh } from '@/lib/price-freshness';
import auditRows from './search-dedupe-audit.fixture.json';
import { withTextReviews } from './search-dedupe-audit.fixture-reviews';
import { dedupeCpuSearchProducts, dedupeNearDuplicates, groupSearchProducts } from './search-dedupe';

// Las cuatro filas reales del GET público 09/10 16:37:22 UTC, sin nuevas fechas.
// Fuente: outputs/auditoria-web-2026-10-09/catalogo/cpu-search.json (principal).
const canonicalId = 'agrupado-procesadores-amd-ryzen-5-5600-1ru8te5';
function exactRows() { return hydrateProducts(auditRows as unknown as Product[]); }
// Con dictámenes de texto (atados a su fila) se conserva la regresión original: fusionar perdería sujetos.
function rows() { return withTextReviews(exactRows()); }
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-09T16:37:22Z')); });
afterEach(() => vi.useRealTimers());

describe('regresión de la búsqueda pública Ryzen 5600', () => {
  it.each([false, true])('conserva cuatro filas y sus sujetos vigentes originales en la página, reversed=%s', (reverse) => {
    const input = reverse ? rows().reverse() : rows(); const snapshot = JSON.stringify(input);
    const subjects = (products: Product[]) => products.flatMap(product => product.prices
      .filter(offer => isComparableStoreOffer(offer, product) && isCatalogOfferFresh(offer.lastUpdated))
      .map(offer => JSON.stringify({ name: product.name, category: product.category, offer }))).sort();
    const before = subjects(input);
    expect(before).toHaveLength(5);
    const result = dedupeCpuSearchProducts(input);
    expect(result).toHaveLength(4);
    expect(subjects(result)).toEqual(before);
    // Preserva también dictámenes, sourceIdentity y fechas de cada oferta,
    // incluidos los datos históricos que no acreditan un mínimo vigente.
    expect(result).toEqual(input);
    expect(result.find(product => product.id === canonicalId)!.lowestPrice).toBe(233700);
    expect(JSON.stringify(input)).toBe(snapshot);
  });
  it.each([false, true])('con pruebas de atributos exactos, junta las tres filas sin empaque y no pierde ninguna oferta elegible, reversed=%s', (reverse) => {
    // Desde el 06/12/2026 una prueba exact-attributes se recalcula contra el nombre de la tarjeta: las tres
    // filas sin empaque declarado son la misma pieza y se juntan; la BOX queda aparte.
    const input = reverse ? exactRows().reverse() : exactRows();
    const eligible = (products: Product[]) => products.flatMap(product => product.prices
      .filter(offer => isComparableStoreOffer(offer, product) && isCatalogOfferFresh(offer.lastUpdated))
      .map(offer => JSON.stringify(offer))).sort();
    const result = dedupeCpuSearchProducts(input);
    expect(result).toHaveLength(2);
    expect(result.filter(product => /BOX/.test(product.name))).toHaveLength(1);
    expect(eligible(result)).toEqual(eligible(input));
    expect(Math.min(...result.filter(product => !/BOX/.test(product.name)).map(product => product.lowestPrice))).toBe(233700);
  });
  it.each([false, true])('conserva el contrato legacy de agrupación fuera de la página CPU, reversed=%s', (reverse) => {
    const input = reverse ? rows().reverse() : rows(); const snapshot = JSON.stringify(input);
    const result = dedupeNearDuplicates(input);
    expect(result).toHaveLength(2);
    const canonical = result.find(product => product.id === canonicalId)!;
    expect(canonical.name).toBe('Procesador Amd Ryzen 5 5600 6C/12T Sin Video');
    expect(canonical.lowestPrice).toBe(233700);
    expect(canonical.lowestPrice).toBe(getRecentProductOffers(canonical)[0].price);
    expect(canonical.prices.some(offer => offer.price === 229000)).toBe(true);
    expect(canonical.prices.find(offer => offer.price === 229000)!.lastUpdated.toISOString()).toContain('2026-09-22');
    expect(result.find(product => /BOX/.test(product.name))!.prices[0].price).toBe(287270.1);
    expect(JSON.stringify(input)).toBe(snapshot);
  });
  it('no fusiona BOX/TRAY, refrigeración distinta ni presentación desconocida', () => {
    const base = rows()[1];
    const variants = ['AMD Ryzen 5 5600', 'AMD Ryzen 5 5600 BOX', 'AMD Ryzen 5 5600 TRAY',
      'AMD Ryzen 5 5600 con cooler', 'AMD Ryzen 5 5600 sin cooler'];
    const input = variants.map((name, index) => ({ ...base, id: `cpu-${index}`, name, model: name, prices: [] }));
    expect(dedupeCpuSearchProducts(input)).toHaveLength(5);
    expect(dedupeNearDuplicates(input.reverse())).toHaveLength(5);
    expect(groupSearchProducts(input, new Map(), [], '', 'procesadores')).toHaveLength(5);
  });
  it('normalizar el display no borra presentación ni cooler publicados', () => {
    const base = rows()[1];
    const input = ['AMD Ryzen 5 5600 BOX', 'AMD Ryzen 5 5600 TRAY'].map((name, index) => ({ ...base, id: `cpu-${index}`, name, model: name }));
    const normalized = new Map(input.map(product => [product.name, 'AMD Ryzen 5 5600']));
    expect(groupSearchProducts(input, normalized, [], '', 'procesadores')).toHaveLength(2);
  });
  it('una misma tienda conserva la publicación alternativa cuando la barata está pendiente', () => {
    const base = rows()[1]; const valid = base.prices.find(offer => offer.storeId === 'gamingcity')!;
    const bad = { ...valid, url: 'https://gamingcity.com.ar/ryzen-5-5600-tray-sin-cooler', price: 100,
      sourceIdentity: { title: 'CPU AMD Ryzen 5 5600 TRAY SIN COOLER', listingRef: 'gamingcity:id:123' } };
    const duplicate = { ...base, id: 'alias', prices: [bad] };
    const merged = dedupeCpuSearchProducts([duplicate, { ...base, prices: [valid] }])[0];
    expect(merged.prices).toHaveLength(2);
    expect(merged.lowestPrice).toBe(233700);
  });
});
