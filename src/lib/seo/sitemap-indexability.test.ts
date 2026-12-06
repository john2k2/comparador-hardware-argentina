import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DbProductRow } from '@/lib/persistence/product-read-types';
import { mapDbGuideProduct, mapDbProduct } from '@/lib/persistence/product-read-mapper';
import { getAvailableComparableStorePrices } from '@/lib/price-utils';

const { readClient, sqlEnabled } = vi.hoisted(() => ({ readClient: vi.fn(), sqlEnabled: vi.fn(() => false) }));
vi.mock('@/lib/server/supabase-server', () => ({ getServerSupabaseReadClient: readClient }));
vi.mock('@/lib/catalog/catalog-backend', () => ({ isD1CatalogEnabled: sqlEnabled }));
// Los mapeos reales, envueltos para contar cuántas veces se mapea cada fila.
vi.mock('@/lib/persistence/product-read-mapper', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/persistence/product-read-mapper')>();
  return { ...real, mapDbProduct: vi.fn(real.mapDbProduct), mapDbGuideProduct: vi.fn(real.mapDbGuideProduct) };
});

import {
  chunkForInFilter, decideSitemapProduct, keepIndexableSitemapRows, readSitemapProductDecisions, sitemapFilterHeader,
  sitemapFilterTimeoutMs, sitemapIdentityKey, SITEMAP_DECISION_SELECT, SITEMAP_FILTER_MIN_MS, SITEMAP_ROUTE_BUDGET_MS, type SitemapReadReport,
} from './sitemap-indexability';

const NAME = 'Teclado Mecanico Logitech G413 SE Black';
const KEY = 'perifericos::teclado-logitech-g413-se';
const observedAt = new Date(Date.now() - 3_600_000).toISOString();

function offer(store: string, price = 85_000, stock = 'in-stock') {
  return { store_id: store, url: `https://${store}.example/producto/teclado-mecanico-logitech-g413-se-black`, price, original_price: null,
    stock, installment_count: null, installment_amount: null, last_updated: observedAt };
}
function row(id: string, stores: string[], overrides: Partial<DbProductRow> = {}): DbProductRow {
  return { id, name: NAME, category: 'perifericos', brand: 'Logitech', model: 'G413 SE', description: null, image: null,
    normalized_title: null, canonical_product_key: KEY, family_key: null, variant_key: null, refresh_priority: null,
    last_scraped_at: observedAt, last_normalized_at: null, specs: {}, lowest_price: 85_000, highest_price: 85_000,
    average_price: 85_000, created_at: '2026-11-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
    product_prices: stores.map((store) => offer(store)), ...overrides };
}

afterEach(() => { vi.clearAllMocks(); vi.useRealTimers(); sqlEnabled.mockReturnValue(false); });

describe('decisión de la ficha para el sitemap', () => {
  it('fixture: cada oferta de prueba es comparable por sí sola', () => {
    const product = mapDbProduct(row('agrupado-a', ['tienda-a', 'tienda-b']));
    expect(getAvailableComparableStorePrices(product.prices, product)).toHaveLength(2);
  });

  it('indexa una ficha canónica con dos tiendas comparables', () => {
    const base = row('agrupado-a', ['tienda-a', 'tienda-b']);
    expect(decideSitemapProduct('agrupado-a', base, [base])).toBe('index');
  });

  it('cuenta las ofertas de las filas exactas del agrupado, como el detalle de la ficha', () => {
    const base = row('agrupado-a', ['tienda-a']);
    const sibling = row('cg-123', ['tienda-b']);
    expect(decideSitemapProduct('agrupado-a', base, [base])).toBe('noindex');
    expect(decideSitemapProduct('agrupado-a', base, [base, sibling])).toBe('index');
    // Otra categoría con la misma clave no suma ofertas.
    expect(decideSitemapProduct('agrupado-a', base, [base, { ...sibling, category: 'monitores' }])).toBe('noindex');
  });

  it('una tienda sin stock o con una sola oferta comparable queda noindex (thin-offers)', () => {
    const base = row('agrupado-a', [], { product_prices: [offer('tienda-a'), offer('tienda-b', 85_000, 'out-of-stock')] });
    expect(decideSitemapProduct('agrupado-a', base, [base])).toBe('noindex');
  });

  it('las ofertas de más de una semana no cuentan: una ficha con precios vencidos sale del sitemap', () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    const withAges = (...ages: number[]) => row('agrupado-a', [], {
      product_prices: ages.map((days, index) => ({ ...offer(`tienda-${index}`), last_updated: daysAgo(days) })),
    });
    const stale = withAges(150, 150);
    expect(decideSitemapProduct('agrupado-a', stale, [stale])).toBe('noindex');
    // Una tienda vencida y una fresca: queda una sola, no alcanza.
    const half = withAges(1, 30);
    expect(decideSitemapProduct('agrupado-a', half, [half])).toBe('noindex');
    // Dos días sin relevar (scraper caído) no la sacan del índice.
    const recent = withAges(2, 6);
    expect(decideSitemapProduct('agrupado-a', recent, [recent])).toBe('index');
  });

  it('una ficha que la página redirige con 308 a la variante canónica sale del sitemap', () => {
    const base = row('agrupado-viejo', ['tienda-a', 'tienda-b'], { updated_at: '2026-11-01T00:00:00Z' });
    const canonical = row('agrupado-nuevo', ['tienda-a', 'tienda-b'], { updated_at: '2026-12-02T00:00:00Z' });
    expect(decideSitemapProduct('agrupado-viejo', base, [base, canonical])).toBe('redirect');
    expect(decideSitemapProduct('agrupado-nuevo', canonical, [base, canonical])).toBe('index');
    // Un candidato con otro modelo no es la misma variante: no hay redirección.
    const other = { ...canonical, name: 'Teclado Mecanico Logitech G915 TKL Black' };
    expect(decideSitemapProduct('agrupado-viejo', base, [base, other])).toBe('index');
    // Una fila no agrupada no es destino canónico.
    expect(decideSitemapProduct('agrupado-viejo', base, [base, { ...canonical, id: 'cg-999' }])).toBe('index');
  });

  it('sin fila base es 404; sin lectura completa del agrupado queda sin decidir', () => {
    expect(decideSitemapProduct('agrupado-a', undefined, [])).toBe('not-found');
    expect(decideSitemapProduct('agrupado-a', row('agrupado-a', ['tienda-a', 'tienda-b']), undefined)).toBe('unknown');
  });

  it('más de 200 filas en la misma categoría: la ficha no arma el detalle', () => {
    const base = row('agrupado-a', ['tienda-a', 'tienda-b']);
    const crowd = Array.from({ length: 200 }, (_, index) => row(`cg-${index}`, []));
    expect(decideSitemapProduct('agrupado-a', base, [base, ...crowd])).toBe('not-found');
    expect(decideSitemapProduct('agrupado-a', base, [base, ...crowd.slice(1)])).toBe('index');
  });

  it('un id no agrupado nunca es indexable', () => {
    const base = row('cg-1', ['tienda-a', 'tienda-b'], { canonical_product_key: null });
    expect(decideSitemapProduct('cg-1', base, undefined)).toBe('noindex');
  });
});

type Filter = { column: string; values: string[]; limit?: number; select?: string; orders?: string[] };
type FakeOptions = { fail?: boolean | ((call: Filter) => boolean); maxRows?: number; afterCall?: (call: Filter) => void };
function fakeSupabase(rows: DbProductRow[], { fail = false, maxRows = 1000, afterCall }: FakeOptions = {}) {
  const calls: Filter[] = [];
  const client = { from: (table: string) => {
    expect(table).toBe('products');
    const state: Filter = { column: '', values: [], orders: [] };
    const run = async (signal?: AbortSignal) => {
      const call = { ...state, orders: [...(state.orders ?? [])] };
      calls.push(call);
      try {
        // Como postgrest-js: un pedido abortado o fallido vuelve como error, no como excepción.
        if (signal?.aborted) return { data: null, error: { message: 'AbortError: This operation was aborted' } };
        if (typeof fail === 'function' ? fail(call) : fail) return { data: null, error: { message: 'gateway timeout' } };
        const column = state.column as 'id' | 'canonical_product_key';
        // Como PostgreSQL: ordena por las columnas pedidas, en orden, y después corta.
        const sortKey = (item: DbProductRow) => (state.orders ?? []).map((name) => String(item[name as keyof DbProductRow] ?? ''));
        const data = rows.filter((item) => state.values.includes(item[column] as string))
          .sort((first, second) => {
            const a = sortKey(first), b = sortKey(second);
            for (let index = 0; index < a.length; index += 1) if (a[index] !== b[index]) return a[index] < b[index] ? -1 : 1;
            return 0;
          })
          .slice(0, Math.min(state.limit ?? maxRows, maxRows));
        return { data, error: null };
      } finally { afterCall?.(call); }
    };
    const builder = {
      select: (columns: string) => { state.select = columns; return builder; },
      in: (column: string, values: string[]) => { state.column = column; state.values = values; return builder; },
      order: (name: string) => { state.orders?.push(name); return builder; },
      limit: (value: number) => { state.limit = value; return builder; },
      abortSignal: (signal: AbortSignal) => run(signal),
    };
    return builder;
  } };
  return { client, calls };
}

describe('lectura en lote del sitemap', () => {
  it('arma lotes que entran en la línea de pedido de nginx (8 KB) aun con ids o claves largas', () => {
    const ids = Array.from({ length: 1000 }, (_, index) => `agrupado-perifericos-bespdclawsc1-dkon2161st-ducky-mini-one-teclado-${index}`);
    const keys = Array.from({ length: 300 }, (_, index) => `memoria-ram::name:memoria-ram-${'x'.repeat(index % 200)}-ddr4 16gb (${index})`);
    for (const values of [ids, keys]) {
      const chunks = chunkForInFilter(values);
      expect(chunks.flat()).toEqual(values);
      for (const part of chunks) {
        expect(part.length).toBeLessThanOrEqual(50);
        expect(new URLSearchParams({ id: `in.(${part.map((value) => `"${value}"`).join(',')})` }).toString().length).toBeLessThan(5_000);
      }
    }
  });

  it('lee las fichas por id y su agrupado por la clave mapeada, en lotes chicos', async () => {
    const rows = [row('agrupado-a', ['tienda-a', 'tienda-b']), row('agrupado-b', ['tienda-a'], { canonical_product_key: 'perifericos::b', name: 'Mouse Logitech G203' }),
      row('cg-5', ['tienda-b'], { canonical_product_key: 'perifericos::b', name: 'Mouse Logitech G203' })];
    const ids = ['agrupado-a', 'agrupado-b', 'agrupado-falta', ...Array.from({ length: 60 }, (_, index) => `agrupado-x${index}`)];
    const { client, calls } = fakeSupabase(rows);
    const decisions = await readSitemapProductDecisions(client as never, ids, AbortSignal.timeout(1000));
    expect(decisions.get('agrupado-a')).toBe('index');
    expect(decisions.get('agrupado-falta')).toBe('not-found');
    expect(calls.filter((call) => call.column === 'id').map((call) => call.values.length)).toEqual([50, 13]);
    expect(calls.filter((call) => call.column === 'canonical_product_key').flatMap((call) => call.values).sort())
      .toEqual([KEY, 'perifericos::b'].sort());
    // Las dos lecturas piden sólo lo que usa la decisión, sin `product_prices (*)` ni descripción o imagen.
    expect(new Set(calls.map((call) => call.select))).toEqual(new Set([SITEMAP_DECISION_SELECT]));
    expect(SITEMAP_DECISION_SELECT).not.toMatch(/\(\s*\*\s*\)|description|image/);
  });

  it('mide cuánto tarda cada fase y cuántas filas trae la lectura por clave', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const rows = [row('agrupado-a', ['tienda-a', 'tienda-b']), row('cg-1', ['tienda-c'])];
    // Cada lectura por id "tarda" 120 ms y cada lectura por clave 450 ms.
    const { client } = fakeSupabase(rows, { afterCall: (call) => vi.setSystemTime(Date.now() + (call.column === 'id' ? 120 : 450)) });
    const report: SitemapReadReport = { failedReads: 0 };
    await readSitemapProductDecisions(client as never, ['agrupado-a'], AbortSignal.timeout(1000), report);
    expect(report).toEqual({ failedReads: 0, idsMs: 120, keysMs: 450, keyCount: 1, relatedRows: 2, largestGroup: 2, largestGroupKey: KEY });
  });

  it('mapea la ficha con ofertas una vez y completas sólo las filas hermanas de la misma variante con ofertas', async () => {
    const base = row('agrupado-a', ['tienda-a']);
    const sibling = row('cg-1', ['tienda-b']);
    const empty = row('cg-sin-ofertas', []);
    // Misma clave, otro modelo: la ficha no suma sus ofertas (shareExactProductVariant).
    const other = row('cg-otro', ['tienda-c'], { name: 'Teclado Mecanico Logitech G915 TKL Black' });
    const { client } = fakeSupabase([base, sibling, empty, other]);
    vi.mocked(mapDbProduct).mockClear(); vi.mocked(mapDbGuideProduct).mockClear();
    const decisions = await readSitemapProductDecisions(client as never, ['agrupado-a'], AbortSignal.timeout(1000));
    expect(decisions.get('agrupado-a')).toBe('index');
    const baseCalls = vi.mocked(mapDbProduct).mock.calls.map(([item]) => item).filter((item) => item.id === 'agrupado-a');
    // Una para la clave (sin ofertas, lo barato) y una completa, justo antes de decidir.
    expect(baseCalls.map((item) => item.product_prices?.length ?? 0)).toEqual([0, 1]);
    const guideCalls = vi.mocked(mapDbGuideProduct).mock.calls.map(([item]) => item);
    expect(guideCalls.filter((item) => item.product_prices?.length).map((item) => item.id).sort()).toEqual(['agrupado-a', 'cg-1']);
    // La variante se comprueba sin ofertas; la fila vacía ni se mira.
    expect(guideCalls.filter((item) => !item.product_prices?.length).map((item) => item.id).sort()).toEqual(['agrupado-a', 'cg-1', 'cg-otro']);
    // Sin ofertas no suma tiendas, pero sigue contando para el tope de 200 filas de la ficha.
    expect(decideSitemapProduct('agrupado-a', base, [base, sibling, ...Array.from({ length: 199 }, (_, index) => row(`cg-v${index}`, []))])).toBe('not-found');
  });

  it('la clave sin ofertas es la misma que calcula la ficha (RAM y GPU la recalculan del nombre)', () => {
    const cases = [row('agrupado-a', ['tienda-a']),
      row('agrupado-ram', ['tienda-a'], { category: 'memoria-ram', name: 'Memoria Kingston Fury Beast DDR4 16GB 3200MHz CL16 Black', canonical_product_key: 'vieja' }),
      row('agrupado-gpu', ['tienda-a'], { category: 'tarjetas-graficas', name: 'Placa de Video MSI GeForce RTX 4060 Ventus 2X Black 8GB OC', canonical_product_key: 'vieja' })];
    for (const item of cases) expect(sitemapIdentityKey(item)).toBe(mapDbProduct(item).canonicalProductKey);
    expect(sitemapIdentityKey(cases[1])).not.toBe('vieja');
  });

  it('con una respuesta llena completa las claves que vinieron enteras y relee sólo la última; la que sola llena queda sin decidir', async () => {
    const keys = ['perifericos::k1', 'perifericos::k2'];
    const bases = keys.map((key, index) => row(`agrupado-k${index}`, ['tienda-a', 'tienda-b'], { canonical_product_key: key, name: `${NAME} ${index}` }));
    const filler = Array.from({ length: 1000 }, (_, index) => row(`cg-f${index}`, [], { canonical_product_key: keys[1], name: `${NAME} 1` }));
    const { client, calls } = fakeSupabase([...bases, ...filler]);
    // PostgREST corta en 1.000 filas: llega k1 entera y 999 de k2. k1 queda completa; k2 se relee sola y no entra.
    const report: SitemapReadReport = { failedReads: 0 };
    const decisions = await readSitemapProductDecisions(client as never, ['agrupado-k0', 'agrupado-k1'], AbortSignal.timeout(1000), report);
    expect(decisions.get('agrupado-k0')).toBe('index');
    expect(decisions.get('agrupado-k1')).toBe('unknown');
    const keyCalls = calls.filter((call) => call.column === 'canonical_product_key');
    expect(keyCalls.map((call) => call.values)).toEqual([keys, [keys[1]]]);
    expect(keyCalls[0].orders).toEqual(['canonical_product_key', 'id']);
    expect(report).toMatchObject({ relatedRows: 2000, largestGroup: 1000, largestGroupKey: keys[1] });
  });

  it('el filtro de la página devuelve la clave del agrupado sólo cuando pasa las 200 filas', async () => {
    const big = row('agrupado-a', ['tienda-a', 'tienda-b']);
    const crowd = Array.from({ length: 201 }, (_, index) => row(`cg-${index}`, []));
    readClient.mockReturnValue(fakeSupabase([big, ...crowd]).client);
    const result = await keepIndexableSitemapRows([{ id: 'agrupado-a' }]);
    expect(result.reads).toMatchObject({ largestGroup: 202, largestGroupKey: KEY });
    readClient.mockReturnValue(fakeSupabase([big]).client);
    expect((await keepIndexableSitemapRows([{ id: 'agrupado-a' }])).reads?.largestGroupKey).toBeUndefined();
  });

  it('las filas de una clave vienen juntas aunque sus ids se intercalen con otra: ninguna queda cortada', async () => {
    const keyA = 'perifericos::a', keyB = 'perifericos::b';
    const baseA = row('agrupado-a', ['tienda-a', 'tienda-b'], { canonical_product_key: keyA, name: 'Mouse Logitech G203' });
    const baseB = row('agrupado-b', ['tienda-a', 'tienda-b'], { canonical_product_key: keyB, name: 'Mouse Logitech G305' });
    // Por id, a la clave A le tocan 100 filas antes de las 900 de B y 105 después: ordenando sólo por id,
    // la respuesta cortaría a A en 101 filas y la daría por completa (la ficha, con 206, no arma el detalle).
    const rowsA = [...Array.from({ length: 100 }, (_, index) => `p-${String(index).padStart(3, '0')}`),
      ...Array.from({ length: 105 }, (_, index) => `s-${String(index).padStart(3, '0')}`)]
      .map((id) => row(id, [], { canonical_product_key: keyA, name: 'Mouse Logitech G203' }));
    const rowsB = Array.from({ length: 900 }, (_, index) => row(`q-${String(index).padStart(3, '0')}`, [], { canonical_product_key: keyB, name: 'Mouse Logitech G305' }));
    const { client, calls } = fakeSupabase([baseA, baseB, ...rowsA, ...rowsB]);
    const decisions = await readSitemapProductDecisions(client as never, ['agrupado-a', 'agrupado-b'], AbortSignal.timeout(1000));
    expect(decisions.get('agrupado-a')).toBe('not-found');
    expect(decisions.get('agrupado-b')).toBe('not-found');
    expect(calls.filter((call) => call.column === 'canonical_product_key').map((call) => call.values)).toEqual([[keyA, keyB], [keyB]]);
  });
});

describe('filtro de la página del sitemap', () => {
  it('saca noindex y redirecciones, conserva indexables y los que no se pudieron decidir', async () => {
    const base = row('agrupado-a', ['tienda-a', 'tienda-b']);
    const thin = row('agrupado-thin', ['tienda-a'], { canonical_product_key: 'perifericos::thin', name: 'Mouse Redragon M711' });
    const old = row('agrupado-viejo', ['tienda-a', 'tienda-b'], { updated_at: '2026-11-01T00:00:00Z' });
    readClient.mockReturnValue(fakeSupabase([base, thin, old]).client);
    const input = ['agrupado-a', 'agrupado-thin', 'agrupado-viejo'].map((id) => ({ id, updated_at: null }));
    // agrupado-a es más nuevo que agrupado-viejo con la misma variante: agrupado-viejo redirige.
    const result = await keepIndexableSitemapRows(input);
    expect(result).toEqual({ rows: [input[0]], filter: 'applied', dropped: 2, undecided: 0, elapsedMs: expect.any(Number),
      reads: { idsMs: expect.any(Number), keysMs: expect.any(Number), keyCount: 2, relatedRows: 3, largestGroup: 2 } });
  });

  it('si la lectura falla, la página sale sin filtrar en lugar de un 503', async () => {
    readClient.mockReturnValue(fakeSupabase([], { fail: true }).client);
    const input = [{ id: 'agrupado-a' }];
    expect(await keepIndexableSitemapRows(input)).toEqual({ rows: input, filter: 'skipped', dropped: 0, undecided: 1, elapsedMs: expect.any(Number) });
    readClient.mockReturnValue(null);
    expect((await keepIndexableSitemapRows(input)).filter).toBe('skipped');
  });

  it('si falla una parte, saca lo que pudo decidir y avisa que quedó a medias', async () => {
    const keyed = row('agrupado-a', ['tienda-a', 'tienda-b']);
    const thin = row('agrupado-thin', ['tienda-a'], { canonical_product_key: null, name: 'Mouse Redragon M711' });
    // Fallan las lecturas por clave: agrupado-a queda sin decidir; agrupado-thin (sin clave) se decide igual.
    readClient.mockReturnValue(fakeSupabase([keyed, thin], { fail: (call) => call.column === 'canonical_product_key' }).client);
    const input = [{ id: 'agrupado-a' }, { id: 'agrupado-thin' }];
    expect(await keepIndexableSitemapRows(input)).toEqual({
      rows: [input[0]], filter: 'partial', dropped: 1, undecided: 1, elapsedMs: expect.any(Number),
      reads: { idsMs: expect.any(Number), keysMs: expect.any(Number), keyCount: 1, relatedRows: 0, largestGroup: 0 },
    });
  });

  it('sin tiempo para leer no consulta la base y sale sin filtrar', async () => {
    const { client, calls } = fakeSupabase([row('agrupado-a', ['tienda-a', 'tienda-b'])]);
    readClient.mockReturnValue(client);
    const result = await keepIndexableSitemapRows([{ id: 'agrupado-a' }], { timeoutMs: SITEMAP_FILTER_MIN_MS - 1 });
    expect(result.filter).toBe('skipped');
    expect(calls).toEqual([]);
  });

  it('el lector SQL (no productivo) no usa este filtro ni consulta Supabase', async () => {
    sqlEnabled.mockReturnValue(true);
    const input = [{ id: 'agrupado-a' }];
    expect(await keepIndexableSitemapRows(input)).toEqual({ rows: input, filter: 'skipped', dropped: 0, undecided: 1, elapsedMs: expect.any(Number) });
    expect(readClient).not.toHaveBeenCalled();
  });
});

describe('plazo del filtro', () => {
  it('usa lo que le queda al presupuesto de la ruta después de la RPC de la página', () => {
    expect(SITEMAP_ROUTE_BUDGET_MS).toBeLessThanOrEqual(15_000 - 2_000);
    expect(sitemapFilterTimeoutMs(1_500)).toBe(SITEMAP_ROUTE_BUDGET_MS - 1_500);
    expect(sitemapFilterTimeoutMs(SITEMAP_ROUTE_BUDGET_MS + 1)).toBe(0);
    expect(sitemapFilterTimeoutMs(-50)).toBe(SITEMAP_ROUTE_BUDGET_MS);
    // Con la RPC en su plazo máximo (6 s) el filtro todavía tiene más que el corte fijo anterior de 5 s.
    expect(sitemapFilterTimeoutMs(6_000)).toBeGreaterThan(5_000);
  });

  it('al vencer el plazo no empieza lecturas nuevas y deja sin decidir (no 404) lo que no leyó', async () => {
    const controller = new AbortController();
    const rows = [row('agrupado-sin-clave', ['tienda-a', 'tienda-b'], { canonical_product_key: null }), row('agrupado-y0', ['tienda-a', 'tienda-b'], { canonical_product_key: null })];
    const ids = ['agrupado-sin-clave', 'agrupado-falta', ...Array.from({ length: 48 }, (_, index) => `agrupado-x${index}`),
      ...Array.from({ length: 250 }, (_, index) => `agrupado-y${index}`)];
    // El plazo vence apenas vuelve el primer lote.
    const { client, calls } = fakeSupabase(rows, { afterCall: () => controller.abort() });
    const report: SitemapReadReport = { failedReads: 0 };
    const decisions = await readSitemapProductDecisions(client as never, ids, controller.signal, report);
    expect(calls).toHaveLength(1);
    expect(decisions.get('agrupado-sin-clave')).toBe('index');
    expect(decisions.get('agrupado-falta')).toBe('not-found');
    expect(decisions.get('agrupado-y0')).toBe('unknown');
    expect(decisions.get('agrupado-y1')).toBe('unknown');
    expect(report.failedReads).toBe(5);
  });

  it('la cabecera dice cuánto sacó, cuánto quedó sin decidir y cuánto tardó', () => {
    const base = { rows: [], dropped: 194, undecided: 0, elapsedMs: 2_345.6 };
    expect(sitemapFilterHeader({ ...base, filter: 'applied' })).toBe('applied; dropped=194; undecided=0; ms=2346');
    expect(sitemapFilterHeader({ ...base, filter: 'partial', undecided: 50 })).toBe('partial; dropped=194; undecided=50; ms=2346');
    expect(sitemapFilterHeader({ ...base, filter: 'skipped' })).toBe('skipped; ms=2346');
    // Con las fases medidas, la cabecera dice dónde se fue el tiempo; el Worker sigue mirando sólo la primera palabra.
    const reads = { idsMs: 1_200.4, keysMs: 3_800.6, keyCount: 640, relatedRows: 2_950, largestGroup: 187 };
    expect(sitemapFilterHeader({ ...base, filter: 'applied', reads }))
      .toBe('applied; dropped=194; undecided=0; ms=2346; idsMs=1200; keysMs=3801; keyCount=640; relatedRows=2950; largestGroup=187');
    // Un agrupado de más de 200 filas muestra su clave, codificada para que la cabecera quede en ASCII.
    expect(sitemapFilterHeader({ ...base, filter: 'applied', reads: { ...reads, largestGroup: 640, largestGroupKey: 'memoria-ram::name:fury; ddr4 ñ' } }))
      .toMatch(/; largestGroup=640; largestGroupKey=memoria-ram%3A%3Aname%3Afury%3B%20ddr4%20%C3%B1$/);
  });
});
