import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Product } from '@/lib/types';
import type { RefreshTarget } from '@/lib/catalog/on-demand/contracts';
import { createGuideRefreshSession, nextGuideRefreshTargets } from '@/lib/catalog/on-demand/guide-refresh-session';
import { normalizeIdentityText } from '@/lib/product-identity';
import { proveOfferAttributes } from '@/lib/quality/offer-attribute-proof';
import * as cheerio from 'cheerio';
import { getBudgetGuideBySlug } from '@/lib/seo/budget-guides-data';

const mocks = vi.hoisted(() => ({
  snapshot: vi.fn(),
  refreshPanel: vi.fn<(props: { groups: RefreshTarget[][] }) => null>(() => null),
  rpc: vi.fn(),
  canonicalIds: vi.fn(async (): Promise<Record<string, string>> => ({})),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/seo/guide-catalog', () => ({ loadGuideCatalogSnapshot: mocks.snapshot }));
vi.mock('@/components/seo/GuideRefreshPanel', () => ({ GuideRefreshPanel: mocks.refreshPanel }));
vi.mock('@/lib/server/supabase-server', () => ({ getServerSupabaseServiceClient: () => ({ rpc: mocks.rpc }) }));
vi.mock('@/lib/catalog/on-demand/dispatch', () => ({ dispatchRequestedRefresh: async () => 'deferred' }));
vi.mock('@/lib/seo/canonical-product-links', () => ({ resolveCanonicalProductIds: mocks.canonicalIds }));

import BudgetGuidePage from './page';
import { POST } from '@/lib/catalog/on-demand/route-handler';

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); mocks.canonicalIds.mockResolvedValue({}); });

describe('botón de comprobación de la guía', () => {
  it('usa la URL observada en el POST aunque el enlace de compra tenga el slug descriptivo', async () => {
    vi.stubEnv('ENABLE_ON_DEMAND_REFRESH', '1');
    vi.stubEnv('CATALOG_REFRESH_CRON_SECRET', 'fixture-only');
    const name = 'Procesador AMD Ryzen 5 7600 5.1GHz Turbo AM5 + Wraith Stealth Cooler';
    const url = 'https://compragamer.com/producto/14309';
    const purchaseUrl = 'https://compragamer.com/producto/Procesador_AMD_Ryzen_5_7600_5_1GHz_Turbo_AM5_Wraith_Stealth_Cooler_14309';
    const sourceIdentity = { title: name, listingRef: 'compragamer:id:14309', storeSku: '100-100001015BOX' };
    const observedAt = new Date();
    const product: Product = {
      id: 'fixture-14309', name, category: 'procesadores', brand: 'AMD', model: name, specs: {},
      lowestPrice: 362_500, highestPrice: 362_500, averagePrice: 362_500, createdAt: observedAt, updatedAt: observedAt,
      prices: [{ storeId: 'compragamer', storeName: 'CompraGamer', price: 362_500, url, stock: 'in-stock',
        installment: null, lastUpdated: observedAt, sourceIdentity,
        identityReview: { version: 1, status: 'consistent', reason: 'exact-attributes', reviewedAt: observedAt.toISOString(),
          model: null, confidence: null, sourceIdentity, subject: { name: normalizeIdentityText(name), category: 'procesadores', url },
          proof: proveOfferAttributes(name, 'procesadores', name)! } }],
    };
    const before = structuredClone(product);
    mocks.snapshot.mockResolvedValue({ products: [product], unavailableSlots: [] });
    const markup = renderToStaticMarkup(await BudgetGuidePage({ params: Promise.resolve({ slug: 'pc-gamer-3-millones' }) }));
    expect(markup).toContain(`href="${purchaseUrl}"`);
    const $ = cheerio.load(markup);
    const pending = $('section[aria-labelledby="guide-missing-title"] li');
    expect(pending).toHaveLength(6);
    expect(pending.find('h3').map((_, node) => $(node).text()).get()).not.toContain('PROCESADOR');
    const groups = mocks.refreshPanel.mock.calls[0][0].groups;
    const targets = nextGuideRefreshTargets(createGuideRefreshSession(groups));
    // Reproduce el contrato literal de request_offer_refresh, sin crear jobs ni despachar trabajo.
    mocks.rpc.mockImplementation(async (_name: string, args: { p_targets: RefreshTarget[] }) => {
      const exists = args.p_targets.every(target => target.productId === product.id
        && product.prices.some(offer => offer.storeId === target.storeId && offer.url === target.url));
      return exists ? { error: null, data: { id: '123e4567-e89b-12d3-a456-426614174000', status: 'queued',
        targets: args.p_targets, results: [], created_at: observedAt.toISOString(), started_at: null, finished_at: null,
        expires_at: new Date(observedAt.getTime() + 60_000).toISOString() } } : { data: null, error: { message: 'REFRESH_OFFER_NOT_FOUND' } };
    });
    const response = await POST(new NextRequest('http://localhost/api/catalog/refresh', { method: 'POST',
      headers: { origin: 'http://localhost', 'content-type': 'application/json' }, body: JSON.stringify({ targets }) }));
    expect(response.status).toBe(202);
    expect(targets).toEqual([{ productId: product.id, storeId: 'compragamer', url }]);
    expect(groups[0]).toHaveLength(1);
    expect(product).toEqual(before);
  });
});

describe('continuar una guía incompleta', () => {
  it('muestra las piezas pendientes con búsquedas de modelo y categoría sin publicar precios estimados', async () => {
    mocks.snapshot.mockResolvedValue({ products: [], unavailableSlots: [] });
    const guide = getBudgetGuideBySlug('pc-gamer-3-millones')!;
    const markup = renderToStaticMarkup(await BudgetGuidePage({ params: Promise.resolve({ slug: guide.slug }) }));
    const $ = cheerio.load(markup);
    const section = $('section[aria-labelledby="guide-missing-title"]');
    expect(section.find('li')).toHaveLength(7);
    expect(section.text()).toContain('Esto no confirma agotamiento');
    expect(section.text()).not.toMatch(/\$|agotado|precio estimado/i);
    const ram = section.find('li').filter((_, node) => $(node).find('h3').text() === 'MEMORIA RAM');
    const search = new URL(ram.find('a').first().attr('href')!, 'https://example.test');
    expect(search.pathname).toBe('/search');
    expect(search.searchParams.get('q')).toBe(guide.components.ram.exactPartNumber ?? guide.components.ram.searchTerms[0]);
    expect(search.searchParams.get('category')).toBe('memoria-ram');
    expect(ram.find('a').last().attr('href')).toBe('/comparar/memoria-ram');
    expect(ram.text()).toContain(guide.components.ram.name);
  });

  it('distingue un error de lectura de una pieza sin oferta reciente', async () => {
    mocks.snapshot.mockResolvedValue({ products: [], unavailableSlots: ['ssd'] });
    const markup = renderToStaticMarkup(await BudgetGuidePage({ params: Promise.resolve({ slug: 'pc-gamer-1-millon' }) }));
    const $ = cheerio.load(markup);
    const storage = $('section[aria-labelledby="guide-missing-title"] li').filter((_, node) => $(node).find('h3').text() === 'ALMACENAMIENTO');
    expect(storage.text()).toContain('No pudimos consultar esta pieza');
    expect(storage.text()).not.toContain('Sin oferta observada');
    const search = new URL(storage.find('a').first().attr('href')!, 'https://example.test');
    expect(search.searchParams.get('q')).toBe('adata 512gb su650ss');
    expect(search.searchParams.get('category')).toBe('almacenamiento');
  });
});

describe('ruta de navegación de la guía', () => {
  it('publica en BreadcrumbList los mismos pasos que muestra el breadcrumb visible', async () => {
    mocks.snapshot.mockResolvedValue({ products: [], unavailableSlots: [] });
    const markup = renderToStaticMarkup(await BudgetGuidePage({ params: Promise.resolve({ slug: 'pc-gamer-2-millones' }) }));
    const $ = cheerio.load(markup);
    const visible = $('nav[aria-label="Ruta de navegación"]').children('a, span:not(.mx-2)').map((_, node) => $(node).text()).get();
    const graph = $('script[type="application/ld+json"]').map((_, node) => JSON.parse($(node).text())['@graph'] ?? []).get().flat();
    const breadcrumb = graph.find((node: { '@type': string }) => node['@type'] === 'BreadcrumbList');
    expect(visible).toEqual(['Inicio', 'Guías', 'PC Gamer de $2M']);
    expect(breadcrumb.itemListElement.map((item: { name: string }) => item.name)).toEqual(visible);
    expect(breadcrumb.itemListElement.at(-1).item).toMatch(/\/guia\/pc-gamer-2-millones$/);
  });
});

describe('enlaces de la guía para Google', () => {
  it('«Comparar tiendas» va a la ficha agrupada canónica y «Buscar este modelo» no se sigue', async () => {
    const name = 'Procesador AMD Ryzen 5 7600 5.1GHz Turbo AM5 + Wraith Stealth Cooler';
    const url = 'https://compragamer.com/producto/14309';
    const sourceIdentity = { title: name, listingRef: 'compragamer:id:14309', storeSku: '100-100001015BOX' };
    const observedAt = new Date();
    const product: Product = {
      id: 'cg-14309', name, category: 'procesadores', brand: 'AMD', model: name, specs: {},
      lowestPrice: 362_500, highestPrice: 362_500, averagePrice: 362_500, createdAt: observedAt, updatedAt: observedAt,
      prices: [{ storeId: 'compragamer', storeName: 'CompraGamer', price: 362_500, url, stock: 'in-stock',
        installment: null, lastUpdated: observedAt, sourceIdentity,
        identityReview: { version: 1, status: 'consistent', reason: 'exact-attributes', reviewedAt: observedAt.toISOString(),
          model: null, confidence: null, sourceIdentity, subject: { name: normalizeIdentityText(name), category: 'procesadores', url },
          proof: proveOfferAttributes(name, 'procesadores', name)! } }],
    };
    mocks.snapshot.mockResolvedValue({ products: [product], unavailableSlots: [] });
    // cg-14309 es una ficha no agrupada (noindex) que redirige con 308 a su agrupado.
    mocks.canonicalIds.mockResolvedValue({ 'cg-14309': 'agrupado-procesadores-amd-ryzen-5-7600-am5' });
    const $ = cheerio.load(renderToStaticMarkup(await BudgetGuidePage({ params: Promise.resolve({ slug: 'pc-gamer-3-millones' }) })));
    expect(mocks.canonicalIds).toHaveBeenCalledWith(expect.arrayContaining(['cg-14309']));
    const compare = $('a').filter((_, node) => $(node).text().includes('Comparar tiendas'));
    expect(compare.map((_, node) => $(node).attr('href')).get()).toEqual(['/product/agrupado-procesadores-amd-ryzen-5-7600-am5']);
    expect($('a[href^="/product/cg-14309"]')).toHaveLength(0);
    const searches = $('a[href^="/search?"]');
    expect(searches.length).toBeGreaterThan(0);
    searches.each((_, node) => { expect($(node).attr('rel')).toBe('nofollow'); });
    // La alternativa indexable (la categoría) sigue enlazada sin nofollow.
    expect($('a[href^="/comparar/"]').first().attr('rel')).toBeUndefined();
  });
});
