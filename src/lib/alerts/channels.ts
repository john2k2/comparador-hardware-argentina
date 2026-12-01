// Canales de envío de alertas. Cada uno se activa sólo si su clave está cargada como secreto.
export type AlertEnv = {
  RESEND_API_KEY?: string;
  ALERTS_EMAIL_FROM?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_BOT_USERNAME?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
};

export const DEFAULT_ALERTS_FROM = 'Comparador Hardware Argentina <alertas@comparador-hardware.com.ar>';

export function alertEnvFromProcess(): AlertEnv {
  return {
    RESEND_API_KEY: process.env.RESEND_API_KEY, ALERTS_EMAIL_FROM: process.env.ALERTS_EMAIL_FROM,
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME: process.env.TELEGRAM_BOT_USERNAME,
    TELEGRAM_WEBHOOK_SECRET: process.env.TELEGRAM_WEBHOOK_SECRET,
  };
}

export function enabledChannels(env: AlertEnv) {
  const username = env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, '');
  return {
    email: Boolean(env.RESEND_API_KEY?.trim()),
    telegram: Boolean(env.TELEGRAM_BOT_TOKEN?.trim() && username && /^[A-Za-z0-9_]{5,32}$/.test(username)),
    telegramUsername: username && /^[A-Za-z0-9_]{5,32}$/.test(username) ? username : null,
  };
}

/** Envía un email con Resend. true si la API lo aceptó. Nunca registra la clave ni la respuesta. */
export async function sendEmail(env: AlertEnv, to: string, message: { subject: string; html: string; text: string }, fetcher: typeof fetch = fetch): Promise<boolean> {
  const key = env.RESEND_API_KEY?.trim();
  if (!key) return false;
  try {
    const response = await fetcher('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.ALERTS_EMAIL_FROM?.trim() || DEFAULT_ALERTS_FROM, to: [to], ...message }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** Envía un mensaje de Telegram. true si el bot lo entregó. */
export async function sendTelegram(env: AlertEnv, chatId: string, text: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token || !/^-?\d{1,20}$/.test(chatId)) return false;
  try {
    const response = await fetcher(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', signal: AbortSignal.timeout(8000), headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 4000), disable_web_page_preview: false }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
