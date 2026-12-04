import { describe, expect, it, vi } from 'vitest';
import { enabledChannels, sendEmail, sendTelegram } from './channels';
import { confirmationEmail, priceAlertEmail, priceAlertTelegram } from './messages';
import { ensureTelegramWebhook, runPriceAlerts, telegramStatus } from './notifier';

const product = { id: 'agrupado-cpu', name: 'Procesador AMD Ryzen 7 7700X <oferta>' };
const token = '11111111-2222-3333-4444-555555555555';

describe('canales', () => {
  it('activa cada canal sólo con su clave y un usuario de bot válido', () => {
    expect(enabledChannels({})).toMatchObject({ email: false, telegram: false });
    expect(enabledChannels({ RESEND_API_KEY: 'k' })).toMatchObject({ email: true, telegram: false });
    expect(enabledChannels({ TELEGRAM_BOT_TOKEN: 't', TELEGRAM_BOT_USERNAME: '@AlertasHardwareBot' })).toMatchObject({ telegram: true, telegramUsername: 'AlertasHardwareBot' });
    expect(enabledChannels({ TELEGRAM_BOT_TOKEN: 't', TELEGRAM_BOT_USERNAME: 'no válido' }).telegram).toBe(false);
  });

  it('envía por Resend y Telegram y nunca con datos inválidos', async () => {
    const fetcher = vi.fn(async () => new Response('{}', { status: 200 }));
    expect(await sendEmail({ RESEND_API_KEY: 'k' }, 'a@b.test', { subject: 's', html: 'h', text: 't' }, fetcher)).toBe(true);
    expect(fetcher.mock.calls[0][0]).toBe('https://api.resend.com/emails');
    expect(await sendTelegram({ TELEGRAM_BOT_TOKEN: 't' }, '12345', 'hola', fetcher)).toBe(true);
    expect(await sendTelegram({ TELEGRAM_BOT_TOKEN: 't' }, 'no-es-chat', 'hola', fetcher)).toBe(false);
    expect(await sendEmail({}, 'a@b.test', { subject: 's', html: 'h', text: 't' }, fetcher)).toBe(false);
    expect(await sendTelegram({ TELEGRAM_BOT_TOKEN: 't' }, '1', 'x', vi.fn(async () => { throw new Error('red'); }))).toBe(false);
  });
});

describe('mensajes', () => {
  it('escapa el HTML del nombre y lleva el enlace de confirmación', () => {
    const email = confirmationEmail(product, token, 500000, 560000);
    expect(email.html).toContain('&lt;oferta&gt;');
    expect(email.html).not.toContain('<oferta>');
    expect(email.text).toContain(`/api/alerts/confirm?token=${token}`);
  });
  it('el aviso lleva precio, ficha y baja', () => {
    const alert = { id: 'w', token, product, currentPrice: 499000, targetPrice: 500000, baselinePrice: 560000 };
    expect(priceAlertEmail(alert).text).toContain('/api/alerts/unsubscribe?token=');
    expect(priceAlertEmail(alert).subject).toContain('499.000');
    expect(priceAlertTelegram(alert)).toContain('/product/agrupado-cpu');
  });
});

describe('envío de alertas', () => {
  const env = { SUPABASE_URL: 'https://db.example', SUPABASE_SECRET_KEY: 'secret', RESEND_API_KEY: 'k', TELEGRAM_BOT_TOKEN: 't', TELEGRAM_BOT_USERNAME: 'AlertasHardwareBot' };
  const due = [
    { id: 'a', channel: 'email', destination: 'a@b.test', token, product_id: 'p1', product_name: 'CPU', current_price: '490000', target_price: '500000', baseline_price: '560000' },
    { id: 'b', channel: 'telegram', destination: '123', token, product_id: 'p2', product_name: 'GPU', current_price: 800000, target_price: null, baseline_price: 900000 },
    { id: 'c', channel: 'telegram', destination: '456', token, product_id: 'p3', product_name: 'RAM', current_price: 50000, target_price: 60000, baseline_price: null },
  ];

  it('avisa y marca sólo lo que el canal entregó', async () => {
    const fetcher = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const value = String(url);
      if (value.endsWith('/rpc/price_watches_due')) return Response.json(due);
      if (value.includes('/getWebhookInfo')) return Response.json({ result: { url: 'https://www.comparador-hardware.com.ar/api/telegram/webhook' } });
      if (value.includes('api.telegram.org')) return new Response('{}', { status: JSON.parse(String(init?.body)).chat_id === '456' ? 403 : 200 });
      return new Response(null, { status: value.includes('price_watches?id=eq.') ? 204 : 200 });
    });
    await expect(runPriceAlerts(env, fetcher)).resolves.toEqual({ sent: 2, failed: 1, webhook: 'skipped' });
    const marked = fetcher.mock.calls.filter(([url]) => String(url).includes('price_watches?id=eq.')).map(([url]) => String(url));
    expect(marked).toEqual(['https://db.example/rest/v1/price_watches?id=eq.a', 'https://db.example/rest/v1/price_watches?id=eq.b']);
  });

  it('sin canales activos no lee la base', async () => {
    const fetcher = vi.fn();
    await expect(runPriceAlerts({ SUPABASE_URL: 'https://db.example', SUPABASE_SECRET_KEY: 's' }, fetcher)).resolves.toMatchObject({ skipped: 'no-channels' });
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('webhook del bot', () => {
  const env = { TELEGRAM_BOT_TOKEN: 't', TELEGRAM_WEBHOOK_SECRET: 'secreto', TELEGRAM_BOT_USERNAME: 'AlertasHardwareBot' };
  const siteHook = 'https://www.comparador-hardware.com.ar/api/telegram/webhook';
  const telegram = (webhookUrl: string, username = 'AlertasHardwareBot') => vi.fn<typeof fetch>(async (url) => {
    const value = String(url);
    if (value.endsWith('/getMe')) return Response.json({ result: { username } });
    if (value.endsWith('/getWebhookInfo')) {
      return Response.json({ result: { url: webhookUrl, pending_update_count: 2, last_error_date: 1764700000, last_error_message: 'Wrong response from the webhook: 401 Unauthorized' } });
    }
    return Response.json({ ok: true });
  });
  const calledSetWebhook = (fetcher: ReturnType<typeof telegram>) => fetcher.mock.calls.find(([url]) => String(url).endsWith('/setWebhook'));

  it('lo registra con el secreto si no apunta al sitio, y no hace nada si ya está', async () => {
    const unset = telegram('');
    await expect(ensureTelegramWebhook(env, unset)).resolves.toBe('set');
    expect(JSON.parse(String(calledSetWebhook(unset)?.[1]?.body))).toMatchObject({ url: siteHook, secret_token: 'secreto' });
    const ready = telegram(siteHook);
    await expect(ensureTelegramWebhook(env, ready)).resolves.toBe('ok');
    expect(calledSetWebhook(ready)).toBeUndefined();
    await expect(ensureTelegramWebhook({ TELEGRAM_BOT_TOKEN: 't' }, vi.fn())).resolves.toBe('skipped');
  });

  it('no toca nada si el token es de otro bot', async () => {
    const other = telegram('https://otro.example/hook', 'OtroBot');
    await expect(ensureTelegramWebhook(env, other)).resolves.toBe('mismatch');
    expect(other.mock.calls.map(([url]) => String(url))).toEqual(['https://api.telegram.org/bott/getMe']);
    await expect(telegramStatus(env, other)).resolves.toMatchObject({ bot: 'OtroBot', matchesUsername: false, webhook: null });
  });

  it('el diagnóstico informa el webhook y nunca el secreto', async () => {
    const status = await telegramStatus(env, telegram(siteHook));
    expect(status).toMatchObject({ bot: 'AlertasHardwareBot', matchesUsername: true, webhook: { url: siteHook, pendingUpdates: 2, lastError: expect.stringContaining('401') } });
    expect(JSON.stringify(status)).not.toContain('secreto');
  });
});
