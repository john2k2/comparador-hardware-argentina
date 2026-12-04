import { sourceFetch, SourceHttpError } from './source-http';
import { WOOCOMMERCE_STORES } from './woocommerce-shared';
import { parseWooStoreKnownProducts, verifyWooStoreProducts, WOO_BATCH_STORES } from './woocommerce-known-batch';
import { fetchCompraGamerCatalogProducts } from './compragamer';
import { getCompraGamerCatalog } from './compragamer-catalog';
import { buildCompraGamerProductUrl } from './compragamer-mapper';
import { listingReference } from './listing-reference';
import { resolveHardwareCategoryForProduct } from '@/lib/catalog/hardware-categories';
import { stores as STATIC_STORES } from './static-data';
import { fetchDiamondCatalogProducts } from './diamond';
import { storeSpacingMs } from './store-crawl-delay';
import type { Product } from '@/lib/types';
import { SCRAPER_USER_AGENT } from './scraper-user-agent';

export type InventoryListing = { sourceId: string; url: string; title: string; product?: Product };
export type SourceInventory = { listings: InventoryListing[]; pages: number; rejectedProducts: number };
export const WOO_INVENTORY_STORES = new Set([...WOO_BATCH_STORES, 'katech']);
/**
 * Tiendas Qloud cuyo inventario se lee del sitemap (28/11/2026). El sitemap sólo acredita
 * presencia: precio y stock salen después de la ficha visible (inventory-detail-discovery).
 * Click Gaming dejó Qloud por WooCommerce (04/12/2026) y queda fuera hasta leer bien su ficha visible;
 * Gezatek (migró a Qloud) y Gaming Point entraron ese día.
 */
export const QLOUD_INVENTORY_STORES: ReadonlySet<string> = new Set([
  'hypergaming', 'megasoft', 'noxie', 'rockethard', 'black', 'crosshair', 'netgaming', 'bracatech', 'mymcomputacion', 'compel',
  'gezatek', 'gamingpoint',
]);
const QLOUD_PRODUCT_PATH = /^\/(?:[^/]+\/)*([^/]+?)-(\d{1,12})\.html$/i;
const MAX_QLOUD_LISTINGS = 20000;

/** Publicaciones de un sitemap Qloud: URL propia, HTTPS, sin consulta y con ID numérico final. */
export function parseQloudSitemap(xml: string, storeId: string): { listings: InventoryListing[]; children: string[] } {
  const store = STATIC_STORES.find(item => item.id === storeId);
  if (!store || !QLOUD_INVENTORY_STORES.has(storeId) || typeof xml !== 'string') throw new SourceHttpError('invalid-response');
  const host = new URL(store.url).hostname.replace(/^www\./, '');
  const isIndex = /<sitemapindex[\s>]/i.test(xml);
  if (!isIndex && !/<urlset[\s>]/i.test(xml)) throw new SourceHttpError('invalid-response');
  const listings: InventoryListing[] = [], children: string[] = [];
  for (const match of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) {
    let url: URL;
    try { url = new URL(match[1].replace(/&amp;/g, '&')); } catch { continue; }
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hostname.replace(/^www\./, '') !== host) continue;
    if (isIndex) { if (/\.xml(?:\.gz)?$/i.test(url.pathname) && !url.search) children.push(url.href); continue; }
    const found = url.search || url.hash ? null : url.pathname.match(QLOUD_PRODUCT_PATH);
    if (!found) continue;
    let slug = found[1];
    try { slug = decodeURIComponent(slug); } catch { /* Un escape inválido conserva el texto crudo. */ }
    const title = slug.replace(/-+/g, ' ').trim().slice(0, 400);
    if (title) listings.push({ sourceId: found[2], url: url.href, title });
  }
  return { listings, children };
}

async function fetchQloudSitemapInventory(storeId: string, signal: AbortSignal): Promise<SourceInventory> {
  const store = STATIC_STORES.find(item => item.id === storeId);
  if (!store || !QLOUD_INVENTORY_STORES.has(storeId)) throw new SourceHttpError('inconsistent-source');
  const host = new URL(store.url).hostname.replace(/^www\./, '');
  const pending = [new URL('/sitemap.xml', store.url).href], seen = new Set<string>();
  const bySource = new Map<string, InventoryListing>();
  let pages = 0;
  while (pending.length) {
    const next = pending.shift()!;
    if (seen.has(next)) continue;
    seen.add(next);
    if (++pages > 20) throw new SourceHttpError('invalid-response');
    // Crawl-delay del robots.txt entre lecturas del sitemap.
    if (pages > 1) await new Promise(resolve => setTimeout(resolve, storeSpacingMs(storeId, 2000)));
    signal.throwIfAborted();
    const response = await sourceFetch(storeId, next, { signal, headers: { Accept: 'application/xml,text/xml', 'User-Agent': SCRAPER_USER_AGENT } }, 8_000_000, [host]);
    const parsed = parseQloudSitemap(await response.text(), storeId);
    pending.push(...parsed.children);
    // Un ID repetido con otra URL no se adivina: queda la primera.
    for (const listing of parsed.listings) if (!bySource.has(listing.sourceId)) bySource.set(listing.sourceId, listing);
  }
  const listings = [...bySource.values()];
  if (!listings.length || listings.length > MAX_QLOUD_LISTINGS
    || new Set(listings.map(item => listingReference(storeId, item.url))).size !== listings.length) throw new SourceHttpError('invalid-response');
  return { listings, pages, rejectedProducts: listings.length };
}

export function parseInventoryPage(data: unknown, storeId: string, observedAt: Date): InventoryListing[] {
  const store = WOOCOMMERCE_STORES.find(item => item.id === storeId);
  if (!store || !WOO_INVENTORY_STORES.has(storeId) || !Array.isArray(data) || data.length > 100) throw new SourceHttpError('invalid-response');
  const host = new URL(store.baseUrl).hostname.replace(/^www\./, '');
  const listings: InventoryListing[] = [];
  for (const item of data) {
    if (!item || !Number.isSafeInteger(item.id) || item.id <= 0 || typeof item.name !== 'string' || !item.name.trim()
      || item.name.length > 400 || typeof item.permalink !== 'string') throw new SourceHttpError('invalid-response');
    let url: URL;
    try { url = new URL(item.permalink); } catch { throw new SourceHttpError('invalid-response'); }
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash
      || url.hostname.replace(/^www\./, '') !== host) throw new SourceHttpError('invalid-response');
    const product = parseWooStoreKnownProducts([item], storeId,
      [{ url: url.href, category: resolveHardwareCategoryForProduct(item.name) }], observedAt)[0];
    listings.push({ sourceId: String(item.id), url: url.href, title: item.name, product });
  }
  return listings;
}

/** La presencia se guarda sólo después de recorrer todas las páginas coherentes. */
export async function fetchSourceInventory(storeId: string, signal: AbortSignal): Promise<SourceInventory> {
  if (QLOUD_INVENTORY_STORES.has(storeId)) return fetchQloudSitemapInventory(storeId, signal);
  if (storeId === 'diamond') {
    // El catálogo VTEX trae precio y stock contrastados: cada publicación nueva se da de alta directo.
    const products = await fetchDiamondCatalogProducts(signal);
    if (!products.length) throw new SourceHttpError('invalid-response');
    const listings = products.map(product => ({ sourceId: product.specs.SourceListingId!, url: product.prices[0].url, title: product.name, product }));
    return { listings, pages: Math.ceil(listings.length / 50), rejectedProducts: 0 };
  }
  if (storeId === 'compragamer') {
    const [raw, products] = await Promise.all([getCompraGamerCatalog(signal), fetchCompraGamerCatalogProducts(signal)]);
    if (!raw.length || raw.length > 10000) throw new SourceHttpError('invalid-response');
    const mapped = new Map(products.map(product => [listingReference(storeId, product.prices[0].url)?.split(':').pop(), product]));
    const listings = raw.map(item => {
      const id = Number(item.id_producto), title = item.nombre?.trim();
      if (!Number.isSafeInteger(id) || id <= 0 || !title || title.length > 400) throw new SourceHttpError('invalid-response');
      const sourceId = String(id), product = mapped.get(sourceId);
      return { sourceId, url: buildCompraGamerProductUrl(id, title), title, product };
    });
    if (new Set(listings.map(item => item.sourceId)).size !== listings.length) throw new SourceHttpError('invalid-response');
    return { listings, pages: 1, rejectedProducts: raw.length - products.length };
  }
  const store = WOOCOMMERCE_STORES.find(item => item.id === storeId);
  if (!store || !WOO_INVENTORY_STORES.has(storeId)) throw new SourceHttpError('inconsistent-source');
  const host = new URL(store.baseUrl).hostname.replace(/^www\./, '');
  const listings: InventoryListing[] = [];
  let total: number | undefined, pages = 1;
  for (let page = 1; page <= pages; page++) {
    signal.throwIfAborted();
    const url = new URL('/wp-json/wc/store/v1/products', store.baseUrl.replace('://www.', '://'));
    url.searchParams.set('per_page', '100'); url.searchParams.set('page', String(page));
    // Katech sólo acredita presencia: su precio/stock requieren una lectura visible.
    url.searchParams.set('_fields', WOO_BATCH_STORES.has(storeId)
      ? 'id,name,permalink,type,has_options,is_password_protected,is_in_stock,is_purchasable,is_on_backorder,stock_availability,prices,sku,images'
      : 'id,name,permalink');
    const response = await sourceFetch(storeId, url.href, { signal, headers: { Accept: 'application/json', 'User-Agent': SCRAPER_USER_AGENT } }, 8000000, [host]);
    const countHeader = response.headers.get('x-wp-total'), pagesHeader = response.headers.get('x-wp-totalpages');
    const count = Number(countHeader), pageCount = Number(pagesHeader);
    if (countHeader === null || pagesHeader === null || !Number.isSafeInteger(count) || count < 1 || count > 10000
      || !Number.isSafeInteger(pageCount) || pageCount !== Math.ceil(count / 100)
      || (total !== undefined && (total !== count || pages !== pageCount))) throw new SourceHttpError('invalid-response');
    total = count; pages = pageCount;
    const batch = parseInventoryPage(await response.json(), storeId, new Date());
    if (batch.length !== Math.min(100, count - (page - 1) * 100)) throw new SourceHttpError('invalid-response');
    listings.push(...batch);
  }
  if (listings.length !== total || new Set(listings.map(item => item.sourceId)).size !== total
    || new Set(listings.map(item => listingReference(storeId, item.url))).size !== total) throw new SourceHttpError('invalid-response');
  const products = listings.flatMap(item => item.product ? [item.product] : []);
  if (WOO_BATCH_STORES.has(storeId)) {
    if (!products.length) throw new SourceHttpError('invalid-response');
    await verifyWooStoreProducts(storeId, products, signal);
  }
  return { listings, pages, rejectedProducts: listings.length - products.length };
}
