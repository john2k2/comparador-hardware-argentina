import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isComparableStoreOffer } from '@/lib/price-utils';
import { DEFAULT_OFFER_PRICE_BOUNDS, OFFER_PRICE_BOUNDS, isPlausibleOfferPrice } from './offer-price-bounds';

const MIGRATION = path.resolve(__dirname, '../../../supabase/migrations/20261208130000_offer_price_bounds.sql');

/** Lee el CASE de techos de public.catalog_offer_price_plausible. */
function readSqlCeilings(): { max: Map<string, number>; maxElse: number } {
  const sql = readFileSync(MIGRATION, 'utf8');
  const cases = [...sql.matchAll(/case p_category([\s\S]*?)else (\d+) end/g)];
  expect(cases).toHaveLength(1);
  const max = new Map([...cases[0][1].matchAll(/when '([a-z-]+)' then (\d+)/g)].map(([, key, value]) => [key, Number(value)]));
  return { max, maxElse: Number(cases[0][2]) };
}

describe('isPlausibleOfferPrice', () => {
  it('rechaza dos precios pegados por el parser', () => {
    // Combo teclado y mouse de Logg: "13990" + "17490".
    expect(isPlausibleOfferPrice(1_399_017_490, 'perifericos')).toBe(false);
    // RAM DDR3 de Gaming City.
    expect(isPlausibleOfferPrice(3_324_931_499, 'memoria-ram')).toBe(false);
    expect(isPlausibleOfferPrice(31_534_242, 'motherboards')).toBe(false);
  });

  it('no pone piso: un accesorio barato sigue siendo comparable', () => {
    expect(isPlausibleOfferPrice(1, 'procesadores')).toBe(true);
    expect(isPlausibleOfferPrice(0, 'procesadores')).toBe(false);
  });

  it('acepta los precios legítimos más caros vistos', () => {
    expect(isPlausibleOfferPrice(10_600_000, 'tarjetas-graficas')).toBe(true); // RTX 5090
    expect(isPlausibleOfferPrice(15_900_000, 'computadoras')).toBe(true); // workstation
    expect(isPlausibleOfferPrice(49_400_000, 'perifericos')).toBe(true); // UPS APC 20 kVA
    expect(isPlausibleOfferPrice(41_100_000, 'almacenamiento')).toBe(true); // SSD SAS HP
    expect(isPlausibleOfferPrice(310, 'perifericos')).toBe(true); // accesorio barato
  });

  it('usa el rango amplio con una categoría desconocida', () => {
    expect(isPlausibleOfferPrice(70_000_000, undefined)).toBe(true);
    expect(isPlausibleOfferPrice(90_000_000, 'otra')).toBe(false);
    expect(isPlausibleOfferPrice(Number.NaN, 'procesadores')).toBe(false);
  });

  it('deja fuera de las comparables una oferta con precio imposible', () => {
    const offer = { storeId: 'logg', price: 1_399_017_490, stock: 'in-stock' };
    expect(isComparableStoreOffer(offer, { name: 'Combo Teclado y Mouse Inalámbrico', category: 'perifericos' })).toBe(false);
    expect(isComparableStoreOffer({ ...offer, price: 31_990 }, { name: 'Combo Teclado y Mouse Inalámbrico', category: 'perifericos' })).toBe(true);
  });

  it('coincide con public.catalog_offer_price_plausible', () => {
    const sql = readSqlCeilings();
    expect([...sql.max.keys()].sort()).toEqual(Object.keys(OFFER_PRICE_BOUNDS).sort());
    for (const [category, bounds] of Object.entries(OFFER_PRICE_BOUNDS)) {
      expect(bounds.min, category).toBe(0);
      expect(sql.max.get(category), category).toBe(bounds.max);
    }
    expect(DEFAULT_OFFER_PRICE_BOUNDS.min).toBe(0);
    expect(sql.maxElse).toBe(DEFAULT_OFFER_PRICE_BOUNDS.max);
  });
});
