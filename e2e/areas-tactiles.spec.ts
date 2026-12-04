import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';

// Áreas táctiles (auditoría visual del 04/12/2026, paso 4). En celular, 44 px, como el resto de los
// controles del sitio. En escritorio, al menos 24 px (WCAG 2.5.8). Las fuentes técnicas son el único
// contenido de su ítem de lista, así que no les cabe la excepción de enlace en línea.
const heights = (targets: Locator) => targets.evaluateAll((els) => els
  .map((el) => el.getBoundingClientRect())
  .filter((box) => box.width > 0)
  .map((box) => Math.round(box.height)));

async function expectMinHeight(targets: Locator, min: number) {
  const values = await heights(targets);
  expect(values.length).toBeGreaterThan(0);
  expect(Math.min(...values), `alturas: ${values.join(', ')}`).toBeGreaterThanOrEqual(min);
}

const COMPARISON = '/comparativa/rtx-4060-vs-rx-7600';
const sources = (scope: Locator) => scope.locator('section', { has: scope.page().getByRole('heading', { name: /FUENTES DE RENDIMIENTO/ }) }).getByRole('link');
const methodologySources = (scope: Locator) => scope.locator('section[aria-labelledby="editorial-methodology"] ul').getByRole('link');

test.describe('áreas táctiles en celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('logo, fuentes técnicas y enlace a la categoría miden 44 px', async ({ page }) => {
    await page.goto(COMPARISON);
    const main = page.locator('#main-content');
    await expectMinHeight(page.getByRole('banner').getByRole('link', { name: /Comparador Hardware AR/ }), 44);
    await expectMinHeight(sources(main), 44);
    await expectMinHeight(methodologySources(main), 44);
    await expectMinHeight(main.getByRole('link', { name: /Ver precios de la categoría|Comparar procesadores/ }), 44);
    await expectMinHeight(page.getByRole('contentinfo').locator('a, button'), 44);
  });

  test('ofertas: el título de cada tarjeta mide 44 px sin agrandar la tarjeta', async ({ page }) => {
    await page.goto('/ofertas');
    const card = page.locator('#main-content li', { has: page.getByRole('link', { name: 'Comparar tiendas' }) }).first();
    await expect(card).toBeVisible();
    await expectMinHeight(card.getByRole('link'), 44);
    // El relleno del título se descuenta con margen negativo: la tarjeta mide lo mismo que antes del cambio
    // (239 px con un nombre de dos líneas y la etiqueta «Mínimo de 30 días»). El tope deja margen para nombres de tres líneas.
    expect((await card.boundingBox())!.height).toBeLessThanOrEqual(270);
  });
});

test.describe('áreas táctiles en escritorio', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('pie y fuentes técnicas: al menos 24 px', async ({ page }) => {
    await page.goto(COMPARISON);
    await expectMinHeight(page.getByRole('contentinfo').locator('a, button'), 24);
    await expectMinHeight(sources(page.locator('#main-content')), 24);
    await expectMinHeight(methodologySources(page.locator('#main-content')), 24);
  });

  test('ofertas: enlaces de cada tarjeta de al menos 24 px', async ({ page }) => {
    await page.goto('/ofertas');
    const card = page.locator('#main-content li', { has: page.getByRole('link', { name: 'Comparar tiendas' }) }).first();
    await expect(card).toBeVisible();
    await expectMinHeight(card.getByRole('link'), 24);
  });
});
