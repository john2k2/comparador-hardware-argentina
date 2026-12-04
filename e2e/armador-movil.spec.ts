import type { Page } from '@playwright/test';
import { expect, test, browserNow } from './fixtures/deterministic.fixture';
import type { Product } from '../src/lib/types';

// Armá tu PC en celular (04/12/2026): cada pieza es una fila y sólo una muestra sus controles;
// el total va arriba del detalle. Desde 640 px las tarjetas de siempre, con todos los controles a la vista.
const categories: Record<string, Product['category']> = {
  cpu: 'procesadores', motherboard: 'motherboards', ram: 'memoria-ram', gpu: 'tarjetas-graficas',
  ssd: 'almacenamiento', psu: 'fuentes-alimentacion', case: 'gabinetes', cooler: 'refrigeracion',
};
const definitions: Array<[string, string, Product['category'], number]> = [
  ['cpu-5600', 'AMD Ryzen 5 5600', 'procesadores', 100_000], ['mb-b550', 'ASUS B550 AM4 DDR4', 'motherboards', 80_000],
  ['ram-16', 'Kingston Fury 16GB DDR4 3200', 'memoria-ram', 50_000], ['gpu-4060', 'MSI GeForce RTX 4060 8GB', 'tarjetas-graficas', 300_000],
  ['ssd-1tb', 'SSD NVMe 1TB Gen4', 'almacenamiento', 40_000], ['psu-650', 'Fuente 650W 80 Plus Gold', 'fuentes-alimentacion', 70_000],
  ['case-atx', 'Gabinete ATX Mesh', 'gabinetes', 60_000], ['cooler-am4', 'Cooler CPU AM4', 'refrigeracion', 20_000],
];
const products: Product[] = definitions.map(([id, name, category, price]) => ({
  id, name, category, specs: {}, brand: name.split(' ')[0], model: name,
  prices: [{ storeId: 'store-a', storeName: 'Tienda A', url: `https://store.example/${id}-a`, price, stock: 'in-stock',
    installment: null, lastUpdated: new Date(browserNow.getTime() - 30 * 60_000) }],
  lowestPrice: price, highestPrice: price, averagePrice: price, createdAt: browserNow, updatedAt: browserNow,
}));

async function openBuilder(page: Page) {
  await page.clock.setFixedTime(browserNow);
  await page.route('**/api/pc-builder/catalog**', (route) => {
    const url = new URL(route.request().url());
    const ids = url.searchParams.getAll('id');
    void route.fulfill({ json: { products: ids.length ? products.filter((product) => ids.includes(product.id))
      : products.filter((product) => product.category === categories[url.searchParams.get('slot') ?? '']) } });
  });
  await page.goto('/guia/armar');
  await expect(page.getByRole('button', { name: 'Armar PC' })).toBeEnabled();
}

test.describe('armador en celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('las piezas son filas y sólo una muestra sus controles', async ({ page }) => {
    await openBuilder(page);
    const cpu = page.getByRole('button', { name: /^Procesador/ });
    const motherboard = page.getByRole('button', { name: /^Motherboard/ });
    // Abierta la primera sin elegir; el resto, filas de unos 64 px con su estado.
    await expect(cpu).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByLabel('Elegir Procesador')).toBeVisible();
    await expect(page.getByLabel('Elegir Motherboard')).toBeHidden();
    await expect(motherboard).toHaveAttribute('aria-expanded', 'false');
    await expect(motherboard).toContainText('Sin elegir');
    expect((await motherboard.boundingBox())!.height).toBeLessThanOrEqual(80);

    // Elegir deja la fila abierta con la tienda; la fila muestra el modelo y el precio.
    await page.getByLabel('Elegir Procesador').selectOption('cpu-5600');
    await expect(page.getByLabel('Tienda para Procesador')).toBeVisible();
    await expect(cpu).toContainText('AMD Ryzen 5 5600');
    await expect(cpu).toContainText('100.000');

    // Abrir otra fila cierra la anterior.
    await motherboard.click();
    await expect(motherboard).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByLabel('Elegir Motherboard')).toBeVisible();
    await expect(page.getByLabel('Elegir Procesador')).toBeHidden();
    await motherboard.click();
    await expect(page.getByLabel('Elegir Motherboard')).toBeHidden();

    const list = page.getByRole('region', { name: 'Componentes de tu PC' });
    expect((await list.boundingBox())!.height).toBeLessThanOrEqual(8 * 80);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

    // «Empezar de cero» vacía el armado y vuelve a abrir la primera pieza.
    await page.getByRole('button', { name: 'Empezar de cero' }).click();
    await expect(cpu).toHaveAttribute('aria-expanded', 'true');
    await expect(cpu).toContainText('Sin elegir');
  });

  test('una pieza elegida fuera del total se marca «Sin confirmar» en su fila', async ({ page }) => {
    await openBuilder(page);
    await page.getByLabel('Elegir Procesador').selectOption('cpu-5600');
    const cpu = page.getByRole('button', { name: /^Procesador/ });
    await expect(cpu).toContainText('100.000');
    // Con las ofertas vencidas (más de 3 h), la pieza sigue elegida pero no suma.
    await page.clock.setFixedTime(new Date(browserNow.getTime() + 4 * 3_600_000));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(cpu).toContainText('Sin confirmar');
    await expect(cpu).not.toContainText('100.000');
  });

  test('el total va arriba del detalle y «Armar PC» junto al uso', async ({ page }) => {
    await openBuilder(page);
    const summary = page.getByRole('region', { name: 'Resumen del presupuesto' });
    const total = (await summary.getByTestId('build-total').boundingBox())!;
    const payment = (await summary.getByLabel('Forma de pago').boundingBox())!;
    expect(total.y).toBeLessThan(payment.y);
    const usage = (await page.getByLabel('Uso principal').boundingBox())!;
    const submit = (await page.getByRole('button', { name: 'Armar PC' }).boundingBox())!;
    expect(Math.abs(submit.y + submit.height - (usage.y + usage.height))).toBeLessThanOrEqual(4);
    expect(submit.x).toBeGreaterThan(usage.x + usage.width - 1);
  });
});

for (const width of [640, 1440]) {
  test.describe(`armador a ${width} px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('conserva las tarjetas con todos los controles y el orden del resumen', async ({ page }) => {
      await openBuilder(page);
      for (const label of ['Procesador', 'Motherboard', 'Fuente', 'Refrigeración del procesador']) {
        await expect(page.getByLabel(`Elegir ${label}`)).toBeVisible();
      }
      // La fila del celular existe pero está oculta: así la prueba no pasa si el botón desaparece.
      const row = page.getByRole('button', { name: /^Motherboard/, includeHidden: true });
      await expect(row).toHaveCount(1);
      await expect(row).toBeHidden();
      const card = page.locator('article[data-slot="cpu"]');
      expect(await card.evaluate((element) => getComputedStyle(element).borderTopWidth)).toBe('4px');
      const summary = page.getByRole('region', { name: 'Resumen del presupuesto' });
      const total = (await summary.getByTestId('build-total').boundingBox())!;
      const payment = (await summary.getByLabel('Forma de pago').boundingBox())!;
      expect(total.y).toBeGreaterThan(payment.y);
    });
  });
}
