import { expect, test } from './fixtures/deterministic.fixture';

// Recuperar la contraseña y navegación sin «Ingresar» (decisión de Jonathan, 04/12/2026).
// Transporte de Supabase Auth simulado: prueba la UI y los pedidos, no el envío real del email.
test.use({ bypassCSP: true });

const user = { id: '22222222-2222-4222-8222-222222222222', aud: 'authenticated', role: 'authenticated',
  email: 'qa-recuperar@example.invalid', app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: { full_name: 'Usuario de prueba' }, created_at: '2026-09-01T00:00:00Z' };
const token = ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url'), 'qa-only'].join('.');
const GENERIC = 'Si hay una cuenta con ese email, te mandamos un enlace para elegir una contraseña nueva. Si no llega, mirá en spam.';

test.describe('olvidé mi contraseña', () => {
  for (const scenario of [
    { name: 'el email tiene cuenta', status: 200, body: {} },
    { name: 'el email no tiene cuenta (misma respuesta, no se revela)', status: 400, body: { code: 'user_not_found', message: 'User not found' } },
  ]) {
    test(`pide el enlace con destino /auth/nueva-clave: ${scenario.name}`, async ({ page }) => {
      const requests: { url: string; body: Record<string, unknown> }[] = [];
      await page.route('**/auth/v1/recover**', async (route) => {
        requests.push({ url: route.request().url(), body: route.request().postDataJSON() });
        await route.fulfill({ status: scenario.status, json: scenario.body });
      });
      await page.goto('/auth');
      await page.getByRole('button', { name: 'Olvidé mi contraseña', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Elegí una contraseña nueva', level: 2 })).toBeVisible();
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

  test('con demasiados intentos lo dice', async ({ page }) => {
    await page.route('**/auth/v1/recover**', (route) => route.fulfill({ status: 429, json: { code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' } }));
    await page.goto('/auth');
    await page.getByRole('button', { name: 'Olvidé mi contraseña', exact: true }).click();
    await page.getByRole('textbox', { name: 'Email' }).fill(user.email);
    await page.getByRole('button', { name: 'Mandarme el enlace', exact: true }).click();
    await expect(page.getByText('Hiciste muchos intentos seguidos. Probá de nuevo en un minuto.', { exact: true })).toBeVisible();
  });
});

test.describe('contraseña nueva', () => {
  test('con la sesión de recuperación del enlace guarda la contraseña nueva', async ({ page }) => {
    const updates: unknown[] = [];
    await page.route('**/auth/v1/user**', async (route) => {
      if (route.request().method() === 'PUT') {
        updates.push(route.request().postDataJSON());
        await route.fulfill({ json: user });
      } else await route.fulfill({ json: user });
    });
    await page.route('**/api/auth/session', (route) => route.fulfill({ json: { ok: true } }));
    // Así vuelve el enlace del email con el flujo implícito de supabase-js.
    await page.goto(`/auth/nueva-clave#access_token=${token}&refresh_token=qa-refresh&expires_in=3600&token_type=bearer&type=recovery`);
    const newPassword = page.getByLabel('Contraseña nueva');
    await expect(newPassword).toBeVisible();

    await newPassword.fill('nueva-clave-1');
    await page.getByLabel('Repetila').fill('otra-clave-2');
    await page.getByRole('button', { name: 'Guardar la contraseña', exact: true }).click();
    await expect(page.getByText('Las dos contraseñas no coinciden.', { exact: true })).toBeVisible();
    expect(updates).toHaveLength(0);

    await page.getByLabel('Repetila').fill('nueva-clave-1');
    await page.getByRole('button', { name: 'Guardar la contraseña', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Listo, guardamos tu contraseña', level: 2 })).toBeVisible();
    expect(updates).toEqual([expect.objectContaining({ password: 'nueva-clave-1' })]);
  });

  test('un enlace vencido no muestra el formulario y ofrece pedir otro', async ({ page }) => {
    await page.goto('/auth/nueva-clave#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
    // Si supabase-js limpia el hash antes de leerlo, la página igual lo marca inválido a los 6 s.
    await expect(page.getByText('El enlace venció o ya se usó. Pedí uno nuevo desde «Olvidé mi contraseña».', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByLabel('Contraseña nueva')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Pedir un enlace nuevo', exact: true })).toHaveAttribute('href', '/auth');
  });
});

test.describe('navegación sin «Ingresar»', () => {
  test('quien no ingresó no ve el acceso a la cuenta en el encabezado ni en el menú', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const banner = page.getByRole('banner');
    await expect(banner.getByRole('link', { name: /Ingresar|Iniciar sesi/i })).toHaveCount(0);
    await expect(page.locator('header a[href="/auth"]')).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Abrir menú', exact: true }).click();
    const menu = page.getByRole('navigation', { name: 'Navegación móvil', exact: true });
    await expect(menu).toBeVisible();
    await expect(menu.locator('a[href="/auth"]')).toHaveCount(0);
  });
});
