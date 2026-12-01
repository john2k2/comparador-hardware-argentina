import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const store = vi.hoisted(() => ({
  readAlertProduct: vi.fn(), upsertWatch: vi.fn(), confirmWatch: vi.fn(), deleteWatch: vi.fn(),
  linkTelegramWatch: vi.fn(), listTelegramWatches: vi.fn(), deleteTelegramChat: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('./store', () => store);
vi.mock('@/lib/server/rate-limit', () => ({ checkRateLimit: vi.fn(async () => ({ allowed: true })), getRequestIp: () => '1.2.3.4' }));

import { handleCreateAlert, handleTelegramWebhook } from './handlers';

const token = '11111111-2222-3333-4444-555555555555';
const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  new NextRequest(url, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...headers } });

beforeEach(() => {
  vi.stubEnv('RESEND_API_KEY', 'resend-test');
  vi.stubEnv('TELEGRAM_BOT_TOKEN', 'bot-test');
  vi.stubEnv('TELEGRAM_BOT_USERNAME', 'AlertasHardwareBot');
  vi.stubEnv('TELEGRAM_WEBHOOK_SECRET', 'webhook-secret');
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
  store.readAlertProduct.mockResolvedValue({ id: 'p1', name: 'Ryzen 7 7700X', currentPrice: 560000 });
  store.upsertWatch.mockResolvedValue({ id: 'w', token, confirmed_at: null });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe('crear alerta', () => {
  it('email: guarda sin confirmar, manda confirmación y responde igual exista o no', async () => {
    const response = await handleCreateAlert(post('https://x.test/api/alerts', { productId: 'p1', channel: 'email', email: 'Yo@Example.TEST', targetPrice: 500000 }));
    expect(response.status).toBe(202);
    expect(store.upsertWatch).toHaveBeenCalledWith(expect.objectContaining({ destination: 'yo@example.test', targetPrice: 500000, baselinePrice: 560000 }));
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('https://api.resend.com/emails');
  });

  it('telegram: devuelve el enlace al bot con el token', async () => {
    const response = await handleCreateAlert(post('https://x.test/api/alerts', { productId: 'p1', channel: 'telegram' }));
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({ telegramUrl: `https://t.me/AlertasHardwareBot?start=${token}` });
  });

  it('rechaza email inválido, objetivo inválido, producto inexistente y canal apagado', async () => {
    expect((await handleCreateAlert(post('https://x.test/api/alerts', { productId: 'p1', channel: 'email', email: 'no-es-email' }))).status).toBe(400);
    expect((await handleCreateAlert(post('https://x.test/api/alerts', { productId: 'p1', channel: 'telegram', targetPrice: -3 }))).status).toBe(400);
    store.readAlertProduct.mockResolvedValueOnce(null);
    expect((await handleCreateAlert(post('https://x.test/api/alerts', { productId: 'nada', channel: 'telegram' }))).status).toBe(404);
    vi.stubEnv('RESEND_API_KEY', '');
    expect((await handleCreateAlert(post('https://x.test/api/alerts', { productId: 'p1', channel: 'email', email: 'a@b.test' }))).status).toBe(503);
  });
});

describe('webhook de Telegram', () => {
  const message = (text: string) => ({ message: { text, chat: { id: 987, type: 'private' } } });

  it('exige el secreto del webhook', async () => {
    expect((await handleTelegramWebhook(post('https://x.test/api/telegram/webhook', message('/start')))).status).toBe(401);
    expect(store.linkTelegramWatch).not.toHaveBeenCalled();
  });

  it('/start <token> vincula el chat y confirma por mensaje', async () => {
    store.linkTelegramWatch.mockResolvedValue({ product_id: 'p1', target_price: 500000, baseline_price: 560000 });
    const response = await handleTelegramWebhook(post('https://x.test/api/telegram/webhook', message(`/start ${token}`), { 'x-telegram-bot-api-secret-token': 'webhook-secret' }));
    expect(response.status).toBe(200);
    expect(store.linkTelegramWatch).toHaveBeenCalledWith(token, '987');
    const sent = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body));
    expect(sent).toMatchObject({ chat_id: '987' });
    expect(sent.text).toContain('Ryzen 7 7700X');
  });

  it('/baja borra las alertas del chat', async () => {
    store.deleteTelegramChat.mockResolvedValue(2);
    await handleTelegramWebhook(post('https://x.test/api/telegram/webhook', message('/baja'), { 'x-telegram-bot-api-secret-token': 'webhook-secret' }));
    expect(store.deleteTelegramChat).toHaveBeenCalledWith('987');
  });
});
