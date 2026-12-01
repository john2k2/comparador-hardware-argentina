// Textos de las alertas de precio (email y Telegram). Funciones puras: sin red ni base.
import { formatPriceARS } from '@/lib/price-utils';
import { SITE_NAME, SITE_URL } from '@/lib/site-config';

export type AlertProduct = { id: string; name: string };

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
export const productUrl = (id: string) => `${SITE_URL}/product/${encodeURIComponent(id)}`;
export const alertActionUrl = (action: 'confirm' | 'unsubscribe', token: string) => `${SITE_URL}/api/alerts/${action}?token=${encodeURIComponent(token)}`;

function describeCondition(targetPrice: number | null, baselinePrice: number | null): string {
  if (targetPrice) return `cuando el mejor precio sea de ${formatPriceARS(targetPrice)} o menos`;
  if (baselinePrice) return `cuando baje al menos 5 % de ${formatPriceARS(baselinePrice)}`;
  return 'cuando baje de precio';
}

export function confirmationEmail(product: AlertProduct, token: string, targetPrice: number | null, baselinePrice: number | null) {
  const confirm = alertActionUrl('confirm', token);
  const condition = describeCondition(targetPrice, baselinePrice);
  return {
    subject: `Confirmá tu alerta de precio: ${product.name}`.slice(0, 180),
    text: `Pediste que te avisemos ${condition}:\n${product.name}\n\nConfirmá la alerta con este enlace:\n${confirm}\n\nSi no fuiste vos, ignorá este email: sin confirmar no te escribimos más.\n— ${SITE_NAME}`,
    html: `<p>Pediste que te avisemos ${escapeHtml(condition)}:</p><p><strong>${escapeHtml(product.name)}</strong></p>`
      + `<p><a href="${confirm}">Confirmar la alerta</a></p>`
      + `<p style="color:#666">Si no fuiste vos, ignorá este email: sin confirmar no te escribimos más.<br>— ${escapeHtml(SITE_NAME)}</p>`,
  };
}

export type DueAlert = { id: string; token: string; product: AlertProduct; currentPrice: number; targetPrice: number | null; baselinePrice: number | null };

export function priceAlertEmail(alert: DueAlert) {
  const url = productUrl(alert.product.id), unsubscribe = alertActionUrl('unsubscribe', alert.token);
  const price = formatPriceARS(alert.currentPrice);
  return {
    subject: `Bajó de precio: ${alert.product.name} a ${price}`.slice(0, 180),
    text: `${alert.product.name} está a ${price} (mejor precio entre las tiendas que comparamos).\n\nCompará tiendas: ${url}\n\nConfirmá precio y stock en la tienda antes de comprar.\nDarte de baja de esta alerta: ${unsubscribe}\n— ${SITE_NAME}`,
    html: `<p><strong>${escapeHtml(alert.product.name)}</strong> está a <strong>${escapeHtml(price)}</strong> (mejor precio entre las tiendas que comparamos).</p>`
      + `<p><a href="${url}">Comparar tiendas</a></p>`
      + `<p style="color:#666">Confirmá precio y stock en la tienda antes de comprar.<br><a href="${unsubscribe}">Darme de baja de esta alerta</a></p>`,
  };
}

export function priceAlertTelegram(alert: DueAlert): string {
  return `📉 Bajó de precio\n${alert.product.name}\nMejor precio: ${formatPriceARS(alert.currentPrice)}\n\nCompará tiendas: ${productUrl(alert.product.id)}\n\nConfirmá precio y stock en la tienda. /alertas para ver o borrar tus alertas.`;
}

export function telegramLinkedText(product: AlertProduct, targetPrice: number | null, baselinePrice: number | null): string {
  return `✅ Listo. Te aviso ${describeCondition(targetPrice, baselinePrice)}:\n${product.name}\n\n/alertas para ver tus alertas · /baja para borrarlas todas.`;
}
