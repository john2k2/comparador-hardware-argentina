import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbProductRow } from '@/lib/persistence/product-read-types';
import { mapDbProduct } from '@/lib/persistence/product-read-mapper';
import { buildOfferPresentation } from '@/lib/product/offer-presentation';
import { resolveDropDetails } from './drop-details';
import { buildPriceDrops } from './price-drops';

const now = '2026-12-19T23:10:00Z';
function cpu(id: string, model: string, store: string, price: number): DbProductRow {
  const slug = model.toLowerCase().replaceAll(' ', '-');
  const urls: Record<string, string> = {
    integradosargentinos: `https://www.integradosargentinos.com/productos/procesador-amd-ryzen-${slug}-4-70ghz-am5-ddr5/`,
    noxie: 'https://noxiestore.com/procesadores/amd/procesador-amd-ryzen-9-7900x-12-nucleos-am5-s-cooler-y-c-video-28595.html',
    gamingpoint: 'https://gamingpoint.com.ar/procesadores/amd/procesador-amd-ryzen-5-7600x-sixcore-5.3ghz-turbo-s-video-am5-38721.html',
  };
  return {
    id, name: 'Procesador AMD Ryzen ' + model, category: 'procesadores', brand: 'AMD', model,
    description: null, image: null, normalized_title: null, canonical_product_key: 'procesadores::cpu:ryzen' + slug.replace('-', ''),
    family_key: null, variant_key: null, refresh_priority: null, last_scraped_at: null, last_normalized_at: null,
    specs: {}, lowest_price: price, highest_price: price, average_price: price, created_at: now, updated_at: now,
    product_prices: [{ store_id: store, url: urls[store] ?? `https://${store}.com.ar/producto/amd-ryzen-${slug}/`,
      price, original_price: null, stock: 'in-stock', installment_count: null, installment_amount: null, last_updated: now }],
  };
}

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(now)); });
afterEach(() => vi.useRealTimers());

describe('bajas contra la ficha de destino', () => {
  it.each([
    ['9 7900X', 907250, 'noxie', 620000],
    ['5 7600X', 584451, 'gamingpoint', 360191],
  ] as const)('resuelve el agrupado del Ryzen %s y recalcula con su historial', (model, old, store, price) => {
    const seed = cpu('agrupado-anterior', model, 'integradosargentinos', old);
    const target = cpu('agrupado-final', model, store, price);
    const other = { ...cpu('otro', '5 7600', 'mexx', 290000), canonical_product_key: seed.canonical_product_key };
    const { products, listings } = resolveDropDetails([mapDbProduct(seed), mapDbProduct(target)], [target, seed, other]);
    expect(products.map(p => p.id)).toEqual([target.id]);
    expect(listings.map(l => l.source_id).sort()).toEqual([seed.id, target.id]);
    const best = buildOfferPresentation(products[0], products[0].prices).bestOffer;
    const history = { product_id: target.id, typical: price * 1.25, min30: price, days: 10 };
    const [drop] = buildPriceDrops([history], products);
    expect(drop).toMatchObject({ today: price, storeName: best.storeName, url: target.product_prices![0].url, observedAt: best.lastUpdated });
    expect(drop.dropPercent).toBeCloseTo(0.2);
    expect(buildPriceDrops([{ ...history, product_id: seed.id }], products)).toEqual([]);
    expect(buildPriceDrops([{ ...history, typical: price }], products)).toEqual([]);
    expect(buildPriceDrops([{ ...history, days: 4 }], products)).toEqual([]);
  });

  it('no sustituye al ganador con referencias baratas sin stock o vencidas', () => {
    const target = cpu('agrupado-final', '5 7600X', 'gamingpoint', 360191);
    const second = cpu('otra', '5 7600X', 'mexx', 410000);
    const stale = cpu('vieja', '5 7600X', 'katech', 290000);
    stale.product_prices![0].last_updated = '2026-12-18T23:09:59Z';
    const sold = cpu('agotada', '5 7600X', 'venex', 280000);
    sold.product_prices![0].stock = 'out-of-stock';
    const seeds = [mapDbProduct(target)];
    const { products } = resolveDropDetails(seeds, [target, second, stale, sold]);
    expect(products).toHaveLength(1);
    expect(buildPriceDrops([{ product_id: target.id, typical: 400000, min30: 380000, days: 5 }], products)[0].today).toBe(360191);
    expect(resolveDropDetails(seeds, [target, stale, sold]).products).toEqual([]);
  });
});

const { rpc, from } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/runtime-flags', () => ({ isStableRuntimeMode: () => false }));
vi.mock('@/lib/server/supabase-server', () => ({ getServerSupabaseReadClient: () => ({ rpc, from }) }));

it('el lector usa la referencia final y nunca vuelve al porcentaje anterior si falla la consulta', async () => {
  const { computePriceDrops } = await import('./price-drops-producer');
  const seed = cpu('anterior', '9 7900X', 'integradosargentinos', 907250);
  const target = cpu('agrupado-final', '9 7900X', 'noxie', 620000);
  const reply = (data: unknown[]) => ({ abortSignal: async () => ({ data, count: data.length }) });
  from.mockImplementation(() => ({
    select: () => ({
      in: (key: string) => key === 'id' ? reply([seed])
        : { order: () => ({ order: () => reply([target, seed]) }) },
    }),
  }));
  const candidate = reply([{ product_id: seed.id, typical: 1145827, days: 10, min30: 980000 }]);
  rpc.mockReturnValueOnce(candidate).mockReturnValueOnce(reply([
    { product_id: target.id, typical: 775000, min30: 730000, days: 7 },
  ]));
  const result = await computePriceDrops();
  expect(result).toHaveLength(1);
  expect(result![0]).toMatchObject({ product: { id: target.id }, today: 620000, typical: 775000 });
  expect(result![0].dropPercent).toBeCloseTo(0.2);
  expect(rpc).toHaveBeenLastCalledWith('catalog_drop_references', {
    p_listings: expect.arrayContaining([expect.objectContaining({ target: target.id, source_id: seed.id })]),
  });
  rpc.mockReturnValueOnce(candidate).mockReturnValueOnce({ abortSignal: async () => ({ error: 'timeout' }) });
  expect(await computePriceDrops()).toBeNull();
});

it('la muestra compacta mantiene sólo el 7900X con los valores del corte del 19/12', async () => {
  const { makeDropSnapshot } = await import('./price-drops-producer');
  const { readDropSnapshot, DROP_TTL } = await import('./drop-snapshot');
  const old9 = cpu('anterior9', '9 7900X', 'integradosargentinos', 907250);
  const old5 = cpu('anterior5', '5 7600X', 'integradosargentinos', 584451);
  const nine = cpu('agrupado-7900x', '9 7900X', 'noxie', 620000);
  const five = cpu('agrupado-7600x', '5 7600X', 'gamingpoint', 360191);
  const { products } = resolveDropDetails([old9, old5].map(mapDbProduct), [nine, five, old9, old5]);
  expect(products).toHaveLength(2);
  const drops = buildPriceDrops([
    { product_id: nine.id, typical: 684689.67, min30: 620000, days: 30 },
    { product_id: five.id, typical: 358999.12, min30: 346485, days: 30 },
  ], products);
  const payload = makeDropSnapshot(drops, Date.now());
  expect(payload.cards[0].product).not.toHaveProperty('prices');
  const cards = readDropSnapshot(JSON.parse(JSON.stringify(payload)), new Date(Date.now() + DROP_TTL).toISOString());
  expect(cards).toHaveLength(1);
  expect(cards![0]).toMatchObject({ product: { id: nine.id }, today: 620000, lowest30: true });
  expect(cards![0].dropPercent).toBeCloseTo(0.09448);
});
