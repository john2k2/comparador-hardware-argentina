import { expect, test, type Page } from '@playwright/test';

// Guía de $1M con las piezas sintéticas del modo estable (src/lib/server/stable-guide-fixtures.ts):
// cuatro de siete piezas con oferta y tres en «Qué falta», como en producción el 02/12/2026.
const GUIDE = '/guia/pc-gamer-1-millon';

async function dismissPrivacy(page: Page) {
  const reject = page.getByRole('button', { name: 'Rechazar analítica', exact: true });
  if (await reject.isVisible()) await reject.click();
}

test.describe('Guía de PC por presupuesto', () => {
  test('cada pieza muestra la fecha de su oferta y las condiciones comunes van una sola vez', async ({ page }) => {
    await page.goto(GUIDE);
    await dismissPrivacy(page);
    const pieces = page.locator('section').filter({ has: page.getByRole('heading', { name: '[ PIEZAS DISPONIBLES EN TIENDAS ]', exact: true }) });
    await expect(pieces.getByRole('link', { name: 'Ver en tienda →', exact: true })).toHaveCount(4);
    await expect(pieces.getByText(/^Última observación: /)).toHaveCount(4);
    await expect(pieces.getByText(/no incluye necesariamente el envío/)).toHaveCount(1);
    const missing = page.getByRole('region', { name: 'Qué falta para completar esta PC', exact: true });
    await expect(missing.locator('li')).toHaveCount(3);
    await expect(missing.getByText(/Esto no confirma agotamiento/)).toHaveCount(1);
  });

  test('las preguntas frecuentes se abren de a una y conservan la respuesta en la página', async ({ page }) => {
    await page.goto(GUIDE);
    await dismissPrivacy(page);
    const faq = page.locator('section').filter({ has: page.getByRole('heading', { name: '[ PREGUNTAS FRECUENTES ]', exact: true }) });
    const items = faq.locator('details');
    expect(await items.count()).toBeGreaterThanOrEqual(3);
    const answer = items.first().locator('p');
    await expect(answer).toBeHidden();
    await expect(answer).not.toHaveText('');
    await items.first().locator('summary').click();
    await expect(answer).toBeVisible();
    await expect(items.nth(1).locator('p')).toBeHidden();
  });

  for (const width of [320, 390]) {
    test(`${width}px: acciones de 44 px, compra en una fila y sin desborde`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(GUIDE);
      await dismissPrivacy(page);
      const actions = page.locator('main').getByRole('link', { name: /^(Inicio|Guías|Ver en tienda →|Comparar tiendas →|Reportar precio o enlace|Buscar este modelo|Ver alternativas)/ });
      expect(await actions.count()).toBeGreaterThanOrEqual(2 + 4 * 3 + 3 * 2);
      const small = await page.locator('main a, main summary').evaluateAll((elements) => elements
        .filter((el) => /^(Inicio|Guías|Ver en tienda →|Comparar tiendas →|Reportar precio o enlace|Buscar este modelo|Ver alternativas)$/.test(el.textContent?.trim() ?? '') || el.tagName === 'SUMMARY')
        .map((el) => ({ text: el.textContent?.trim(), height: el.getBoundingClientRect().height }))
        .filter((item) => item.height < 44));
      expect(small).toEqual([]);
      // La miga de pan centra las barras con los enlaces de 44 px.
      const [home, slash] = await page.locator('main nav').first().evaluate((nav) => [...nav.children].slice(0, 2)
        .map((el) => { const box = el.getBoundingClientRect(); return box.top + box.height / 2; }));
      expect(Math.abs(home - slash)).toBeLessThanOrEqual(1);
      if (width === 390) {
        const store = await page.getByRole('link', { name: 'Ver en tienda →', exact: true }).first().boundingBox();
        const compare = await page.getByRole('link', { name: 'Comparar tiendas →', exact: true }).first().boundingBox();
        expect(Math.abs(store!.y - compare!.y)).toBeLessThanOrEqual(1);
      }
      const geometry = await page.locator('html').evaluate((el) => ({ width: el.clientWidth, scrollWidth: el.scrollWidth }));
      expect(geometry.scrollWidth - geometry.width).toBeLessThanOrEqual(1);
    });
  }
});
