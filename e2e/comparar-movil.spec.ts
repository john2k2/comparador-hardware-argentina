import { expect, test, type Page } from '@playwright/test';

// /comparar y la búsqueda en celular (03/12/2026): resultados en filas de una lista, recuadro
// «¿Qué cambia?» en una fila y escenarios y preguntas desplegables. Desde 640 px la grilla de
// tarjetas no cambia.
const LANDING = '/comparar/procesadores';
const INTRO = 'Comparación de procesadores por modelo y precio';

async function expectRows(page: Page) {
  const grid = page.locator('#product-grid-start');
  const rows = grid.locator('article');
  await expect(rows.first()).toBeVisible();
  const heights = await rows.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height));
  expect(heights.length).toBeGreaterThan(0);
  for (const height of heights) expect(height).toBeLessThanOrEqual(200);
  // Toda la fila es el enlace a la ficha; el reporte por oferta sigue en la ficha.
  await expect(grid.getByRole('link', { name: /Reportar precio o enlace/ })).toHaveCount(0);
  await expect(grid.locator('a[href^="/product/"]').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}

test.describe('comparar en celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('los resultados son filas de una lista y el reporte queda en la ficha', async ({ page }) => {
    await page.goto(LANDING);
    await expectRows(page);
  });

  test('la búsqueda usa las mismas filas', async ({ page }) => {
    await page.goto('/search');
    const input = page.getByPlaceholder('NUEVA BÚSQUEDA...');
    await input.fill('ryzen');
    await input.press('Enter');
    await expectRows(page);
  });

  test('el recuadro «¿Qué cambia?» entra en una fila con su botón y sus advertencias', async ({ page }) => {
    await page.goto(LANDING);
    const intro = page.getByRole('region', { name: INTRO });
    const box = await intro.boundingBox();
    expect(box!.height).toBeLessThanOrEqual(170);
    await expect(intro.getByText('No reemplaza pruebas de rendimiento.', { exact: false })).toBeVisible();
    const cta = intro.getByRole('link', { name: 'Comparar dos procesadores' });
    await expect(cta).toBeVisible();
    await expect(cta).toHaveAttribute('href', '/comparativa/comparar');
    const ctaBox = await cta.boundingBox();
    expect(ctaBox!.height).toBeGreaterThanOrEqual(44);
    expect(ctaBox!.x + ctaBox!.width).toBeLessThanOrEqual(390);
  });

  test('el foco de teclado queda dentro de la fila', async ({ page }) => {
    await page.goto(LANDING);
    const link = page.locator('#product-grid-start a[href^="/product/"]').first();
    await expect(link).toBeVisible();
    // Volver al enlace con el teclado para que rija :focus-visible.
    await link.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
    const outline = await link.evaluate((element) => {
      const style = getComputedStyle(element);
      return { width: style.outlineWidth, offset: style.outlineOffset, style: style.outlineStyle };
    });
    expect(outline.style).not.toBe('none');
    expect(Number.parseFloat(outline.offset)).toBeLessThan(0);
  });

  test('escenarios y preguntas se despliegan y conservan el texto', async ({ page }) => {
    await page.goto(LANDING);
    const help = page.getByRole('region', { name: 'Ayuda para comparar esta categoría' });
    const scenario = help.getByText('Anotá el modelo y revisión de tu motherboard', { exact: false });
    await expect(scenario).toBeHidden();
    await help.getByText('Actualizar una PC que ya tenés', { exact: true }).click();
    await expect(scenario).toBeVisible();
    const answer = help.getByText('Compará el mismo modelo entre tiendas', { exact: false });
    await expect(answer).toBeHidden();
    await help.getByText('¿Cómo comparar procesadores en Argentina?', { exact: true }).click();
    await expect(answer).toBeVisible();
  });
});

// A 640 px: los mismos valores que la tarjeta y el marco de antes.
for (const width of [640]) {
  test.describe(`comparar a ${width} px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('conserva la tarjeta, el marco y el reporte por oferta', async ({ page }) => {
      await page.goto(LANDING);
      const grid = page.locator('#product-grid-start');
      const card = grid.locator('article').first();
      await expect(card).toBeVisible();
      const styles = await page.evaluate(() => {
        const frame = document.getElementById('product-grid-start')!;
        const list = frame.querySelector('article')!.closest('div.flex.h-full')!.parentElement!;
        const article = frame.querySelector('article')!;
        const pick = (element: Element) => {
          const style = getComputedStyle(element);
          return { border: style.borderTopWidth, padding: style.paddingTop, shadow: style.boxShadow, display: style.display, background: style.backgroundColor };
        };
        return { frame: pick(frame), list: pick(list), article: pick(article) };
      });
      expect(styles.frame).toMatchObject({ border: '4px', padding: '16px' });
      expect(styles.list).toMatchObject({ display: 'grid', border: '0px', shadow: 'none' });
      expect(styles.article).toMatchObject({ border: '3px', padding: '14px', display: 'flex' });
      expect(styles.article.shadow).toMatch(/6px 6px 0px 0px$/);
      await expect(grid.getByRole('link', { name: /Reportar precio o enlace/ }).first()).toBeVisible();
      await expect(page.getByRole('region', { name: INTRO }).getByRole('link', { name: 'Comparar dos procesadores' }))
        .toHaveText('Comparar dos procesadores →');
    });
  });
}

// Desde 1024 px (rediseño del 06/12/2026): resultados en filas de tabla dentro de una lista con borde,
// sin el recuadro gris. «Reportar» queda en la ficha.
for (const width of [1024, 1440]) {
  test.describe(`comparar a ${width} px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('resultados en filas de tabla de menos de 100 px', async ({ page }) => {
      await page.goto(LANDING);
      const grid = page.locator('#product-grid-start');
      const rows = grid.locator('article');
      await expect(rows.first()).toBeVisible();
      const styles = await page.evaluate(() => {
        const frame = document.getElementById('product-grid-start')!;
        const list = frame.querySelector('article')!.closest('div.flex.h-full')!.parentElement!;
        const pick = (element: Element) => {
          const style = getComputedStyle(element);
          return { border: style.borderTopWidth, display: style.display, direction: style.flexDirection };
        };
        return { frame: pick(frame), list: pick(list) };
      });
      expect(styles.frame.border).toBe('0px');
      expect(styles.list).toMatchObject({ display: 'flex', direction: 'column', border: '3px' });
      const boxes = await rows.evaluateAll((items) => items.map((item) => item.getBoundingClientRect()));
      for (const box of boxes) expect(box.height).toBeLessThan(100);
      if (boxes.length > 1) expect(boxes[1].top).toBeGreaterThan(boxes[0].bottom - 1);
      await expect(page.getByRole('region', { name: INTRO }).getByRole('link', { name: 'Comparar dos procesadores' }))
        .toHaveText('Comparar dos procesadores →');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    });
  });
}

// Las fotos de tiendas pueden tardar más que la navegación. Retener la respuesta
// hasta después de load reproduce el problema sin depender de una tienda real.
for (const width of [390, 1366]) {
  for (const path of ['/search?q=ryzen', LANDING, '/comparar/placas-de-video']) {
    test(`fotos lentas en ${path} a ${width} px permiten cargar y leer los precios`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      const { promise, resolve } = Promise.withResolvers<void>();
      const photo = /\/pixel-box\.svg\?producto=fixture-/;
      await page.route(photo, async route => {
        await promise;
        await route.fulfill({ status: 404, body: '' });
      });
      const photos = page.locator('#product-grid-start article img');
      const first = page.locator('#product-grid-start a[href^="/product/"]').first();
      try {
        await Promise.all([
          page.waitForRequest(photo, { timeout: 10_000 }),
          page.goto(path, { waitUntil: 'domcontentloaded' }),
        ]);
        await page.waitForLoadState('load', { timeout: 5000 });
        await expect(first).toBeVisible();
        await expect(first).toContainText('$');
        await expect(photos.first()).toHaveAttribute('fetchpriority', 'high');
        expect(await photos.evaluateAll(images => images.every(img => img.getAttribute('loading') === 'lazy'))).toBe(true);
        await first.focus();
        await expect(first).toBeFocused();
      } finally {
        resolve();
      }
      await expect(photos.first()).toHaveAttribute('src', '/pixel-box.svg');
      await expect(first).toContainText('$');
    });
  }
}
