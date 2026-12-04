import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const { readPage, keepIndexable } = vi.hoisted(() => ({ readPage: vi.fn(), keepIndexable: vi.fn() }));
vi.mock('@/lib/seo/sitemap', () => ({ readProductSitemapPage: readPage }));
// La cabecera y el plazo son los reales; sólo se reemplaza la lectura.
vi.mock('@/lib/server/supabase-server', () => ({ getServerSupabaseReadClient: () => null }));
vi.mock('@/lib/seo/sitemap-indexability', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/seo/sitemap-indexability')>(), keepIndexableSitemapRows: keepIndexable,
}));
import { GET } from './route';
const get = (page = '0.xml') => GET(new NextRequest(`https://example.test/product-sitemap/${page}`), { params: Promise.resolve({ page }) });

describe('páginas del sitemap de productos', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    keepIndexable.mockImplementation(async (rows) => ({ rows, filter: 'skipped', dropped: 0, undecided: rows.length, elapsedMs: 0 }));
  });
  afterEach(() => { vi.restoreAllMocks(); });
  it('devuelve 503 recuperable cuando no se puede leer, en lugar de declarar que la página no existe', async () => {
    readPage.mockResolvedValue({ status: 'unavailable' });
    const response = await get();
    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('retry-after')).toBe('300');
  });
  it('reserva 404 para una página vacía confirmada', async () => {
    readPage.mockResolvedValue({ status: 'available', rows: [] });
    expect((await get()).status).toBe(404);
  });
  it.each(['-1.xml', '1.5.xml', '.xml', 'foo.xml', '1e2.xml', '9007199254740992.xml'])('rechaza %s sin consultar el catálogo', async (page) => {
    expect((await get(page)).status).toBe(404);
    expect(readPage).not.toHaveBeenCalled();
  });
  it('publica URLs y fechas sólo de la página solicitada', async () => {
    readPage.mockResolvedValue({ status: 'available', rows: [{ id: 'agrupado-cpu-1', updated_at: '2026-10-09T00:00:00Z', canonical_product_key: null }] });
    const response = await get('2.xml');
    expect(response.status).toBe(200);
    expect(readPage).toHaveBeenCalledWith(2);
    const body = await response.text();
    expect(body).toContain('/product/agrupado-cpu-1');
    expect(body).toContain('<lastmod>2026-10-09T00:00:00.000Z</lastmod>');
  });
  it('publica sólo las fichas que la ficha declara indexables e informa cuántas sacó', async () => {
    const rows = ['agrupado-index', 'agrupado-noindex', 'agrupado-redirige'].map((id) => ({ id, updated_at: null, canonical_product_key: null }));
    readPage.mockResolvedValue({ status: 'available', rows });
    keepIndexable.mockResolvedValue({ rows: [rows[0]], filter: 'applied', dropped: 2, undecided: 0, elapsedMs: 1_234 });
    const response = await get('0.xml');
    expect(keepIndexable).toHaveBeenCalledWith(rows, { timeoutMs: expect.any(Number) });
    expect(response.headers.get('x-comparador-sitemap-filter')).toBe('applied; dropped=2; undecided=0; ms=1234');
    expect(response.headers.get('cache-control')).toBe('public, s-maxage=300, stale-while-revalidate=600');
    const body = await response.text();
    expect(body).toContain('/product/agrupado-index');
    expect(body).not.toContain('agrupado-noindex');
    expect(body).not.toContain('agrupado-redirige');
  });
  it('si el filtro no pudo leer, publica la página como antes y lo dice en el header', async () => {
    readPage.mockResolvedValue({ status: 'available', rows: [{ id: 'agrupado-cpu-1', updated_at: null, canonical_product_key: null }] });
    const response = await get('0.xml');
    expect(response.status).toBe(200);
    expect(response.headers.get('x-comparador-sitemap-filter')).toBe('skipped; ms=0');
    // Corta: una página sin filtrar no tiene que quedar guardada como si fuera buena.
    expect(response.headers.get('cache-control')).toBe('public, max-age=60');
    expect(await response.text()).toContain('/product/agrupado-cpu-1');
  });
  it('una página filtrada a medias también sale con caché corta', async () => {
    const rows = ['agrupado-a', 'agrupado-b'].map((id) => ({ id, updated_at: null, canonical_product_key: null }));
    readPage.mockResolvedValue({ status: 'available', rows });
    keepIndexable.mockResolvedValue({ rows: [rows[0]], filter: 'partial', dropped: 1, undecided: 1, elapsedMs: 9_000 });
    const response = await get('1.xml');
    expect(response.headers.get('x-comparador-sitemap-filter')).toBe('partial; dropped=1; undecided=1; ms=9000');
    expect(response.headers.get('cache-control')).toBe('public, max-age=60');
  });
  it('el filtro recibe lo que le queda al presupuesto de la ruta después de la RPC', async () => {
    const clock = vi.spyOn(Date, 'now');
    clock.mockReturnValueOnce(1_000).mockReturnValueOnce(3_500);
    readPage.mockResolvedValue({ status: 'available', rows: [{ id: 'agrupado-cpu-1', updated_at: null, canonical_product_key: null }] });
    await get('1.xml');
    // 12 s de presupuesto menos 2,5 s de RPC.
    expect(keepIndexable).toHaveBeenCalledWith(expect.any(Array), { timeoutMs: 9_500 });
  });
});
