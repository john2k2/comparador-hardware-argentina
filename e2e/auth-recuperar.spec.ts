import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/deterministic.fixture';
import { waitForHydration } from './fixtures/hydration';

// Recuperar la contraseña y navegación sin «Ingresar» (decisión de Jonathan, 04/12/2026).
// Transporte de Supabase Auth simulado: prueba la UI y los pedidos, no el envío real del email ni la lista
// de redirecciones permitidas de Supabase (eso se prueba con el flujo real después del deploy).
test.use({ bypassCSP: true });

const user = { id: '22222222-2222-4222-8222-222222222222', aud: 'authenticated', role: 'authenticated',
  email: 'qa-recuperar@example.invalid', app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: { full_name: 'Usuario de prueba' }, created_at: '2026-09-01T00:00:00Z' };
const token = ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url'), 'qa-only'].join('.');
const recoveryHash = `#access_token=${token}&refresh_token=qa-refresh&expires_in=3600&token_type=bearer&type=recovery`;
const GENERIC = 'Si hay una cuenta con ese email, te mandamos un enlace para elegir una contraseña nueva. Si no llega, mirá en spam.';
const INVALID = 'El enlace venció o ya se usó. Pedí uno nuevo desde «Olvidé mi contraseña».';

// /auth se renderiza en el servidor: un clic antes de que React hidrate no hace nada.
async function openReset(page: Page) {
  await page.goto('/auth');
  const forgot = page.getByRole('button', { name: 'Olvidé mi contraseña', exact: true });
  await waitForHydration(forgot);
  await forgot.click();
  await expect(page.getByRole('heading', { name: 'Elegí una contraseña nueva', level: 2 })).toBeFocused();
}

async function fakeUserEndpoint(page: Page, updates: unknown[] = []) {
  await page.route('**/auth/v1/user**', async (route) => {
    if (route.request().method() === 'PUT') updates.push(route.request().postDataJSON());
    await route.fulfill({ json: user });
  });
}

test.describe('olvidé mi contraseña', () => {
  for (const scenario of [
    { name: 'responde bien', status: 200, body: {} },
    // El límite por email de Supabase sólo aparece si la cuenta existe: se muestra el mismo mensaje.
    { name: 'límite por email (no se revela que la cuenta existe)', status: 429, body: { code: 'over_email_send_rate_limit', error_code: 'over_email_send_rate_limit', message: 'For security purposes, you can only request this after 42 seconds.' } },
    { name: 'otro error', status: 500, body: { message: 'Error sending recovery email' } },
  ]) {
    test(`pide el enlace con destino /auth/nueva-clave y responde lo mismo: ${scenario.name}`, async ({ page }) => {
      const requests: { url: string; body: Record<string, unknown> }[] = [];
      await page.route('**/auth/v1/recover**', async (route) => {
        requests.push({ url: route.request().url(), body: route.request().postDataJSON() });
        await route.fulfill({ status: scenario.status, json: scenario.body });
      });
      await openReset(page);
      await expect(page.getByLabel('Contraseña')).toHaveCount(0);
      await page.getByRole('textbox', { name: 'Email' }).fill('  QA-Recuperar@Example.invalid ');
      await page.getByRole('button', { name: 'Mandarme el enlace', exact: true }).click();
      await expect(page.getByText(GENERIC, { exact: true })).toBeVisible();
      expect(requests).toHaveLength(1);
      expect(requests[0].body).toMatchObject({ email: 'qa-recuperar@example.invalid' });
      expect(new URL(requests[0].url).searchParams.get('redirect_to')).toMatch(/\/auth\/nueva-clave$/);
      await page.getByRole('button', { name: 'Volver a ingresar', exact: true }).click();
      await expect(page.getByLabel('Contraseña')).toBeVisible();
    });
  }

  test('con el límite general de pedidos lo dice', async ({ page }) => {
    await page.route('**/auth/v1/recover**', (route) => route.fulfill({ status: 429, json: { code: 'over_request_rate_limit', error_code: 'over_request_rate_limit', message: 'Request rate limit reached' } }));
    await openReset(page);
    await page.getByRole('textbox', { name: 'Email' }).fill(user.email);
    await page.getByRole('button', { name: 'Mandarme el enlace', exact: true }).click();
    await expect(page.getByText('Hiciste muchos intentos seguidos. Probá de nuevo en un minuto.', { exact: true })).toBeVisible();
  });
});

test.describe('contraseña nueva', () => {
  test('con la sesión de recuperación del enlace guarda la contraseña y sincroniza la sesión', async ({ page }) => {
    const updates: unknown[] = []; const sync: string[] = [];
    await fakeUserEndpoint(page, updates);
    await page.route('**/api/auth/session', async (route) => { sync.push(route.request().method()); await route.fulfill({ json: { ok: true } }); });
    await page.goto(`/auth/nueva-clave${recoveryHash}`);
    const newPassword = page.getByLabel('Contraseña nueva');
    await expect(newPassword).toBeVisible();
    await waitForHydration(newPassword);

    await newPassword.fill('nueva-clave-1');
    await page.getByLabel('Repetila').fill('otra-clave-2');
    await page.getByRole('button', { name: 'Guardar la contraseña', exact: true }).click();
    await expect(page.getByText('Las dos contraseñas no coinciden.', { exact: true })).toBeVisible();
    expect(updates).toHaveLength(0);

    await page.getByLabel('Repetila').fill('nueva-clave-1');
    const syncBefore = sync.length;
    await page.getByRole('button', { name: 'Guardar la contraseña', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Listo, guardamos tu contraseña', level: 2 })).toBeVisible();
    expect(updates).toEqual([expect.objectContaining({ password: 'nueva-clave-1' })]);
    await expect.poll(() => sync.slice(syncBefore)).toContain('POST');
  });

  test('si el enlace vuelve a la portada, igual lleva al formulario', async ({ page }) => {
    await fakeUserEndpoint(page);
    await page.route('**/api/auth/session', (route) => route.fulfill({ json: { ok: true } }));
    await page.goto(`/${recoveryHash}`);
    await expect(page).toHaveURL(/\/auth\/nueva-clave$/);
    await expect(page.getByLabel('Contraseña nueva')).toBeVisible();
  });

  test('un enlace vencido no muestra el formulario y ofrece pedir otro', async ({ page }) => {
    await page.goto('/auth/nueva-clave#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
    await expect(page.getByText(INVALID, { exact: true })).toBeVisible();
    await expect(page.getByLabel('Contraseña nueva')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Pedir un enlace nuevo', exact: true })).toHaveAttribute('href', '/auth');
  });

  test('sin el enlace no muestra el formulario, ni sin sesión ni con una sesión común', async ({ page }) => {
    await page.goto('/auth/nueva-clave');
    await expect(page.getByText(INVALID, { exact: true })).toBeVisible();
    await expect(page.getByLabel('Contraseña nueva')).toHaveCount(0);

    // Sesión común guardada (alguien que ya ingresó): sin enlace de recuperación tampoco.
    await fakeUserEndpoint(page);
    await page.route('**/api/auth/session', (route) => route.fulfill({ json: { ok: true } }));
    await page.evaluate((session) => {
      localStorage.setItem(Object.keys(localStorage).find((key) => key.endsWith('-auth-token')) ?? 'sb-127-auth-token', JSON.stringify(session));
    }, { access_token: token, refresh_token: 'qa-refresh', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user });
    await page.reload();
    await expect(page.getByText(INVALID, { exact: true })).toBeVisible();
    await expect(page.getByLabel('Contraseña nueva')).toHaveCount(0);
  });
});

test.describe('navegación sin «Ingresar»', () => {
  test('quien no ingresó no ve el acceso a la cuenta en el encabezado ni en el menú', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const banner = page.getByRole('banner');
    // Esperar a que hidrate la navegación (y se resuelva la sesión) antes de mirar lo que no debe aparecer.
    await waitForHydration(banner.getByRole('button', { name: /Usar tema/ }));
    await expect(banner.getByRole('link', { name: /Ingresar|Iniciar sesi/i })).toHaveCount(0);
    await expect(page.locator('header a[href="/auth"]')).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Abrir menú', exact: true }).click();
    const menu = page.getByRole('navigation', { name: 'Navegación móvil', exact: true });
    await expect(menu).toBeVisible();
    await expect(menu.locator('a[href="/auth"]')).toHaveCount(0);
  });
});
