import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// Comparativa en celular (03/12/2026): resumen y especificaciones lado a lado, datos en renglones,
// «Cómo decidir» y preguntas desplegables. Desde 640 px el resumen y las especificaciones no cambian.
const PATH = '/comparativa/rtx-4060-vs-rx-7600';

async function openComparison(page: Page) {
  await page.goto(PATH);
  const summary = page.locator('section', { has: page.getByRole('heading', { name: /RESUMEN RÁPIDO/ }) });
  const specs = page.locator('section', { has: page.getByRole('heading', { name: /ESPECIFICACIONES/ }) });
  await expect(summary).toBeVisible();
  return { summary, specs };
}

const tops = (section: ReturnType<Page['locator']>) => section.locator(':scope > div > div')
  .evaluateAll((cards) => cards.map((card) => Math.round(card.getBoundingClientRect().top)));

// Comparar dos productos a 320 px (auditoría del 04/12/2026): las cajas «Producto A» y «Producto B»
// medían 323 px y la página se desplazaba 19 px de costado.
test.describe('comparar dos productos en un celular chico', () => {
  test.use({ viewport: { width: 320, height: 800 }, isMobile: true, hasTouch: true });

  test('las cajas de producto entran sin desplazamiento lateral', async ({ page }) => {
    await page.goto('/comparativa/comparar');
    const boxes = page.locator('section', { has: page.getByRole('heading', { name: /^PRODUCTO [AB]$/ }) });
    await expect(boxes).toHaveCount(2);
    for (const box of await boxes.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().right))) {
      expect(box).toBeLessThanOrEqual(320);
    }
    await expect(page.getByRole('button', { name: 'BUSCAR' }).first()).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
});

test.describe('comparativa en celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('resumen y especificaciones lado a lado, con los datos en renglones', async ({ page }) => {
    const { summary, specs } = await openComparison(page);
    for (const section of [summary, specs]) {
      const cardTops = await tops(section);
      expect(cardTops).toHaveLength(2);
      expect(new Set(cardTops).size).toBe(1);
    }
    // Un dato por renglón: «8GB GDDR6», «128-bit»… en lugar de la línea con barras.
    await expect(specs.getByText('128-bit', { exact: true }).first()).toBeVisible();
    await expect(specs.getByText(/\| 128-bit \|/).filter({ visible: true })).toHaveCount(0);
    // Sin catálogo (CI) no hay tabla de precios: el reporte de cada modelo sigue en el resumen.
    // Con precios se oculta en celular porque cada oferta de la tabla trae el suyo (page.test.ts).
    await expect(page.locator('section', { has: page.getByRole('heading', { name: /PRECIOS POR TIENDA/ }) })).toHaveCount(0);
    await expect(summary.getByRole('link', { name: /Reportar precio o enlace/ }).filter({ visible: true })).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  });

  test('«Cómo decidir» y las preguntas son desplegables con el texto en la página', async ({ page }) => {
    await openComparison(page);
    const decide = page.locator('section[aria-labelledby="editorial-methodology"]');
    const sections = decide.locator('details');
    expect(await sections.count()).toBeGreaterThan(2);
    await expect(decide.locator('details[open]')).toHaveCount(0);
    const first = sections.first();
    const text = first.locator('p');
    await expect(text).toBeHidden();
    expect((await text.textContent())!.length).toBeGreaterThan(40);
    await first.locator('summary').click();
    await expect(text).toBeVisible();
    // Las fuentes técnicas siguen a la vista.
    await expect(decide.getByRole('heading', { name: /Fuentes técnicas/i })).toBeVisible();

    const faq = page.locator('section', { has: page.getByRole('heading', { name: /PREGUNTAS FRECUENTES/ }) });
    const questions = faq.locator('details');
    expect(await questions.count()).toBeGreaterThan(0);
    const summaryBox = await questions.first().locator('summary').boundingBox();
    expect(summaryBox!.height).toBeGreaterThanOrEqual(44);
  });
});

for (const width of [640, 1440]) {
  test.describe(`comparativa a ${width} px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('conserva el resumen, las especificaciones en una línea y el relleno', async ({ page }) => {
      const { summary, specs } = await openComparison(page);
      const cardTops = await tops(summary);
      // De 640 a 767 px los modelos siguen apilados; desde 768, lado a lado.
      expect(new Set(cardTops).size).toBe(width < 768 ? 2 : 1);
      await expect(specs.getByText(/\| 128-bit \|/).first()).toBeVisible();
      const padding = await summary.evaluate((element) => getComputedStyle(element).paddingTop);
      expect(padding).toBe(width < 768 ? '20px' : '24px');
      await expect(summary.getByRole('link', { name: /Reportar precio o enlace/ }).first()).toBeVisible();
    });
  });
}
