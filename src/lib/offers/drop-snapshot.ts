import type { PriceDrop } from './price-drops';
import { CATALOG_OFFER_FRESH_MS, isCatalogOfferFresh } from '@/lib/price-freshness';
import { parseStoreListingUrl, sourceContract } from '@/lib/scrapers/source-contracts';
import { PRICE_DROP_MAX, PRICE_DROP_MIN } from './drop-thresholds';

export const DROP_SCOPE = 'offers';
export const DROP_KEY = DROP_SCOPE + ':canonical-v1';
export const DROP_TTL = 15 * 60_000;
export type DropCardData = Omit<PriceDrop, 'product'> & { product: Pick<PriceDrop['product'], 'id' | 'name' | 'category'> };

type StoredCard = Omit<DropCardData, 'observedAt' | 'lowest30' | 'dropPercent'> & {
  observedAt: number; supportingAt: number; storeId: string;
};

const text = (value: unknown) => typeof value === 'string' && value.trim().length > 0;

export function readDropSnapshot(input: unknown, expiresAt: string, now = Date.now()): DropCardData[] | null {
  return decodeDropSnapshot(input, expiresAt, now)?.drops ?? null;
}

export function decodeDropSnapshot(input: unknown, expiresAt: string, now = Date.now()) {
  const snapshot = input as { generatedAt: number; cards: StoredCard[] } | null;
  if (!snapshot || !Number.isSafeInteger(snapshot.generatedAt) || snapshot.generatedAt > now + 60_000
    || snapshot.generatedAt + DROP_TTL <= now || !(Date.parse(expiresAt) > now)
    || !Array.isArray(snapshot.cards) || snapshot.cards.length > 150) return null;
  let validUntil = Math.min(snapshot.generatedAt + DROP_TTL, Date.parse(expiresAt));
  const result: DropCardData[] = [];
  // Una tienda puede aparecer en decenas de filas. La URL sí se valida en cada una.
  const knownStores = new Set<string>();
  for (const card of snapshot.cards) {
    if (!card || !text(card.product?.id) || !text(card.product.name) || !text(card.product.category)
      || !text(card.storeName) || !text(card.storeId) || !text(card.url)
      || (!knownStores.has(card.storeId) && !sourceContract(card.storeId))
      || !Number.isInteger(card.days) || card.days < 5 || card.days > 30
      || ![card.today, card.typical, card.min30].every(n => Number.isFinite(n) && n > 0)
      || !Number.isSafeInteger(card.observedAt) || !Number.isSafeInteger(card.supportingAt)) return null;
    knownStores.add(card.storeId);
    const listing = parseStoreListingUrl(card.storeId, card.url);
    if (!listing) return null;
    const dropPercent = 1 - card.today / card.typical;
    if (dropPercent < PRICE_DROP_MIN || dropPercent > PRICE_DROP_MAX) return null;
    if (!isCatalogOfferFresh(card.observedAt, now) || !isCatalogOfferFresh(card.supportingAt, now)) continue;
    const { product, today, typical, min30, days, storeName, url } = card;
    validUntil = Math.min(validUntil, Math.min(card.observedAt, card.supportingAt) + CATALOG_OFFER_FRESH_MS);
    result.push({ product, today, typical, min30, days, storeName, url, dropPercent,
      observedAt: new Date(card.observedAt), lowest30: today <= min30 });
  }
  return { drops: result, validUntil };
}
