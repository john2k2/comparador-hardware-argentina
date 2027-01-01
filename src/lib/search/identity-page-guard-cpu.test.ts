import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbProductRow } from '@/lib/persistence/product-read-types';
import { mapDbGuideProduct } from '@/lib/persistence/product-read-mapper';
import { computeCurrentStorePriceStats, isComparableStoreOffer } from '@/lib/price-utils';
import { isBundleLikeTitle } from '@/lib/product-identity';
import { guardIdentityPage } from './identity-page-guard';
import fixture from './identity-page-guard-cpu.fixture.json';

// Regresión del 06/12/2026: tarjetas reales de la búsqueda agrupada de CPU que guardIdentityPage excluía
// porque sus ofertas traían pruebas exact-attributes atadas al nombre de otra fila (#141).
type Card = { q: string; row: DbProductRow };
const cards = (fixture as unknown as { cards: Card[] }).cards;
const card = ({ row }: Card) => ({ ...mapDbGuideProduct(row), lowestPrice: Number(row.lowest_price),
  highestPrice: Number(row.highest_price), averagePrice: Number(row.average_price) });

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(fixture.observedAt)); });
afterEach(() => vi.useRealTimers());

describe('tarjetas de CPU de la búsqueda agrupada (06/12/2026)', () => {
  it('ninguna tarjeta queda excluida por pruebas atadas a otra fila', () => {
    expect(cards.length).toBeGreaterThanOrEqual(10);
    const guarded = guardIdentityPage(cards.map(card));
    expect(guarded.identityExcludedOnPage).toBe(0);
    expect(guarded.products).toHaveLength(cards.length);
  });
  it.each(cards.map(item => [item.q, item.row.id, item] as const))('%s: %s tiene precio comparable vigente', (_q, _id, item) => {
    const product = card(item);
    const stats = computeCurrentStorePriceStats(product.prices, product);
    expect(stats.comparablePrices.length).toBeGreaterThan(0);
    expect(stats.lowest).toBeGreaterThan(0);
  });
  it('los combos «+ … Water Cooler» no cuentan como el procesador suelto', () => {
    const item = cards.find(c => c.row.id === 'agrupado-motherboards-intel-core-i5-14600k-1d89stn')!;
    const product = card(item);
    const combos = product.prices.filter(offer => isBundleLikeTitle(offer.sourceIdentity?.title ?? ''));
    expect(combos.length).toBeGreaterThan(0);
    expect(combos.every(offer => !isComparableStoreOffer(offer, product))).toBe(true);
    expect(computeCurrentStorePriceStats(product.prices, product).lowest).toBe(505350);
  });
});
