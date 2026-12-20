import { expect, test, type Page } from '@playwright/test';

// /ofertas con las bajas sintéticas del modo estable (src/lib/server/stable-price-drops-fixtures.ts):
// cinco categorías y motherboards con 14 bajas, como en producción, donde una categoría domina la lista.

async function dismissPrivacy(page: Page) {
  const reject = page.getByRole('button', { name: 'Rechazar analítica', exact: true });
  if (await reject.isVisible()) await reject.click();
}

test.describe('Bajas de precio', () => {
  test('el índice lleva a cada categoría y la sección queda debajo de la cabecera', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/ofertas');
    await dismissPrivacy(page);
    const nav = page.getByRole('navigation', { name: 'Bajas por categoría', exact: true });
    await expect(nav.getByRole('link')).toHaveCount(5);
    await nav.getByRole('link', { name: 'Motherboards 14 bajas', exact: true }).click();
    await expect(page).toHaveURL(/#bajas-motherboards$/);
    // El índice abre la categoría.
    await expect(page.getByRole('region', { name: 'Motherboards', exact: true }).locator(':scope > details')).toHaveAttribute('open', '');
    const heading = page.getByRole('heading', { level: 2, name: 'Motherboards', exact: true });
    await expect.poll(async () => {
      const headingTop = await heading.evaluate((el) => el.getBoundingClientRect().top);
      const headerBottom = await page.locator('header').first().evaluate((el) => el.getBoundingClientRect().bottom);
      return headingTop >= headerBottom && headingTop < 200;
    }).toBe(true);
  });

  // Rediseño del 06/12/2026: cada categoría es un desplegable y sólo la primera viene abierta.
  test('cada categoría muestra sus seis bajas mayores y el resto queda en un desplegable', async ({ page }) => {
    await page.goto('/ofertas');
    await dismissPrivacy(page);
    const section = page.getByRole('region', { name: 'Motherboards', exact: true });
    const visibleCards = section.locator(':scope > details > div > ul > li');
    await expect(visibleCards.first()).toBeHidden();
    await section.locator(':scope > details > summary').click();
    await expect(visibleCards).toHaveCount(6);
    await expect(visibleCards.first()).toContainText('-46%');
    const more = section.getByText('Ver 8 bajas más de Motherboards', { exact: true });
    const hiddenCards = section.locator('details details li');
    await expect(hiddenCards).toHaveCount(8);
    await expect(hiddenCards.first()).toBeHidden();
    await more.click();
    await expect(hiddenCards.first()).toBeVisible();
    await expect(page.getByRole('region', { name: 'Fuentes', exact: true }).locator('details details')).toHaveCount(0);
  });

  for (const width of [320, 390]) {
    test(`${width}px: enlaces táctiles de 44 px y sin desborde`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/ofertas');
      await dismissPrivacy(page);
      // Índice, desplegables y acciones de cada tarjeta (el nombre del producto es un enlace de texto de dos líneas).
      const small = await page.locator('main nav a, main section li > div:last-child > a, main summary').evaluateAll((elements) => elements
        .filter((el) => el.getBoundingClientRect().height > 0)
        .map((el) => ({ text: el.textContent?.trim(), height: el.getBoundingClientRect().height }))
        .filter((item) => item.height < 44));
      expect(small).toEqual([]);
      const geometry = await page.locator('html').evaluate((el) => ({ width: el.clientWidth, scrollWidth: el.scrollWidth }));
      expect(geometry.scrollWidth - geometry.width).toBeLessThanOrEqual(1);
    });
  }
});

for (const width of [390, 1440]) {
  test(`la baja y la ficha muestran el mismo precio y comercio a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/ofertas');
    await dismissPrivacy(page);
    const card = page.locator('main li').filter({ hasText: '9700X' }).first();
    await expect(card.locator('time')).toHaveAttribute('datetime', /T/);
    const price = await card.locator('strong').innerText();
    const store = card.getByRole('link', { name: /Ver en Mexx/ });
    const destination = new URL((await store.getAttribute('href'))!);
    await card.getByRole('link', { name: 'Comparar tiendas' }).click();
    await expect(page).toHaveURL(/product\/fixture-baja-9700x/);
    const main = page.locator('main');
    await expect(main).toContainText(price);
    const seller = main.getByRole('link', { name: /Ver en Mexx/i }).first();
    await expect(seller).toBeVisible();
    const link = new URL((await seller.getAttribute('href'))!);
    expect(link.origin + link.pathname).toBe(destination.origin + destination.pathname);
  });
}
