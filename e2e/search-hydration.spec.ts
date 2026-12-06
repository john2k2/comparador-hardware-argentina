import { expect, test } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { waitForHydration } from './fixtures/hydration';

for (const query of ['ryzen', 'producto-inexistente-medicion']) {
  for (const requestedPage of [1, 20]) {
    test(`SSR ${query} page ${requestedPage} does not fetch its answer again during hydration`, async ({ page }) => {
      const reads: string[] = [];
      // Sin resultados, la búsqueda pide además fichas antiguas como referencia (includeUnavailable=1,
      // ver search-reference-recovery.spec.ts). Esa consulta es otra respuesta, no la del SSR repetida.
      page.on('request', req => {
        const url = new URL(req.url());
        if (url.pathname === '/api/search' && !url.searchParams.has('includeUnavailable')) reads.push(req.url());
      });
      await page.goto(`/search?q=${query}&page=${requestedPage}`);
      if (query === 'ryzen') await expect(page.locator('#product-grid-start article')).toHaveCount(2);
      else await expect(page.getByText('[ SIN RESULTADOS ]', { exact: true })).toBeVisible();
      await expect(page.getByRole('checkbox', { name: 'Mostrar también productos sin oferta reciente', exact: true })).toBeEnabled();
      // La casilla ya viene habilitada en el HTML del servidor: no prueba que React hidrató, y un cambio
      // de orden antes de la hidratación se pierde.
      const sort = page.getByRole('combobox', { name: 'ORDENAR POR', exact: true });
      await waitForHydration(sort);
      // La interacción y su respuesta prueban que la hidratación terminó. No
      // damos por aprobada una ausencia de peticiones antes de ejecutar React.
      const response = page.waitForResponse(res => new URL(res.url()).pathname === '/api/search' && new URL(res.url()).searchParams.get('sortBy') === 'price-desc');
      await sort.selectOption('price-desc');
      expect((await response).status()).toBe(200);
      if (query === 'ryzen') await expect(page.locator('#product-grid-start h3')).toHaveText([
        'AMD Ryzen 7 5700X 8-Core AM4', 'AMD Ryzen 5 5600 6-Core 12-Thread AM4',
      ]);
      else await expect(page.getByText('[ SIN RESULTADOS ]', { exact: true })).toBeVisible();
      expect(reads).toHaveLength(1);
      expect(new URL(reads[0]).searchParams.get('sortBy')).toBe('price-desc');
    });
  }
}

// Desde 1024 px los resultados son filas de tabla (rediseño del 06/12/2026): una debajo de la otra, a todo el
// ancho disponible junto a la barra de filtros y con el mismo alto.
test('result rows use available content width and keep equal heights beside the sidebar', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1068, height: 1006 });
  await page.goto('/search?q=ryzen');
  const cards = page.locator('#product-grid-start article');
  await expect(cards).toHaveCount(2);
  const sizes = await cards.evaluateAll(items => items.map(item => {
    const r = item.getBoundingClientRect(); return { width:r.width, height:r.height, x:r.x, y:r.y };
  }));
  expect(Math.min(...sizes.map(size => size.width))).toBeGreaterThanOrEqual(600);
  expect(Math.abs(sizes[0].height - sizes[1].height)).toBeLessThanOrEqual(1);
  expect(sizes[1].y).toBeGreaterThan(sizes[0].y);
  expect(sizes[0].x).toBe(sizes[1].x);
  expect(await page.locator('html').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  // En la carpeta de la prueba: outputs/ se archivó (e34eaf2) y sólo existía si otra prueba la creaba antes.
  writeFileSync(testInfo.outputPath('performance-after.json'), JSON.stringify({ viewport:1068, cards:sizes }, null, 2));
});
