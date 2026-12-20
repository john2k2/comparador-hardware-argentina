import type { Product } from '@/lib/types';
import { buildOfferPresentation } from '@/lib/product/offer-presentation';

/** Referencia agregada para las publicaciones de la ficha final. */
export type PriceDropRow = { product_id: string; typical: number | string; min30: number | string; days: number; };

export type PriceDrop = {
  product: Product;
  /** Mejor precio comparable actual, recalculado con las reglas de identidad de la ficha. */
  today: number;
  /** Mediana de los mínimos diarios con stock de los 30 días anteriores. */
  typical: number;
  min30: number;
  days: number;
  dropPercent: number;
  observedAt: Date;
  storeName: string;
  url: string;
  /** El precio de hoy es el más bajo de los últimos 30 días. */
  lowest30: boolean;
};

export const PRICE_DROP_MIN = 0.05;
/** Una baja mayor suele ser otra pieza o un precio mal leído: no se publica sin revisión. */
export const PRICE_DROP_MAX = 0.5;

const toNumber = (value: number | string) => typeof value === 'number' ? value : Number(value);

/** Cruza las filas SQL con las fichas y recalcula la baja con las ofertas que la ficha acepta. */
export function buildPriceDrops(rows: readonly PriceDropRow[], products: readonly Product[], limit = 60): PriceDrop[] {
  const byId = new Map(products.map((product) => [product.id, product]));
  const drops: PriceDrop[] = [];
  for (const row of rows) {
    const product = byId.get(row.product_id);
    const typical = toNumber(row.typical), min30 = toNumber(row.min30);
    if (!product || !Number.isFinite(typical) || typical <= 0 || !Number.isFinite(min30) || min30 <= 0 || !Number.isInteger(row.days) || row.days < 5 || row.days > 30) continue;
    const { bestOffer: best } = buildOfferPresentation(product, product.prices);
    if (!best || !(best.price > 0)) continue;
    const dropPercent = 1 - best.price / typical;
    if (dropPercent < PRICE_DROP_MIN || dropPercent > PRICE_DROP_MAX) continue;
    drops.push({ product, today: best.price, typical, min30, days: row.days, dropPercent,
      observedAt: best.lastUpdated, storeName: best.storeName || best.storeId, url: best.url, lowest30: best.price <= min30 });
  }
  return drops.sort((a, b) => b.dropPercent - a.dropPercent || a.product.id.localeCompare(b.product.id)).slice(0, limit);
}
