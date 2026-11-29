import { describe, expect, it } from 'vitest';
import { percentAboveLow, summarizePriceHistory, type PriceHistoryRow } from './price-history-summary';

const NOW = Date.parse('2026-11-29T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const row = (daysAgo: number, price: number, storeId = 'a', offerUrl = `https://${storeId}.example/p`): PriceHistoryRow =>
  ({ storeId, offerUrl, price, recordedAt: new Date(NOW - daysAgo * DAY).toISOString() });

describe('summarizePriceHistory', () => {
  it('separa el mínimo de 30 días del de 90', () => {
    const summary = summarizePriceHistory([row(1, 120), row(2, 110), row(3, 110), row(50, 90), row(51, 90), row(80, 130)], NOW);
    expect(summary?.low30).toMatchObject({ price: 110, storeId: 'a' });
    expect(summary?.low90).toMatchObject({ price: 90 });
    expect(summary?.observations).toBe(6);
  });

  it('ignora un precio visto una sola vez (lectura errónea)', () => {
    const summary = summarizePriceHistory([row(1, 10), row(2, 100), row(3, 100), row(40, 150)], NOW);
    expect(summary?.low90?.price).toBe(100);
  });

  it('exige que la repetición sea de la misma publicación', () => {
    const summary = summarizePriceHistory([row(1, 80, 'a'), row(2, 80, 'b'), row(3, 100, 'c'), row(4, 100, 'c'), row(30, 100, 'c')], NOW);
    expect(summary?.low90).toMatchObject({ price: 100, storeId: 'c' });
  });

  it('no habla de un período sin dos semanas de historia', () => {
    expect(summarizePriceHistory([row(1, 100), row(5, 100)], NOW)).toBeNull();
  });

  it('descarta filas fuera de 90 días, futuras o inválidas', () => {
    const summary = summarizePriceHistory([row(100, 10), row(101, 10), row(-2, 20), row(-3, 20), row(1, Number.NaN), row(2, 50), row(20, 50)], NOW);
    expect(summary?.low90?.price).toBe(50);
    expect(summary?.observations).toBe(2);
  });

  it('sin mínimo confirmado no hay resumen', () => {
    expect(summarizePriceHistory([row(1, 100), row(30, 110)], NOW)).toBeNull();
  });
});

describe('percentAboveLow', () => {
  it('redondea y da 0 cuando hoy es el mínimo o está por debajo', () => {
    expect(percentAboveLow(115, 100)).toBe(15);
    expect(percentAboveLow(100, 100)).toBe(0);
    expect(percentAboveLow(95, 100)).toBe(0);
  });
});
