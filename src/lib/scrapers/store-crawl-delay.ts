/**
 * Espera mínima entre solicitudes a una misma tienda cuando su robots.txt la pide (Crawl-delay).
 * Constatado el 28/11/2026 en el robots.txt de cada tienda. Se suma a nuestras propias esperas:
 * nunca las acorta.
 */
export const STORE_CRAWL_DELAY_MS: Readonly<Record<string, number>> = {
  black: 5000,
  crosshair: 5000,
  netgaming: 5000,
  bracatech: 5000,
};

export function storeSpacingMs(storeId: string, baseMs: number): number {
  return Math.max(baseMs, STORE_CRAWL_DELAY_MS[storeId] ?? 0);
}
