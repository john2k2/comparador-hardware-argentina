import 'server-only';
import { randomUUID } from 'node:crypto';
import { getServerSupabaseServiceClient } from '@/lib/server/supabase-server';
import { fetchWooCommerceKnownOffer } from '@/lib/scrapers/woocommerce-shared';
import { fetchKnownProductDetail } from '@/lib/scrapers/known-product-detail';
import { stores as STATIC_STORES } from '@/lib/scrapers/static-data';
import { QLOUD_INVENTORY_STORES } from '@/lib/scrapers/source-inventory';
import { storeSpacingMs } from '@/lib/scrapers/store-crawl-delay';
import { listingReference, sameListing } from '@/lib/scrapers/listing-reference';
import { resolveHardwareCategoryForProduct } from './hardware-categories';
import { hasExplicitIdentityConflict } from '@/lib/quality/offer-identity';
import { persistProductsSnapshot } from '@/lib/persistence/product-catalog';
import type { Product } from '@/lib/types';
type DetailTarget = { store_id: string; source_id: string; url: string; title: string };
/** Inventarios que sólo acreditan presencia: precio y stock salen de la ficha visible. */
export const INVENTORY_DETAIL_STORES: ReadonlySet<string> = new Set(['katech', ...QLOUD_INVENTORY_STORES]);
const DETAIL_SPACING_MS = 2000;

async function fetchInventoryDetail(target: DetailTarget, signal: AbortSignal): Promise<Product | null> {
  const category = resolveHardwareCategoryForProduct(target.title);
  if (target.store_id === 'katech') return fetchWooCommerceKnownOffer(target.store_id, target.url, category, signal);
  const store = STATIC_STORES.find(item => item.id === target.store_id);
  return store ? fetchKnownProductDetail(target.url, { id: store.id, name: store.name, baseUrl: store.url }, category, signal) : null;
}

export function acceptInventoryDetail(target: DetailTarget, product: Product | null, started: number): Product | null {
  if (!product || !INVENTORY_DETAIL_STORES.has(target.store_id) || !/^\d+$/.test(target.source_id)) return null;
  const price = product.prices[0], observedAt = new Date(price?.lastUpdated).getTime();
  if (!price || price.storeId !== target.store_id || !sameListing(target.store_id, target.url, price.url)
    || (product.specs.SourceListingId !== undefined && product.specs.SourceListingId !== target.source_id)
    || !Number.isFinite(price.price) || price.price <= 0 || !Number.isFinite(observedAt) || observedAt < started || observedAt > Date.now() + 60000
    || hasExplicitIdentityConflict({ name: target.title, category: resolveHardwareCategoryForProduct(target.title), offerText: product.name })) return null;
  const reference = listingReference(target.store_id, target.url);
  if (!reference) return null;
  return { ...product, id: `${target.store_id}-api-${target.source_id}`, specs: { ...product.specs, SourceListingId: target.source_id },
    prices: [{ ...price, url: target.url, priceCondition: price.priceCondition ?? 'unspecified', sourceIdentity: { listingRef: reference, sourceId: target.source_id, title: product.name.slice(0, 400),
      ...(product.specs.SKU ? { storeSku: product.specs.SKU } : {}) } }] };
}

export const INVENTORY_DETAIL_MAX_MS = 3 * 60000;
/** Tandas de la cola de fichas: cada una se procesa con un carril por tienda, en paralelo. */
const DETAIL_CLAIM_LIMIT = 48;
const DETAIL_MAX_ROUNDS = 12;
/** No pedir otra tanda si no queda tiempo para leer al menos unas fichas. */
const DETAIL_MIN_ROUND_MS = 15_000;

export async function runInventoryDetailDiscovery(options: { maxRunMs?: number } = {}) {
  if (process.env.CATALOG_REQUESTED_RUNNER !== '1') throw new Error('REFRESH_RUNNER_REQUIRED');
  const client = getServerSupabaseServiceClient();
  if (!client) throw new Error('REFRESH_DATABASE_UNAVAILABLE');
  const token = randomUUID(), started = Date.now(), budget = Math.max(1, Math.min(INVENTORY_DETAIL_MAX_MS, options.maxRunMs ?? INVENTORY_DETAIL_MAX_MS));
  const signal = AbortSignal.timeout(budget);
  let attempted = 0, imported = 0, failures = 0, rounds = 0;
  const lastRequest = new Map<string, number>();

  // Una tienda es un carril serial con su espera (2 s o su Crawl-delay); tiendas distintas van en paralelo.
  async function runStore(targets: DetailTarget[]) {
    for (const target of targets) {
      if (signal.aborted) return;
      const wait = (lastRequest.get(target.store_id) ?? 0) + storeSpacingMs(target.store_id, DETAIL_SPACING_MS) - Date.now();
      if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
      if (signal.aborted) return;
      lastRequest.set(target.store_id, Date.now());
      let saved: Product | null = null;
      try {
        const detail = await fetchInventoryDetail(target, signal);
        const accepted = acceptInventoryDetail(target, detail, started);
        if (accepted) { await persistProductsSnapshot([accepted], { requirePersistence: true }); saved = accepted; }
      } catch { /* Una ficha fallida conserva presencia; no fabrica precio ni stock. */ }
      const complete = () => client!.rpc('finish_catalog_inventory_detail', { p_store_id: target.store_id, p_source_id: target.source_id, p_token: token, p_product_id: saved?.id ?? null });
      let finished = await complete();
      for (let retry = 0; finished.error && retry < 2; retry++) {
        await new Promise(resolve => setTimeout(resolve, 300 * (retry + 1))); finished = await complete();
      }
      if (finished.error || finished.data !== true) throw new Error('REFRESH_DETAIL_FINISH_FAILED');
      attempted++; if (saved) imported++; else failures++;
    }
  }

  try {
    while (rounds < DETAIL_MAX_ROUNDS && !signal.aborted && budget - (Date.now() - started) >= DETAIL_MIN_ROUND_MS) {
      const claimed = await client.rpc('claim_catalog_inventory_details', { p_token: token, p_limit: DETAIL_CLAIM_LIMIT });
      if (claimed.error) return rounds ? { status: 'failed', code: 'REFRESH_DETAIL_CLAIM_FAILED', attempted, imported, failures, rounds }
        : { status: 'failed', code: 'REFRESH_DETAIL_CLAIM_FAILED', attempted: 0, imported: 0 };
      const targets = (claimed.data ?? []) as DetailTarget[];
      if (!targets.length) break;
      rounds++;
      const byStore = new Map<string, DetailTarget[]>();
      for (const target of targets) byStore.set(target.store_id, [...(byStore.get(target.store_id) ?? []), target]);
      await Promise.all([...byStore.values()].map(runStore));
    }
    return { status: signal.aborted ? 'deadline' : 'completed', attempted, imported, failures, rounds };
  } catch {
    return { status: 'failed', code: 'REFRESH_DETAIL_INTERRUPTED', attempted, imported, failures, rounds };
  } finally {
    // Las fichas reclamadas y no leídas vuelven a la cola sin contar como intento.
    const released = await client.from('catalog_inventory_listings').update({ detail_lease_token: null, detail_leased_until: null }).eq('detail_lease_token', token);
    if (released.error) throw new Error('REFRESH_DETAIL_RELEASE_FAILED');
  }
}
