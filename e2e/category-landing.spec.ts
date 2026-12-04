import { expect, test } from '@playwright/test';
import { waitForHydration } from './fixtures/hydration';

// ============================================================================
// E2E: CATEGORÍAS - Landing SEO, H1, filtros, navegación
// ============================================================================

test.describe('Category Landing Pages', () => {
  const categories = [
    { slug: 'procesadores', landing: '/comparar/procesadores', name: 'Procesadores', heading: 'Comparar procesadores AMD e Intel' },
    { slug: 'tarjetas-graficas', landing: '/comparar/placas-de-video', name: 'Placas de video', heading: 'Comparar placas de video RTX y Radeon' },
    { slug: 'motherboards', landing: '/comparar/motherboards', name: 'Motherboards', heading: 'Compará precios de motherboards AMD e Intel' },
    { slug: 'memoria-ram', landing: '/comparar/memoria-ram', name: 'Memoria RAM', heading: 'Compará precios de memoria RAM DDR4 y DDR5' },
  ];

  for (const cat of categories) {
    test.describe(`Categoria: ${cat.name}`, () => {
      test('landing tiene H1 SEO e intro visible', async ({ page }) => {
        await page.goto(cat.landing);

        // H1 SEO visible
        const heading = page.getByRole('heading', { level: 1 });
        await expect(heading).toBeVisible();
        await expect(heading).toContainText(cat.heading, { ignoreCase: true });

        // Intro editorial (usar .first() para evitar strict mode)
        await expect(page.getByText(/explora|compara|encuentra|revisa/i).first()).toBeVisible();
      });

      test('muestra panel de filtros', async ({ page }) => {
        await page.goto(cat.landing);

        // Panel de filtros visible (buscar el heading FILTROS)
        await expect(page.locator('h2:has-text("FILTROS")').first()).toBeVisible();

        const category = page.getByRole('combobox', { name: 'CATEGORÍA', exact: true });
        await expect(category).toHaveCount(1);
        await expect(category).toHaveValue(cat.slug);
        await expect(page.getByRole('button', { name: /Filtrar por categoría:/ })).toHaveCount(0);
      });

      test('puede navegar a otras categorías desde sidebar', async ({ page }) => {
        await page.goto(cat.landing);

        // Click en otra categoría usando el texto del botón
        const otherCategory = categories.find(c => c.slug !== cat.slug);
        if (otherCategory) {
          const category = page.getByRole('combobox', { name: 'CATEGORÍA', exact: true });
          // Elegir antes de la hidratación se pierde y la navegación nunca llega (falló 2 de 3 corridas completas).
          await waitForHydration(category);
          await category.selectOption(otherCategory.slug);
          await page.waitForURL(new RegExp(`${otherCategory.landing}$`));
          await expect(page).toHaveURL(new RegExp(`${otherCategory.landing}$`));
        }
      });

      test('muestra contador de resultados o estado de búsqueda', async ({ page }) => {
        await page.goto(cat.landing);

        // Debería mostrar resultados o estar buscando (usar .first() para strict mode)
        const resultCounter = page.getByText(/RESULTADOS?|BUSCANDO|ESCANEANDO/i).first();
        await expect(resultCounter).toBeVisible();
      });

      test('landing pura sin query es indexable (sin noindex)', async ({ page }) => {
        await page.goto(cat.landing);

        // Verificar que no hay meta robots noindex
        const noindexMeta = page.locator('meta[name="robots"][content*="noindex"]');
        await expect(noindexMeta).toHaveCount(0);
      });
    });
  }

  test('perifericos landing con múltiples subtipos', async ({ page }) => {
    await page.goto('/comparar/perifericos');

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText('Comparador de precios de periféricos')).toBeVisible();
  });

  test('categoría con filtros de precio funciona', async ({ page }) => {
    await page.goto('/comparar/procesadores');

    // Aplicar filtro de precio mínimo
    const minPriceInput = page.getByLabel('Precio mínimo');
    await expect(minPriceInput).toBeVisible();
    await minPriceInput.fill('100000');
    await minPriceInput.press('Enter');

    await page.waitForURL(/minPrice=100000/);
    await expect(page).toHaveURL(/minPrice=100000/);
  });

  test('categoría con filtro de tiendas', async ({ page }) => {
    await page.goto('/comparar/procesadores');

    // La UI usa botones de tiendas, no checkboxes nativos.
    const storesSection = page.locator('button:has-text("TIENDAS")').first();
    await expect(storesSection).toBeVisible();

    const storeButtons = page.locator('button', { hasText: /^\[\s?\]\s.+/ });
    await expect(storeButtons.first()).toBeVisible();
    expect(await storeButtons.count()).toBeGreaterThan(0);
  });
});
