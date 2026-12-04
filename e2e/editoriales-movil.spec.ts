import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// Guías, índice de comparativas, Acerca y Contacto en celular (04/12/2026): guías y comparativas en
// filas como en la portada y bloques largos desplegables, con el texto en el HTML. Desde 640 px las
// tarjetas no cambian.
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('páginas editoriales en celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('guías: filas por presupuesto y preguntas desplegables', async ({ page }) => {
    await page.goto('/guia');
    const guides = page.getByLabel('Guías por presupuesto').getByRole('link');
    expect(await guides.count()).toBe(3);
    for (const box of await guides.evaluateAll((links) => links.map((link) => link.getBoundingClientRect().height))) expect(box).toBeLessThanOrEqual(110);
    await expect(page.getByText('Ver guía →').first()).toBeHidden();
    const faq = page.locator('section', { has: page.getByRole('heading', { name: /PREGUNTAS FRECUENTES/ }) }).locator('details');
    await expect(faq).toHaveCount(3);
    await expect(faq.locator('p').first()).toBeHidden();
    await faq.first().locator('summary').click();
    await expect(faq.locator('p').first()).toBeVisible();
    expect(await noOverflow(page)).toBeLessThanOrEqual(1);
  });

  test('comparativas: filas en una lista', async ({ page }) => {
    await page.goto('/comparativa');
    const rows = page.locator('#main-content a[href^="/comparativa/"]:not([href="/comparativa/comparar"])');
    expect(await rows.count()).toBeGreaterThanOrEqual(7);
    // Un título largo («Ryzen 7 9800X3D vs Core i9-14900K») ocupa dos líneas: 112 px (la tarjeta medía 159).
    for (const box of await rows.evaluateAll((links) => links.map((link) => link.getBoundingClientRect().height))) expect(box).toBeLessThanOrEqual(130);
    expect(await noOverflow(page)).toBeLessThanOrEqual(1);
  });

  test('acerca abierta (criterio editorial a la vista); contacto con bloques largos desplegables', async ({ page }) => {
    // Acerca no pliega nada: su criterio editorial es transparencia que tiene que verse sin un clic.
    await page.goto('/acerca');
    await expect(page.locator('#main-content details')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: /CRITERIO EDITORIAL/ })).toBeVisible();
    await expect(page.locator('#tiendas').getByText(/User-Agent/)).toBeVisible();
    expect(await noOverflow(page)).toBeLessThanOrEqual(1);

    await page.goto('/contacto');
    const contact = page.locator('#main-content details');
    await expect(contact).toHaveCount(3);
    await expect(contact.locator('p').first()).toBeHidden();
    expect((await contact.first().locator('summary').boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await noOverflow(page)).toBeLessThanOrEqual(1);
  });
});

for (const width of [640, 1440]) {
  test.describe(`páginas editoriales a ${width} px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('guías y comparativas conservan sus tarjetas', async ({ page }) => {
      await page.goto('/guia');
      const card = page.getByLabel('Guías por presupuesto').locator('article').first();
      expect(await card.evaluate((element) => getComputedStyle(element).borderTopWidth)).toBe('4px');
      await expect(page.getByText('Ver guía →').first()).toBeVisible();
      await page.goto('/comparativa');
      await expect(page.getByText('Ver comparativa →').first()).toBeVisible();
    });
  });
}
