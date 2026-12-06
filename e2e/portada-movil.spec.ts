import { expect, test, browserNow } from './fixtures/deterministic.fixture';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import type { Page } from '@playwright/test';
import type { Product } from '../src/lib/types';

// Portada en celular (03/12/2026): ofertas, guías y comparativas en filas de una lista, enlace
// de cada sección junto al título y portadas de Eneba en una fila. Desde 640 px no cambia.
const offer = (id: string, name: string, price: number): Product => ({
  id, name, brand: 'AMD', model: name, category: 'procesadores', specs: {},
  prices: [{ storeId: 'fixture', storeName: 'Tienda de prueba', url: `https://store.example/${id}`,
    price, stock: 'in-stock', installment: null, lastUpdated: new Date(browserNow.getTime() - 30 * 60_000) }],
  lowestPrice: price, highestPrice: price, averagePrice: price, createdAt: browserNow, updatedAt: browserNow,
});
// Un título largo de placa de video: la variante («Ti 16GB … OC») tiene que verse entera.
const LONG_TITLE = 'Placa de Video ASUS Dual GeForce RTX 5060 Ti 16GB GDDR7 OC Edition';
const drop = (id: string, name: string, price: number): Product => {
  const product = offer(id, name, price);
  product.prices = product.prices.map((entry) => ({ ...entry, originalPrice: price + 50_000 }));
  return product;
};
const snapshot = {
  collectedAt: browserNow.toISOString(),
  priceDropProducts: [drop('d1', 'AMD Ryzen 5 8600G', 300000), drop('d2', 'AMD Ryzen 7 9700X', 500000)],
  priceDropFallbackUsed: false,
  latestOfferProducts: [offer('p1', 'AMD Ryzen 5 5600', 123456), offer('p2', 'AMD Ryzen 7 5700X', 234567),
    { ...offer('p3', LONG_TITLE, 845678), category: 'tarjetas-graficas', brand: 'ASUS' }, offer('p4', 'AMD Ryzen 7 7800X3D', 456789)],
};

// Como home-observed: el HTML generado de la portada, con su CSP y una respuesta API controlada.
test.beforeEach(async ({ page, baseURL }) => {
  const document = JSON.parse(readFileSync('public/__public-documents/home.json', 'utf8'));
  const build = String(document.headers['x-content-security-policy-nonce']);
  const nonce = randomBytes(16).toString('hex');
  await page.route(baseURL + '/', route => route.fulfill({ status: 200,
    headers: Object.fromEntries(Object.entries(document.headers).map(([key, value]) => [key, String(value).replaceAll(build, nonce)])),
    body: document.html.replaceAll(build, nonce) }));
  await page.clock.setFixedTime(browserNow);
  await page.route('**/api/home/observed-sections', route => route.fulfill({ json: snapshot }));
});

async function openHome(page: Page) {
  await page.goto('/');
  const latest = page.getByRole('region', { name: 'Últimas ofertas' });
  await expect(latest.getByText('AMD Ryzen 5 5600', { exact: true })).toBeVisible();
  return latest;
}

test.describe('portada en celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('ofertas, guías y comparativas son filas de una lista', async ({ page }) => {
    const latest = await openHome(page);
    const offers = await latest.locator('article').evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height));
    expect(offers).toHaveLength(4);
    for (const height of offers) expect(height).toBeLessThanOrEqual(200);
    await expect(latest.getByRole('link', { name: /Reportar precio o enlace/ })).toHaveCount(0);
    for (const href of ['/guia/pc-gamer-1-millon', '/comparativa/rtx-4060-vs-rx-7600']) {
      const link = page.locator(`a[href="${href}"]`).first();
      await expect(link).toBeVisible();
      expect((await link.boundingBox())!.height).toBeLessThanOrEqual(110);
    }
    await expect(page.getByText('Ver guía →').first()).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  });

  test('un título largo se ve entero y las bajas de precio también son filas', async ({ page }) => {
    const latest = await openHome(page);
    const long = latest.getByRole('heading', { name: LONG_TITLE });
    await expect(long).toBeVisible();
    expect(await long.evaluate((element) => element.scrollHeight <= element.clientHeight + 1)).toBe(true);
    const drops = page.locator('header', { has: page.getByRole('heading', { name: /BAJARON DE PRECIO/ }) }).locator('xpath=following-sibling::*[1]');
    const heights = await drops.locator('article').evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height));
    expect(heights.length).toBeGreaterThan(0);
    for (const height of heights) expect(height).toBeLessThanOrEqual(200);
    // El aviso sobre la foto se oculta en la fila; el descuento sigue en el precio tachado.
    expect(await drops.getByText(/Descuento informado/).count()).toBeGreaterThan(0);
    await expect(drops.getByText(/Descuento informado/).filter({ visible: true })).toHaveCount(0);
    await expect(drops.getByText(/^-\d+%$/).filter({ visible: true }).first()).toBeVisible();
  });

  test('el enlace de cada sección va junto al título', async ({ page }) => {
    const latest = await openHome(page);
    const title = await latest.getByRole('heading', { name: /ÚLTIMAS OFERTAS/ }).boundingBox();
    const action = latest.getByRole('link', { name: 'Ver catálogo' });
    const box = await action.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.x).toBeGreaterThan(title!.x + title!.width - 1);
    expect(box!.y).toBeLessThan(title!.y + title!.height);
  });

  test('las portadas de Eneba entran en una fila', async ({ page }) => {
    await openHome(page);
    const promotion = page.getByRole('complementary', { name: 'Juegos para PC en Eneba' });
    await promotion.scrollIntoViewIfNeeded();
    const tops = await promotion.locator('img').evaluateAll((images) => images.map((image) => Math.round(image.getBoundingClientRect().top)));
    expect(tops).toHaveLength(4);
    expect(new Set(tops).size).toBe(1);
    expect((await promotion.boundingBox())!.height).toBeLessThanOrEqual(620);
  });
});

for (const width of [640, 1440]) {
  test.describe(`portada a ${width} px`, () => {
    test.use({ viewport: { width, height: 900 } });

    // Rediseño del 06/12/2026: a 640 px las ofertas siguen como tarjetas compactas; desde 1024 px son filas de
    // tabla (foto de 56 px, texto y flecha) dentro de una lista con borde, y «Reportar» queda en la ficha.
    // Guías y comparativas van en filas de una lista en todos los anchos.
    test('ofertas como tarjeta o fila según el ancho; guías en lista', async ({ page }) => {
      const latest = await openHome(page);
      const article = latest.locator('article').first();
      const style = await article.evaluate((element) => ({ border: getComputedStyle(element).borderTopWidth, shadow: getComputedStyle(element).boxShadow,
        columns: getComputedStyle(element).gridTemplateColumns }));
      if (width === 640) {
        expect(style.border).toBe('3px');
        expect(style.shadow).toMatch(/6px 6px 0px 0px$/);
        // La tarjeta compacta: foto de 120 px y el texto, sin la columna de la flecha.
        expect(style.columns).toMatch(/^120px \d+(\.\d+)?px$/);
      } else {
        expect(style.border).toBe('0px');
        expect(style.columns).toMatch(/^56px \d+(\.\d+)?px 20px$/);
        expect((await article.boundingBox())!.height).toBeLessThan(100);
      }
      const title = await latest.getByRole('heading', { name: /ÚLTIMAS OFERTAS/ }).boundingBox();
      const action = await latest.getByRole('link', { name: 'Ver catálogo' }).boundingBox();
      expect(action!.x).toBeGreaterThan(title!.x + title!.width);
      if (width === 640) {
        const promotion = page.getByRole('complementary', { name: 'Juegos para PC en Eneba' });
        await promotion.scrollIntoViewIfNeeded();
        const lefts = await promotion.locator('img').evaluateAll((images) => images.map((image) => Math.round(image.getBoundingClientRect().left)));
        expect(new Set(lefts).size).toBe(2);
        await expect(promotion.getByText('Chivalry II', { exact: true })).toBeVisible();
      }
      if (width === 640) await expect(latest.getByRole('link', { name: /Reportar precio o enlace/ }).first()).toBeVisible();
      const guide = page.locator('a[href="/guia/pc-gamer-1-millon"] article').first();
      expect(await guide.evaluate((element) => getComputedStyle(element).borderTopWidth)).toBe('0px');
      expect(await guide.evaluate((element) => getComputedStyle(element.closest('section')!).borderTopWidth)).toBe('4px');
      expect((await guide.boundingBox())!.height).toBeLessThan(110);
      await expect(page.getByText('Ver guía →').first()).toBeHidden();
    });
  });
}
