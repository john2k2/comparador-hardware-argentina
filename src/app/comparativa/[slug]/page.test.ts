import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as cheerio from 'cheerio';
import type { Product } from '@/lib/types';

const mocks = vi.hoisted(() => ({ products: vi.fn(), canonicalIds: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/persistence/product-read', () => ({ readProductsFromDatabase: mocks.products }));
vi.mock('@/lib/seo/canonical-product-links', () => ({ resolveCanonicalProductIds: mocks.canonicalIds }));

import ComparisonPage from './page';

afterEach(() => vi.resetAllMocks());

function gpu(id: string, name: string): Product {
  const observedAt = new Date();
  return { id, name, category: 'tarjetas-graficas', brand: 'Marca', model: name, specs: {}, lowestPrice: 500_000,
    highestPrice: 500_000, averagePrice: 500_000, createdAt: observedAt, updatedAt: observedAt,
    prices: [{ storeId: 'tienda-a', storeName: 'Tienda A', price: 500_000, stock: 'in-stock', installment: null,
      url: `https://tienda-a.example/producto/${id}`, lastUpdated: observedAt }] };
}

describe('enlaces de la comparativa para Google', () => {
  it('«VER DETALLES» va a la ficha agrupada canónica cuando la ficha encontrada redirige', async () => {
    // Medido el 03/12/2026: /comparativa/rtx-4060-vs-rx-7600 enlazaba /product/netgaming-api-264135.
    const rtx = gpu('rockethard-api-1', 'Placa de Video Gigabyte GeForce RTX 4060 Eagle OC 8GB');
    const rx = gpu('agrupado-tarjetas-graficas-sapphire-rx-7600-pulse-8gb-1n1cmr2', 'Placa de Video Sapphire Pulse RX 7600 8GB');
    mocks.products.mockImplementation(async ({ query }: { query: string }) => (query.includes('4060') ? [rtx] : [rx]));
    mocks.canonicalIds.mockResolvedValue({ 'rockethard-api-1': 'agrupado-tarjetas-graficas-gigabyte-rtx-4060-eagle-oc-8gb' });
    const $ = cheerio.load(renderToStaticMarkup(await ComparisonPage({ params: Promise.resolve({ slug: 'rtx-4060-vs-rx-7600' }) })));
    expect(mocks.canonicalIds).toHaveBeenCalledWith(['rockethard-api-1', rx.id]);
    const details = $('a').filter((_, node) => $(node).text().includes('VER DETALLES')).map((_, node) => $(node).attr('href')).get();
    expect(details).toEqual(['/product/agrupado-tarjetas-graficas-gigabyte-rtx-4060-eagle-oc-8gb', `/product/${rx.id}`]);
    expect($('a[href="/product/rockethard-api-1"]')).toHaveLength(0);
  });
});
