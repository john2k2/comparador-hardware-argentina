import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { checkRateLimit, getRequestIp } from '@/lib/server/rate-limit';
import { SITE_URL } from '@/lib/site-config';
import { formatPriceARS } from '@/lib/price-utils';
import { alertEnvFromProcess, enabledChannels, sendEmail, sendTelegram } from './channels';
import { confirmationEmail, telegramLinkedText } from './messages';
import { confirmWatch, deleteTelegramChat, deleteWatch, linkTelegramWatch, listTelegramWatches, readAlertProduct, upsertWatch } from './store';

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>()[\]\\,;:"]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

export function handleAlertConfig(): Response {
  const channels = enabledChannels(alertEnvFromProcess());
  return json({ email: channels.email, telegram: channels.telegram });
}

/** POST /api/alerts — { productId, channel: 'email'|'telegram', email?, targetPrice? } */
export async function handleCreateAlert(request: NextRequest): Promise<Response> {
  const env = alertEnvFromProcess(), channels = enabledChannels(env);
  const limit = await checkRateLimit(`alerts:${getRequestIp(request)}`, { limit: 8, windowMs: 3_600_000 }, { fallback: 'deny' });
  if (!limit.allowed) return json({ error: 'Probá de nuevo en un rato.' }, 429);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return json({ error: 'Pedido inválido.' }, 400); }
  const productId = typeof body.productId === 'string' ? body.productId.trim() : '';
  const channel = body.channel === 'email' || body.channel === 'telegram' ? body.channel : null;
  const rawTarget = body.targetPrice === null || body.targetPrice === undefined || body.targetPrice === '' ? null : Number(body.targetPrice);
  if (!productId || productId.length > 300 || !channel) return json({ error: 'Pedido inválido.' }, 400);
  if (rawTarget !== null && !(Number.isFinite(rawTarget) && rawTarget > 0 && rawTarget < 100_000_000)) return json({ error: 'El precio objetivo no es válido.' }, 400);
  if (!channels[channel]) return json({ error: 'Ese canal todavía no está disponible.' }, 503);
  const product = await readAlertProduct(productId).catch(() => null);
  if (!product) return json({ error: 'No encontramos ese producto.' }, 404);
  const targetPrice = rawTarget === null ? null : Math.round(rawTarget);
  if (targetPrice === null && product.currentPrice === null) return json({ error: 'Este producto no tiene precio actual: elegí un precio objetivo.' }, 400);

  if (channel === 'email') {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (email.length > 254 || !EMAIL.test(email)) return json({ error: 'Revisá el email.' }, 400);
    try {
      const watch = await upsertWatch({ productId, channel, destination: email, targetPrice, baselinePrice: product.currentPrice });
      if (!watch.confirmed_at) await sendEmail(env, email, confirmationEmail(product, watch.token, targetPrice, product.currentPrice));
    } catch {
      return json({ error: 'No pudimos guardar la alerta. Probá de nuevo.' }, 503);
    }
    // Misma respuesta exista o no la suscripción: no revela qué emails ya estaban anotados.
    return json({ status: 'check-email' }, 202);
  }
  try {
    const watch = await upsertWatch({ productId, channel, destination: null, targetPrice, baselinePrice: product.currentPrice });
    return json({ status: 'open-telegram', telegramUrl: `https://t.me/${channels.telegramUsername}?start=${watch.token}` }, 201);
  } catch {
    return json({ error: 'No pudimos guardar la alerta. Probá de nuevo.' }, 503);
  }
}

/** GET /api/alerts/confirm?token= — enlace del email de confirmación. */
export async function handleConfirmAlert(request: NextRequest): Promise<Response> {
  const token = request.nextUrl.searchParams.get('token') ?? '';
  const ok = TOKEN.test(token) && Boolean(await confirmWatch(token).catch(() => null));
  return NextResponse.redirect(new URL(`/alertas?estado=${ok ? 'confirmada' : 'invalida'}`, SITE_URL), 303);
}

/** GET muestra la página de baja (un escáner de emails no da de baja a nadie); POST la confirma. */
export async function handleUnsubscribeAlert(request: NextRequest): Promise<Response> {
  const token = (request.method === 'POST'
    ? String((await request.formData().catch(() => null))?.get('token') ?? '')
    : request.nextUrl.searchParams.get('token')) ?? '';
  if (!TOKEN.test(token)) return NextResponse.redirect(new URL('/alertas?estado=invalida', SITE_URL), 303);
  if (request.method !== 'POST') return NextResponse.redirect(new URL(`/alertas?baja=${token}`, SITE_URL), 303);
  const ok = await deleteWatch(token).catch(() => false);
  return NextResponse.redirect(new URL(`/alertas?estado=${ok ? 'baja' : 'invalida'}`, SITE_URL), 303);
}

type TelegramUpdate = { message?: { text?: string; chat?: { id?: number | string; type?: string } } };

/** POST /api/telegram/webhook — mensajes del bot. Siempre 200 para que Telegram no reintente. */
export async function handleTelegramWebhook(request: NextRequest): Promise<Response> {
  const env = alertEnvFromProcess();
  const secret = env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!secret || request.headers.get('x-telegram-bot-api-secret-token') !== secret) return new Response(null, { status: 401 });
  const update = (await request.json().catch(() => ({}))) as TelegramUpdate;
  const chatId = update.message?.chat?.id === undefined ? '' : String(update.message.chat.id);
  const text = (update.message?.text ?? '').trim();
  if (!/^-?\d{1,20}$/.test(chatId) || update.message?.chat?.type !== 'private') return new Response(null, { status: 200 });
  const reply = (message: string) => sendTelegram(env, chatId, message);
  try {
    const start = text.match(/^\/start(?:\s+([0-9a-f-]{36}))?$/i);
    if (start?.[1] && TOKEN.test(start[1])) {
      const watch = await linkTelegramWatch(start[1], chatId);
      const product = watch ? await readAlertProduct(watch.product_id) : null;
      await reply(watch && product ? telegramLinkedText(product, watch.target_price, watch.baseline_price)
        : 'Ese enlace ya no es válido. Volvé a pedir la alerta desde la ficha del producto.');
    } else if (/^\/alertas\b/i.test(text)) {
      const watches = await listTelegramWatches(chatId);
      await reply(watches.length
        ? `Tus alertas:\n${watches.map((watch) => `• ${watch.name}${watch.target_price ? ` (≤ ${formatPriceARS(watch.target_price)})` : ''}`).join('\n')}\n\n/baja para borrarlas todas.`
        : `No tenés alertas. Pedilas desde la ficha de un producto en ${SITE_URL}`);
    } else if (/^\/(baja|stop)\b/i.test(text)) {
      const removed = await deleteTelegramChat(chatId);
      await reply(removed ? `Listo, borré tus ${removed} alertas.` : 'No tenías alertas.');
    } else {
      await reply(`Hola 👋 Te aviso cuando baja el precio de los componentes que elijas.\nPedí una alerta desde la ficha de un producto en ${SITE_URL}\n\n/alertas ver tus alertas · /baja borrarlas`);
    }
  } catch {
    // Un fallo de base no debe hacer que Telegram reintente sin fin.
  }
  return new Response(null, { status: 200 });
}
