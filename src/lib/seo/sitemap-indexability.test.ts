import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DbProductRow } from '@/lib/persistence/product-read-types';
import { mapDbProduct } from '@/lib/persistence/product-read-mapper';
import { getAvailableComparableStorePrices } from '@/lib/price-utils';

const { readClient, sqlEnabled } = vi.hoisted(() => ({ readClient: vi.fn(), sqlEnabled: vi.fn(() => false) }));
vi.mock('@/lib/server/supabase-server', () => ({ getServerSupabaseReadClient: readClient }));
vi.mock('@/lib/catalog/catalog-backend', () => ({ isD1CatalogEnabled: sqlEnabled }));

import { chunkForInFilter, decideSitemapProduct, keepIndexableSitemapRows, readSitemapProductDecisions } from './sitemap-indexability';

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

afterEach(() => { vi.clearAllMocks(); sqlEnabled.mockReturnValue(false); });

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

type Filter = { column: string; values: string[]; limit?: number };
function fakeSupabase(rows: DbProductRow[], { fail = false, maxRows = 1000 } = {}) {
  const calls: Filter[] = [];
  const client = { from: (table: string) => {
    expect(table).toBe('products');
    const state: Filter = { column: '', values: [] };
    const run = async () => {
      calls.push({ ...state });
      if (fail) return { data: null, error: { message: 'gateway timeout' } };
      const column = state.column as 'id' | 'canonical_product_key';
      const data = rows.filter((item) => state.values.includes(item[column] as string)).slice(0, Math.min(state.limit ?? maxRows, maxRows));
      return { data, error: null };
    };
    const builder = {
      select: () => builder,
      in: (column: string, values: string[]) => { state.column = column; state.values = values; return builder; },
      order: () => builder,
      limit: (value: number) => { state.limit = value; return builder; },
      abortSignal: () => run(),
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
  });

  it('parte un lote de claves con respuesta llena y deja sin decidir la clave que no entra', async () => {
    const keys = ['perifericos::k1', 'perifericos::k2'];
    const bases = keys.map((key, index) => row(`agrupado-k${index}`, ['tienda-a', 'tienda-b'], { canonical_product_key: key, name: `${NAME} ${index}` }));
    const filler = Array.from({ length: 1000 }, (_, index) => row(`cg-f${index}`, [], { canonical_product_key: keys[1], name: `${NAME} 1` }));
    const { client, calls } = fakeSupabase([...bases, ...filler]);
    // PostgREST corta en 1.000 filas: el lote de 2 claves llega lleno, se parte, k1 entra y k2 (1.001 filas) no.
    const decisions = await readSitemapProductDecisions(client as never, ['agrupado-k0', 'agrupado-k1'], AbortSignal.timeout(1000));
    expect(decisions.get('agrupado-k0')).toBe('index');
    expect(decisions.get('agrupado-k1')).toBe('unknown');
    expect(calls.filter((call) => call.column === 'canonical_product_key').map((call) => call.values)).toEqual([keys, [keys[0]], [keys[1]]]);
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
    expect(result).toEqual({ rows: [input[0]], filter: 'applied', dropped: 2 });
  });

  it('si la lectura falla, la página sale sin filtrar en lugar de un 503', async () => {
    readClient.mockReturnValue(fakeSupabase([], { fail: true }).client);
    const input = [{ id: 'agrupado-a' }];
    expect(await keepIndexableSitemapRows(input)).toEqual({ rows: input, filter: 'skipped', dropped: 0 });
    readClient.mockReturnValue(null);
    expect((await keepIndexableSitemapRows(input)).filter).toBe('skipped');
  });

  it('el lector SQL (no productivo) no usa este filtro ni consulta Supabase', async () => {
    sqlEnabled.mockReturnValue(true);
    const input = [{ id: 'agrupado-a' }];
    expect(await keepIndexableSitemapRows(input)).toEqual({ rows: input, filter: 'skipped', dropped: 0 });
    expect(readClient).not.toHaveBeenCalled();
  });
});
