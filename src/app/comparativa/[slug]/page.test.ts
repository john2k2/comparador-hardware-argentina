import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as cheerio from 'cheerio';
import type { Product } from '@/lib/types';

const mocks = vi.hoisted(() => ({ products: vi.fn(), canonicalId: vi.fn(), detail: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/persistence/product-read', () => ({
  readProductsFromDatabase: mocks.products,
  readCanonicalProductIdForProductId: mocks.canonicalId,
  readProductDetailByIdFromDatabase: mocks.detail,
}));

import { readComparisonProduct } from '@/lib/seo/comparison-product';
import { findProductInComparison, getComparisonBySlug } from '@/lib/seo/comparisons-data';
import ComparisonPage from './page';

afterEach(() => vi.resetAllMocks());

function gpu(id: string, name: string): Product {
  const observedAt = new Date();
  return { id, name, category: 'tarjetas-graficas', brand: 'Marca', model: name, specs: {}, lowestPrice: 500_000,
    highestPrice: 500_000, averagePrice: 500_000, createdAt: observedAt, updatedAt: observedAt,
    prices: [{ storeId: 'tienda-a', storeName: 'Tienda A', price: 500_000, stock: 'in-stock', installment: null,
      url: `https://tienda-a.example/producto/${id}`, lastUpdated: observedAt }] };
}

describe('identidad de la placa editorial', () => {
  const comparison = getComparisonBySlug('rtx-5070-vs-rtx-4070')!;
  const base = gpu('msi', 'MSI Ventus 2X RTX 4070 12GB OC');

  it.each([
    'MSI RTX 4070 Ti Super Ventus 3X 16GB - Outlet',
    'RTX 4070 Ti 12GB', 'RTX 4070 Super 12GB', 'RTX 4070 S 12GB', 'RTX 4070S',
    'RTX 4070 16GB', 'RTX 4070 12GB Outlet', 'Notebook RTX 4070 12GB',
  ])('descarta %s tanto agrupada como individual', (name) => {
    const invalid = [gpu('agrupado-msi', name), gpu('tienda', name)];
    expect(findProductInComparison(comparison, invalid).product2).toBeUndefined();
    expect(findProductInComparison(comparison, [...invalid, base]).product2).toBe(base);
  });

  it('exige XT aunque la búsqueda también admita RX 9070', () => {
    const amd = getComparisonBySlug('rtx-5090-vs-rx-9070-xt')!;
    const xt = gpu('xt', 'Gigabyte RX9070XT 16GB');
    expect(findProductInComparison(amd, [gpu('agrupado-rx', 'Radeon RX 9070 16GB'), xt]).product2).toBe(xt);
  });

  it('no cotiza ni enlaza un destino canónico que cambió de variante', async () => {
    mocks.products.mockResolvedValue([base]);
    mocks.canonicalId.mockResolvedValue('agrupado-otra');
    mocks.detail.mockResolvedValue(gpu('agrupado-otra', 'MSI RTX 4070 Ti Super 16GB'));
    const $ = cheerio.load(renderToStaticMarkup(await ComparisonPage({ params: Promise.resolve({ slug: comparison.slug }) })));
    expect($('a[href="/product/agrupado-otra"]')).toHaveLength(0);
    expect($('body').text()).not.toContain('500.000');
  });
});

describe('enlaces de la comparativa para Google', () => {
  it('«VER DETALLES» va a la ficha agrupada canónica cuando la ficha encontrada redirige', async () => {
    // Medido el 03/12/2026: /comparativa/rtx-4060-vs-rx-7600 enlazaba /product/netgaming-api-264135.
    const rtx = gpu('rockethard-api-1', 'Placa de Video Gigabyte GeForce RTX 4060 Eagle OC 8GB');
    const rx = gpu('agrupado-tarjetas-graficas-sapphire-rx-7600-pulse-8gb-1n1cmr2', 'Placa de Video Sapphire Pulse RX 7600 8GB');
    mocks.products.mockImplementation(async ({ query }: { query: string }) => (query.includes('4060') ? [rtx] : [rx]));
    const canonical = 'agrupado-tarjetas-graficas-gigabyte-rtx-4060-eagle-oc-8gb';
    mocks.canonicalId.mockImplementation(async (id) => id === rtx.id ? canonical : null);
    mocks.detail.mockImplementation(async (id) => id === canonical ? { ...rtx, id } : rx);
    const $ = cheerio.load(renderToStaticMarkup(await ComparisonPage({ params: Promise.resolve({ slug: 'rtx-4060-vs-rx-7600' }) })));
    expect(mocks.detail).toHaveBeenCalledWith(canonical);
    expect(mocks.detail).toHaveBeenCalledWith(rx.id);
    const details = $('a').filter((_, node) => $(node).text().includes('VER DETALLES')).map((_, node) => $(node).attr('href')).get();
    expect(details).toEqual(['/product/agrupado-tarjetas-graficas-gigabyte-rtx-4060-eagle-oc-8gb', `/product/${rx.id}`]);
    expect($('a[href="/product/rockethard-api-1"]')).toHaveLength(0);
  });
});

describe('precio de la ficha enlazada', () => {
  it('usa el mínimo, la tienda y el enlace de la RX agrupada aunque la búsqueda sea parcial', async () => {
    const rx = gpu('black-api-231188', 'Sapphire Pulse RX 7600 OC 8GB');
    rx.prices[0].price = 932_270;
    const id = 'agrupado-tarjetas-graficas-sapphire-rx-7600-pulse-8gb-1n1cmr2';
    const url = 'https://megasoftargentina.com.ar/sapphire-pulse-rx-7600-oc-8gb-178040.html';
    mocks.products.mockImplementation(async ({ query }) => query.includes('7600') ? [rx] : []);
    mocks.canonicalId.mockResolvedValue(id);
    mocks.detail.mockResolvedValue({ ...rx, id, prices: [
      ...rx.prices, { ...rx.prices[0], storeId: 'megasoft', storeName: 'Megasoft', url, price: 722_408, stock: 'low-stock' },
    ] });
    const $ = cheerio.load(renderToStaticMarkup(await ComparisonPage({ params: Promise.resolve({ slug: 'rtx-4060-vs-rx-7600' }) })));
    const summary = $('section:has(h2:contains("RESUMEN"))');
    expect(summary.text()).toContain('722.408');
    expect(summary.text()).not.toContain('932.270');
    expect(summary.text()).toContain('Menor en Megasoft');
    expect(summary.text()).toContain('2 tiendas con stock');
    expect(summary.find(`a[href="/product/${id}"]`)).toHaveLength(1);
    expect(summary.find(`a[href^="${url}"]`)).toHaveLength(1);
    expect($('table tr:contains("Megasoft")').text()).toContain('722.408');
  });

  it('al vencer el plazo no muestra la búsqueda parcial ni inicia una lectura tardía', async () => {
    const rx = gpu('rx', 'Sapphire Pulse RX 7600 OC 8GB');
    const canonical = Promise.withResolvers<string>();
    mocks.canonicalId.mockReturnValue(canonical.promise);
    const result = await readComparisonProduct(rx, 1);
    expect(result).toMatchObject({ id: rx.id, prices: [], lowestPrice: 0 });
    canonical.resolve('agrupado-rx');
    await canonical.promise;
    expect(mocks.detail).not.toHaveBeenCalled();
  });

  it('si falla una ficha, mantiene su enlace y sólo cotiza la otra', async () => {
    const rtx = gpu('rtx', 'Gigabyte GeForce RTX 4060 Eagle OC 8GB');
    const rx = gpu('rx', 'Sapphire Pulse RX 7600 OC 8GB');
    rx.prices[0].price = 932_270;
    mocks.products.mockImplementation(async ({ query }) => query.includes('4060') ? [rtx] : [rx]);
    mocks.canonicalId.mockImplementation(async (id) => id === rx.id ? 'agrupado-rx' : null);
    mocks.detail.mockImplementation(async (id) => {
      if (id === 'agrupado-rx') throw new Error('Sin detalle');
      return rtx;
    });
    const $ = cheerio.load(renderToStaticMarkup(await ComparisonPage({ params: Promise.resolve({ slug: 'rtx-4060-vs-rx-7600' }) })));
    expect($('a[href="/product/agrupado-rx"]')).toHaveLength(1);
    expect($('body').text()).not.toContain('932.270');
    expect($('body').text()).toContain('500.000');
    expect($('body').text()).toContain('Sin precio reciente');
  });
});

describe('comparativa en celular', () => {
  it('resume tienda y fecha en una línea, deja el reporte en la tabla y pliega «Cómo decidir» y las preguntas', async () => {
    const rtx = gpu('rtx', 'Placa de Video Gigabyte GeForce RTX 4060 Eagle OC 8GB');
    const rx = gpu('rx', 'Placa de Video Sapphire Pulse RX 7600 8GB');
    mocks.products.mockImplementation(async ({ query }: { query: string }) => (query.includes('4060') ? [rtx] : [rx]));
    mocks.detail.mockImplementation(async (id) => id === rtx.id ? rtx : rx);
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
    const $ = cheerio.load(renderToStaticMarkup(await ComparisonPage({ params: Promise.resolve({ slug: 'rtx-4060-vs-rx-7600' }) })));
    const reports = $('a:contains("Reportar precio o enlace")');
    expect(reports).toHaveLength(2);
    reports.each((_, node) => { expect($(node).attr('class')).not.toContain('max-sm:hidden'); });
  });
});
