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

describe('comparativa en celular', () => {
  it('resume tienda y fecha en una línea, deja el reporte en la tabla y pliega «Cómo decidir» y las preguntas', async () => {
    const rtx = gpu('rtx', 'Placa de Video Gigabyte GeForce RTX 4060 Eagle OC 8GB');
    const rx = gpu('rx', 'Placa de Video Sapphire Pulse RX 7600 8GB');
    mocks.products.mockImplementation(async ({ query }: { query: string }) => (query.includes('4060') ? [rtx] : [rx]));
    mocks.canonicalIds.mockResolvedValue({});
    const $ = cheerio.load(renderToStaticMarkup(await ComparisonPage({ params: Promise.resolve({ slug: 'rtx-4060-vs-rx-7600' }) })));
    const summary = $('section').filter((_, node) => $(node).find('h2').first().text().includes('RESUMEN'));
    // Lado a lado en celular, apilados de 640 a 767 px, lado a lado desde 768.
    expect(summary.children('div').first().attr('class')).toContain('grid-cols-2 gap-2.5 sm:grid-cols-1');
    const mobileLine = summary.find('p.sm\\:hidden');
    expect(mobileLine).toHaveLength(2);
    expect(mobileLine.first().text()).toMatch(/^Menor en Tienda A, obs\. \d{1,2}\/\d{1,2} \d{2}:\d{2}\. 1 tienda con stock en 24 h\.$/);
    // La tarjeta es flex sólo en celular: desde 640 px un flex en columna estiraría «VER DETALLES».
    const card = summary.children('div').first().children('div').first().attr('class') ?? '';
    expect(card).toContain('max-sm:flex');
    expect(card.split(' ')).not.toContain('flex');
    // Con precios, el reporte del resumen se oculta en celular; el de cada precio de la tabla queda.
    expect(summary.find('a:contains("Reportar precio o enlace")').attr('class')).toContain('max-sm:hidden');
    const table = $('section').filter((_, node) => $(node).find('h2').first().text().includes('PRECIOS POR TIENDA'));
    expect(table.find('a:contains("Reportar precio o enlace")').first().attr('class') ?? '').not.toContain('max-sm:hidden');
    expect(table.find('th:contains("Diferencia observada")').attr('class')).toContain('max-sm:hidden');
    // Especificaciones: la línea con barras desde 640 px y un dato por renglón en celular.
    expect($('ul.sm\\:hidden li').map((_, node) => $(node).text()).get()).toContain('128-bit');
    // Desplegables nativos con el texto en el HTML; las preguntas, iguales a las del FAQPage.
    expect($('section[aria-labelledby="editorial-methodology"] details').length).toBeGreaterThan(2);
    const faq = JSON.parse($('script[type="application/ld+json"]').html()!)['@graph'].find((node: { '@type': string }) => node['@type'] === 'FAQPage');
    const faqSection = $('section').filter((_, node) => $(node).find('h2').first().text().includes('PREGUNTAS FRECUENTES'));
    const visible = faqSection.find('details').map((_, node) => ({
      name: $(node).find('summary h3').text().trim(), text: $(node).children('p').text().trim() })).get();
    expect(visible).toEqual(faq.mainEntity.map((entry: { name: string; acceptedAnswer: { text: string } }) => ({
      name: entry.name, text: entry.acceptedAnswer.text })));
  });

  it('sin precios deja el reporte del resumen a la vista en celular', async () => {
    mocks.products.mockResolvedValue([]);
    mocks.canonicalIds.mockResolvedValue({});
    const $ = cheerio.load(renderToStaticMarkup(await ComparisonPage({ params: Promise.resolve({ slug: 'rtx-4060-vs-rx-7600' }) })));
    const reports = $('a:contains("Reportar precio o enlace")');
    expect(reports).toHaveLength(2);
    reports.each((_, node) => { expect($(node).attr('class')).not.toContain('max-sm:hidden'); });
  });
});
