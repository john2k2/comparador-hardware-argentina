/**
 * "Precio más bajo en 30/90 días" de una ficha (29/11/2026).
 *
 * Las filas llegan de product_price_history: con stock, de publicaciones que la ficha acepta como
 * comparables y de los últimos 90 días. Un mínimo cuenta sólo si la misma publicación lo mostró en
 * al menos dos observaciones: un precio mal leído una vez no se presenta como "el más bajo".
 */
export type PriceHistoryRow = { storeId: string; offerUrl: string; price: number; recordedAt: string };
export type PriceHistoryLow = { price: number; storeId: string; recordedAt: string };
export type PriceHistorySummary = {
  low30: PriceHistoryLow | null;
  low90: PriceHistoryLow | null;
  /** Observación más antigua de la ventana de 90 días (ISO). */
  oldest: string;
  observations: number;
  stores: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;
/** Menos historia que esto no alcanza para hablar de "los últimos 30 días". */
export const PRICE_HISTORY_MIN_SPAN_DAYS = 14;
const MIN_REPEATS = 2;

function confirmedLow(rows: Array<PriceHistoryRow & { time: number }>): PriceHistoryLow | null {
  const groups = new Map<string, { count: number; latest: PriceHistoryRow & { time: number } }>();
  for (const row of rows) {
    const key = `${row.storeId}\u0000${row.offerUrl}\u0000${Math.round(row.price)}`;
    const group = groups.get(key);
    if (!group) groups.set(key, { count: 1, latest: row });
    else {
      group.count++;
      if (row.time > group.latest.time) group.latest = row;
    }
  }
  let best: PriceHistoryLow | null = null;
  for (const { count, latest } of groups.values()) {
    if (count < MIN_REPEATS) continue;
    if (!best || latest.price < best.price || (latest.price === best.price && latest.recordedAt > best.recordedAt))
      best = { price: latest.price, storeId: latest.storeId, recordedAt: latest.recordedAt };
  }
  return best;
}

export function summarizePriceHistory(rows: readonly PriceHistoryRow[], nowMs: number): PriceHistorySummary | null {
  const valid = rows
    .map((row) => ({ ...row, time: Date.parse(row.recordedAt) }))
    .filter((row) => Number.isFinite(row.price) && row.price > 0 && Number.isFinite(row.time)
      && row.time <= nowMs + 60_000 && row.time > nowMs - 90 * DAY_MS);
  if (!valid.length) return null;
  const oldestTime = Math.min(...valid.map((row) => row.time));
  if (nowMs - oldestTime < PRICE_HISTORY_MIN_SPAN_DAYS * DAY_MS) return null;
  const low90 = confirmedLow(valid);
  if (!low90) return null;
  return {
    low30: confirmedLow(valid.filter((row) => row.time > nowMs - 30 * DAY_MS)),
    low90,
    oldest: new Date(oldestTime).toISOString(),
    observations: valid.length,
    stores: new Set(valid.map((row) => row.storeId)).size,
  };
}

/** Diferencia del precio de hoy contra el mínimo de 90 días, en puntos enteros (0 = es el mínimo). */
export function percentAboveLow(current: number, low: number): number {
  if (!(current > 0) || !(low > 0) || current <= low) return 0;
  return Math.round(((current - low) / low) * 100);
}
