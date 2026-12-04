// Envío de alertas de precio (01/12/2026). Corre en el cron horario del Worker (custom-worker.mjs):
// lee las suscripciones que deben avisar (price_watches_due) y manda email o Telegram. Sólo marca
// como avisada una suscripción si el canal confirmó el envío.
import { logger } from '@/lib/logger';
import { enabledChannels, sendEmail, sendTelegram, type AlertEnv } from './channels';
import { priceAlertEmail, priceAlertTelegram, type DueAlert } from './messages';
import { SITE_URL } from '@/lib/site-config';

export type NotifierEnv = AlertEnv & { SUPABASE_URL?: string; SUPABASE_SECRET_KEY?: string };
type DueRow = { id: string; channel: 'email' | 'telegram'; destination: string; token: string; product_id: string; product_name: string;
  current_price: number | string; target_price: number | string | null; baseline_price: number | string | null };

const MAX_PER_RUN = 60;
const toNumber = (value: number | string | null) => value === null ? null : Number(value);

export const TELEGRAM_WEBHOOK_URL = `${SITE_URL}/api/telegram/webhook`;

/** Usuario del bot dueño del token (getMe). null si el token no es válido o Telegram no responde. */
async function telegramBotUsername(token: string, fetcher: typeof fetch): Promise<string | null> {
  const me = await fetcher(`https://api.telegram.org/bot${token}/getMe`, { signal: AbortSignal.timeout(8000) });
  if (!me.ok) return null;
  return ((await me.json()) as { result?: { username?: string } }).result?.username ?? null;
}

/**
 * Registra el webhook del bot si no apunta al sitio. Idempotente: así nadie maneja el token a mano.
 * Antes confirma con getMe que el token es del bot configurado: un token de otro bot pegado por error
 * no debe redirigir el webhook de ese otro bot hacia este sitio ('mismatch').
 */
export async function ensureTelegramWebhook(env: NotifierEnv, fetcher: typeof fetch = fetch): Promise<'ok' | 'set' | 'skipped' | 'failed' | 'mismatch'> {
  const token = env.TELEGRAM_BOT_TOKEN?.trim(), secret = env.TELEGRAM_WEBHOOK_SECRET?.trim();
  const expected = enabledChannels(env).telegramUsername;
  if (!token || !secret || !expected) return 'skipped';
  const url = TELEGRAM_WEBHOOK_URL;
  try {
    const username = await telegramBotUsername(token, fetcher);
    if (!username) return 'failed';
    if (username.toLowerCase() !== expected.toLowerCase()) return 'mismatch';
    const info = await fetcher(`https://api.telegram.org/bot${token}/getWebhookInfo`, { signal: AbortSignal.timeout(8000) });
    const current = info.ok ? ((await info.json()) as { result?: { url?: string } }).result?.url : undefined;
    if (current === url) return 'ok';
    const set = await fetcher(`https://api.telegram.org/bot${token}/setWebhook`, {
      method: 'POST', signal: AbortSignal.timeout(8000), headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, secret_token: secret, allowed_updates: ['message'] }),
    });
    return set.ok ? 'set' : 'failed';
  } catch {
    return 'failed';
  }
}

export type TelegramStatus = {
  configured: { token: boolean; webhookSecret: boolean; username: string | null };
  bot: string | null;
  matchesUsername: boolean;
  webhook: { url: string | null; expectedUrl: string; pendingUpdates: number | null; lastErrorAt: string | null; lastError: string | null } | null;
};

/** Diagnóstico para el panel admin. Nunca devuelve el token ni el secreto del webhook. */
export async function telegramStatus(env: NotifierEnv, fetcher: typeof fetch = fetch): Promise<TelegramStatus> {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  const expected = enabledChannels(env).telegramUsername;
  const status: TelegramStatus = {
    configured: { token: Boolean(token), webhookSecret: Boolean(env.TELEGRAM_WEBHOOK_SECRET?.trim()), username: expected },
    bot: null, matchesUsername: false, webhook: null,
  };
  if (!token) return status;
  try {
    status.bot = await telegramBotUsername(token, fetcher);
    status.matchesUsername = Boolean(status.bot && expected && status.bot.toLowerCase() === expected.toLowerCase());
    // Sólo se lee el webhook del bot configurado: si el token es de otro bot, no se toca nada suyo.
    if (!status.matchesUsername) return status;
    const info = await fetcher(`https://api.telegram.org/bot${token}/getWebhookInfo`, { signal: AbortSignal.timeout(8000) });
    if (!info.ok) return status;
    const result = ((await info.json()) as { result?: { url?: string; pending_update_count?: number; last_error_date?: number; last_error_message?: string } }).result ?? {};
    status.webhook = {
      url: result.url || null, expectedUrl: TELEGRAM_WEBHOOK_URL,
      pendingUpdates: typeof result.pending_update_count === 'number' ? result.pending_update_count : null,
      lastErrorAt: result.last_error_date ? new Date(result.last_error_date * 1000).toISOString() : null,
      lastError: result.last_error_message ?? null,
    };
  } catch {
    // Telegram caído: el diagnóstico devuelve lo que llegó a saber.
  }
  return status;
}

export async function runPriceAlerts(env: NotifierEnv, fetcher: typeof fetch = fetch): Promise<{ sent: number; failed: number; skipped?: string; webhook?: string }> {
  const channels = enabledChannels(env);
  if (!channels.email && !channels.telegram) return { sent: 0, failed: 0, skipped: 'no-channels' };
  const webhook = channels.telegram ? await ensureTelegramWebhook(env, fetcher) : undefined;
  const database = env.SUPABASE_URL?.trim(), secret = env.SUPABASE_SECRET_KEY?.trim();
  if (!database || !secret) return { sent: 0, failed: 0, skipped: 'no-database' };
  const headers = { apikey: secret, Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' };
  const due = await fetcher(new URL('/rest/v1/rpc/price_watches_due', database), {
    method: 'POST', headers, body: JSON.stringify({ p_limit: MAX_PER_RUN }), signal: AbortSignal.timeout(10_000),
  });
  if (!due.ok) throw new Error('PRICE_ALERTS_READ_FAILED');
  const rows = (await due.json()) as DueRow[];
  let sent = 0, failed = 0;
  for (const row of Array.isArray(rows) ? rows : []) {
    const alert: DueAlert = { id: row.id, token: row.token, product: { id: row.product_id, name: row.product_name },
      currentPrice: Number(row.current_price), targetPrice: toNumber(row.target_price), baselinePrice: toNumber(row.baseline_price) };
    const delivered = row.channel === 'email'
      ? channels.email && await sendEmail(env, row.destination, priceAlertEmail(alert), fetcher)
      : channels.telegram && await sendTelegram(env, row.destination, priceAlertTelegram(alert), fetcher);
    if (!delivered) { failed++; continue; }
    const marked = await fetcher(new URL(`/rest/v1/price_watches?id=eq.${encodeURIComponent(row.id)}`, database), {
      method: 'PATCH', headers: { ...headers, Prefer: 'return=minimal' }, signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ last_notified_at: new Date().toISOString(), last_notified_price: alert.currentPrice }),
    });
    if (marked.ok) sent++; else failed++;
  }
  return { sent, failed, ...(webhook ? { webhook } : {}) };
}

export async function observePriceAlerts(env: NotifierEnv, fetcher: typeof fetch = fetch): Promise<void> {
  try {
    logger.info('Price alerts completed', await runPriceAlerts(env, fetcher));
  } catch (error) {
    const code = error instanceof Error && /^PRICE_ALERTS_[A-Z_]+$/.test(error.message) ? error.message : 'PRICE_ALERTS_FAILED';
    logger.error('Price alerts failed', { code });
    throw new Error(code);
  }
}
