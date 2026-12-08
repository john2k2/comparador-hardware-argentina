import { sourceFetch, SourceHttpError } from './source-http';
import { parseKnownProductDetail } from './known-product-detail';
import { normalizeIdentityText } from '@/lib/product-identity';
import { sameListing } from './listing-reference';
import * as cheerio from 'cheerio';
import type { HardwareCategory, Product } from '../types';
import {
  buildPaginatedUrl,
  findNextPageUrl,
  normalizeAbsoluteUrl as normalizeAbsolutePaginationUrl,
} from './common-pagination';
import {
  buildSinglePriceProduct,
  cleanScrapedText,
  extractKnownHardwareBrand,
  parseScrapedArsPrice,
  slugFromScrapedUrl,
} from './scraper-helpers';
import { SCRAPER_USER_AGENT } from './scraper-user-agent';

export interface WooStore {
  id: string;
  name: string;
  baseUrl: string;
  categoryPath?: (slug: string) => string;
}

export type WooRequestOptions = {
  signal?: AbortSignal;
};

export const WOOCOMMERCE_STORES: WooStore[] = [
  { id: 'acuarioinsumos', name: 'Acuario Insumos', baseUrl: 'https://www.acuarioinsumos.com.ar' },
  { id: 'beings', name: 'Beings', baseUrl: 'https://beings.com.ar' },
  { id: 'gamerspoint', name: 'Gamers Point', baseUrl: 'https://www.gamerspoint.com.ar' },
  { id: 'katech', name: 'Katech', baseUrl: 'https://katech.com.ar' },
  { id: 'dinobyte', name: 'Dinobyte', baseUrl: 'https://dinobyte.ar' },
  { id: 'liontech', name: 'LionTech', baseUrl: 'https://liontech.com.ar' },
  { id: 'maxtecno', name: 'MaxTecno', baseUrl: 'https://www.maxtecno.com.ar' },
  { id: 'scphardstore', name: 'SCP Hardstore', baseUrl: 'https://www.scphardstore.com' },
  { id: 'thegamershop', name: 'TheGamerShop', baseUrl: 'https://www.thegamershop.com.ar' },
  { id: 'hardcore', name: 'Hardcore', baseUrl: 'https://hardcorecomputacion.com.ar' },
  { id: 'goldentechstore', name: 'Golden Tech', baseUrl: 'https://www.goldentechstore.com.ar' },
  // 04/12/2026: las lista HardGamers y no las teníamos (Store API pública, robots.txt sin restricciones).
  // Prueba en vivo: lote Store API con control HTML aprobado e inventario completo.
  { id: 'auragamer', name: 'AuraGamer', baseUrl: 'https://auragamer.com.ar' },
  { id: 'bithard', name: 'BitHard', baseUrl: 'https://bithard.com.ar' },
  // Click Gaming dejó Qloud por WooCommerce (sus URLs Qloud daban 404).
  { id: 'clickgaming', name: 'Click Gaming', baseUrl: 'https://clickgaming.com.ar' },
  // HF Tecnología dejó Foxtienda por WordPress/WooCommerce (sonda del 08/12/2026: Store API pública; su
  // búsqueda /?s= salta a la ficha del primer resultado). Sigue pausada hasta leerla por inventario.
  { id: 'hftecnologia', name: 'HF Tecnologia', baseUrl: 'https://hftecnologia.com.ar' },
];

export const SCRAPE_HEADERS = {
  'User-Agent': SCRAPER_USER_AGENT,
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'es-AR,es;q=0.9',
};

export const WOO_CONCURRENCY = 3;
export const WOO_CATEGORY_MAX_PAGES = 4;
export const WOO_SEARCH_MAX_PAGES = 3;

export const CATEGORY_SLUGS: Record<HardwareCategory, string[]> = {
  procesadores: ['procesadores', 'microprocesadores', 'cpu', 'procesador'],
  'tarjetas-graficas': ['placas-de-video', 'tarjetas-de-video', 'gpu', 'video'],
  motherboards: ['motherboards', 'placas-madre', 'mother'],
  'memoria-ram': ['memorias-ram', 'memoria-ram', 'ram'],
  almacenamiento: ['almacenamiento', 'discos-ssd', 'ssd', 'nvme'],
  'fuentes-alimentacion': ['fuentes-de-alimentacion', 'fuentes', 'psu'],
  gabinetes: ['gabinetes', 'cases', 'gabinete'],
  refrigeracion: ['refrigeracion', 'coolers', 'cooling'],
  computadoras: ['computadoras', 'pc-armadas', 'notebooks', 'pcs'],
  perifericos: ['perifericos', 'accesorios', 'teclados', 'mouse', 'mouses', 'monitores', 'audio', 'auriculares', 'headsets'],
};

function cleanWooName(value: string | undefined): string {
  const normalized = cleanScrapedText(value);
  if (!normalized) return '';
  if (/^ver detalles/i.test(normalized)) return '';
  return normalized;
}

function normalizeAbsoluteUrl(baseUrl: string, href: string): string {
  return normalizeAbsolutePaginationUrl(baseUrl, href);
}

async function scrapeWooPage(
  url: string,
  store: WooStore,
  category: HardwareCategory,
  options?: WooRequestOptions,
): Promise<{ products: Product[]; nextPageUrl: string | null; isDetail?: boolean }> {
  let res = await fetch(url, {
    headers: {
      ...SCRAPE_HEADERS,
      Referer: `${store.baseUrl}/`,
    },
    signal: options?.signal,
  });

  if (res.status === 403) {
    res = await fetch(url, {
      headers: {
        'User-Agent': SCRAPER_USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      signal: options?.signal,
    });
  }

  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const html = await res.text();
  const $ = cheerio.load(html);
  // WooCommerce puede redirigir una búsqueda de un único resultado a su ficha.
  // No recorrer sus recomendados como si fueran resultados de esa búsqueda.
  if ($('body').hasClass('single-product') || $('h1.product_title').length > 0) {
    const pageUrl = res.url || url;
    const detail = parseWooProductDetail(html, pageUrl, store, category, slugFromScrapedUrl(pageUrl));
    return { products: detail ? [detail] : [], nextPageUrl: null, isDetail: true };
  }
  const products: Product[] = [];

  $('li.type-product, article.type-product, div.type-product').each((_, el) => {
    const titleEl = $(el).find('.woocommerce-loop-product__title').first();
    const anyHeadingEl = $(el).find('h1, h2, h3, h4').first();
    const productLinkEl = $(el)
      .find('a.woocommerce-loop-product__link, a.woocommerce-LoopProduct-link, a[href*="/producto/"], a[href*="/product/"], a[href*="/productos/"], a[href]')
      .filter((_, anchor) => {
        const href = $(anchor).attr('href') ?? '';
        return href.length > 0 && !href.startsWith('#') && !href.startsWith('mailto:');
      })
      .first();
    const img = $(el).find('img.wp-post-image, img.attachment-woocommerce_thumbnail, img').first();

    const name = (
      cleanWooName(titleEl.find('a').text()) ||
      cleanWooName(titleEl.text()) ||
      cleanWooName(anyHeadingEl.text()) ||
      cleanWooName(productLinkEl.attr('title')) ||
      cleanWooName(img.attr('alt'))
    );
    if (!name) return;

    const href = titleEl.find('a').attr('href') || productLinkEl.attr('href') || '';
    if (!href) return;
    const productUrl = normalizeAbsoluteUrl(store.baseUrl, href);

    const imageRaw = img.attr('data-src') || img.attr('data-lazy-src') || img.attr('src') || '';
    const image = imageRaw ? normalizeAbsoluteUrl(store.baseUrl, imageRaw) : '';

    const insPrice = $(el).find('ins .woocommerce-Price-amount bdi, ins bdi').first().text().trim();
    const anyPrice = $(el).find('.woocommerce-Price-amount bdi').first().text().trim();
    const rawAmount = $(el).find('span.amount bdi, span.amount').first().text().trim();
    const classPrice = $(el).find('.price, [class*="price"]').first().text().trim();
    // Click Gaming: la tarjeta muestra lista tachada, precio especial y lista con cuotas; vale el especial.
    const storePrice = store.id === 'scphardstore' ? $(el).find('.scp-cat-card__price-current').first().text().trim()
      : store.id === 'clickgaming' ? $(el).find('.cg-card-valor').first().text().trim() : '';
    const priceText = storePrice || insPrice || anyPrice || rawAmount || classPrice;
    const price = parseScrapedArsPrice(priceText);
    if (price <= 0) return;

    const outOfStock = $(el).hasClass('outofstock') || $(el).find('.out-of-stock').length > 0;
    const slugPart = slugFromScrapedUrl(productUrl) || Date.now().toString();
    const product = buildSinglePriceProduct({
      id: `${store.id}-${slugPart}`,
      name,
      category,
      storeId: store.id,
      storeName: store.name,
      storeBaseUrl: store.baseUrl,
      url: productUrl,
      price,
      stock: outOfStock ? 'out-of-stock' : $(el).hasClass('instock') || $(el).find('.stock.in-stock').length > 0 ? 'in-stock' : 'unknown',
      image,
      brand: extractKnownHardwareBrand(name),
    });

    if (product) {
      if (store.id === 'clickgaming' && storePrice) product.prices[0].priceCondition = 'special';
      products.push(product);
    }
  });

  return {
    products,
    nextPageUrl: findNextPageUrl($, res.url || url, store.baseUrl),
  };
}

export async function scrapeWooPages(
  startUrl: string,
  store: WooStore,
  category: HardwareCategory,
  maxPages: number,
  options?: WooRequestOptions,
): Promise<Product[]> {
  const products: Product[] = [];
  const seenProductIds = new Set<string>();
  const seenPageUrls = new Set<string>();

  let pageIndex = 1;
  let nextPageUrl: string | null = startUrl;

  while (nextPageUrl && pageIndex <= maxPages) {
    const pageUrl = pageIndex === 1 ? nextPageUrl : buildPaginatedUrl(nextPageUrl, pageIndex);
    if (seenPageUrls.has(pageUrl)) break;
    seenPageUrls.add(pageUrl);

    const pageResult = await scrapeWooPage(pageUrl, store, category, options);
    let newProducts = 0;

    for (const product of pageResult.products) {
      if (seenProductIds.has(product.id)) continue;
      seenProductIds.add(product.id);
      products.push(product);
      newProducts += 1;
    }

    if (newProducts === 0 || pageResult.isDetail) break;

    nextPageUrl = pageResult.nextPageUrl;
    if (!nextPageUrl && pageIndex < maxPages) {
      nextPageUrl = buildPaginatedUrl(startUrl, pageIndex + 1);
    }

    pageIndex += 1;
  }

  return products;
}

function parseWooPrice(text: string): number {
  const normalized = text.trim();
  if (!normalized) return 0;
  if (/\b(?:USD|EUR)\b|(?:U\$S|US\$)/i.test(normalized)) return 0;
  if (/^\d+(\.\d+)?$/.test(normalized)) return Math.round(Number(normalized));
  return parseScrapedArsPrice(normalized);
}

function explicitlyHidden($: cheerio.CheerioAPI, element: ReturnType<cheerio.CheerioAPI>): boolean {
  return element.add(element.parents()).toArray().some(node => {
    const candidate = $(node);
    const style = (candidate.attr('style') ?? '').replace(/\/\*[\s\S]*?\*\//g, '');
    return candidate.attr('hidden') !== undefined || candidate.attr('aria-hidden')?.trim().toLowerCase() === 'true'
      || /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\s*(?:!important\s*)?(?:;|$)/i.test(style);
  });
}

function goldenVisibleText($: cheerio.CheerioAPI, element: ReturnType<cheerio.CheerioAPI>): string {
  const copy = element.clone();
  copy.find('*').filter((_, node) => explicitlyHidden($, $(node))).remove();
  return copy.text().trim();
}

function foreignWooCurrency($: cheerio.CheerioAPI, pageUrl: string, storeId: string): boolean {
  const excluded = '.related, .up-sells, .upsells, .cross-sells, .products, .w-grid-item';
  const metaConflict = $('meta[property="product:price:currency"], meta[itemprop="priceCurrency"]').toArray()
    .filter(element => !$(element).closest(excluded).length)
    .some(element => {
      const currency = $(element).attr('content')?.trim().toUpperCase();
      return Boolean(currency && currency !== 'ARS');
    });
  const visibleConflict = $('p.price, .product_field.price, .scp-price-main__current, main.product .price-main').toArray()
    .filter(element => !$(element).closest(excluded).length)
    .some(element => {
      const copy = $(element).clone();
      copy.find('del, s').remove();
      return /\b(?:USD|EUR)\b|(?:U\$S|US\$)/i.test(copy.text());
    });
  const heading = $('h1').filter((_, element) => !$(element).closest(excluded).length).first().text();
  let schemaConflict = false;
  function checkSchema(value: unknown, depth = 0) {
    if (depth > 6 || !value || typeof value !== 'object') return;
    if (Array.isArray(value)) { value.slice(0, 200).forEach(item => checkSchema(item, depth + 1)); return; }
    const node = value as Record<string, unknown>;
    const type = node['@type'];
    let matchesUrl = node.url === undefined;
    if (typeof node.url === 'string') {
      try { matchesUrl = sameListing(storeId, new URL(node.url, pageUrl).href, pageUrl); } catch { matchesUrl = false; }
    }
    if ((type === 'Product' || (Array.isArray(type) && type.includes('Product')))
      && typeof node.name === 'string' && heading.trim()
      && normalizeIdentityText(node.name) === normalizeIdentityText(heading)
      && matchesUrl) {
      const offers = Array.isArray(node.offers) ? node.offers : [node.offers];
      schemaConflict ||= offers.some(offer => {
        if (!offer || typeof offer !== 'object') return false;
        const currency = (offer as Record<string, unknown>).priceCurrency;
        return typeof currency === 'string' && Boolean(currency.trim()) && currency.trim().toUpperCase() !== 'ARS';
      });
    }
    if (node['@graph']) checkSchema(node['@graph'], depth + 1);
    if (node.mainEntity) checkSchema(node.mainEntity, depth + 1);
  }
  $('script[type="application/ld+json"]').each((_, element) => {
    try { checkSchema(JSON.parse($(element).text())); } catch { /* Un esquema roto no demuestra moneda. */ }
  });
  return metaConflict || visibleConflict || schemaConflict;
}

/** Etiqueta e importe del mismo bloque principal; no inferir pago por tienda. */
function katechSpecialPriceMatches($: cheerio.CheerioAPI, prices: ReturnType<cheerio.CheerioAPI>, price: number): boolean {
  const amounts: number[] = [];
  for (const element of prices.filter('.product_field.price').toArray()) {
    const node = $(element), block = node.parent();
    if (!block.is('.w-vwrapper') || explicitlyHidden($, node)) continue;
    const label = block.contents().filter((_, child) => child.type === 'text'
      || (child.type === 'tag' && /^h[1-6]$/i.test(child.name) && !explicitlyHidden($, $(child))))
      .map((_, child) => $(child).text()).get().join(' ').replace(/\s+/g, ' ').trim();
    if (!/\bprecio\s+especial\s+efectivo\s*\/\s*transferencia\b/i.test(label)) continue;
    // Un segundo importe directo o representaciones discrepantes impiden
    // atribuir esta condición al monto que el lector devuelve.
    if (block.children('.product_field.price').length !== 1) return false;
    const current = node.find('ins .woocommerce-Price-amount bdi, ins bdi').first().text().trim() || node.text().trim();
    amounts.push(parseWooPrice(current));
  }
  return amounts.length > 0 && amounts.every(amount => amount > 0 && Math.abs(amount - price) < 0.005);
}

/** Ficha acu de Katech: observar sólo el bloque principal, sin metadata ni cuotas. */
function parseKatechAcuDetail($: cheerio.CheerioAPI, pageUrl: string, store: WooStore, category: HardwareCategory): Product | null {
  const roots = $('.acu-hero.product[id^="product-"]').filter((_, element) => (
    $(element).parents('.related, .products, .up-sells, .upsells, .cross-sells, .w-grid-item').length === 0
    && !explicitlyHidden($, $(element))
  ));
  if (roots.length !== 1) return null;
  const root = roots.first(), sourceId = root.attr('id')?.match(/^product-([1-9]\d{0,14})$/)?.[1];
  const buy = root.children('#acu-buy.acu-buy').filter((_, element) => !explicitlyHidden($, $(element)));
  const primary = (selector: string) => buy.find(selector).filter((_, element) => (
    $(element).parents('.related, .products, .up-sells, .upsells, .cross-sells, .w-grid-item').length === 0
    && !explicitlyHidden($, $(element))
  ));
  const titles = primary('h1.acu-title'), skus = primary('.acu-meta .acu-sku');
  const boxes = buy.children('.acu-pricebox').filter((_, element) => !explicitlyHidden($, $(element)));
  const amounts = boxes.children('.acu-price').find('p.price').filter((_, element) => !explicitlyHidden($, $(element)));
  const canonicals = $('link[rel~="canonical"]');
  if (!sourceId || buy.length !== 1 || titles.length !== 1 || skus.length !== 1 || boxes.length !== 1
    || amounts.length !== 1 || canonicals.length !== 1) return null;
  let canonical: string;
  try { canonical = new URL(canonicals.attr('href') ?? '', pageUrl).href; } catch { return null; }
  if (!sameListing(store.id, canonical, pageUrl)) return null;
  const sourceIds = primary('input[name="product_id"], input[name="add-to-cart"], button[name="add-to-cart"]')
    .toArray().map(element => $(element).attr('value') ?? '');
  if (!sourceIds.length || sourceIds.some(value => value !== sourceId)) return null;
  const discounted = amounts.find('ins');
  const currentAmounts = (discounted.length ? discounted : amounts).find('.woocommerce-Price-amount > bdi')
    .filter((_, element) => !explicitlyHidden($, $(element)) && !$(element).add($(element).parents()).toArray().some(node => {
      const candidate = $(node), style = (candidate.attr('style') ?? '').replace(/\/\*[\s\S]*?\*\//g, '');
      return candidate.is('del, s, strike') || /(?:^|;)\s*text-decoration(?:-line)?\s*:[^;]*\bline-through\b/i.test(style);
    }));
  if (currentAmounts.length !== 1) return null;
  const name = goldenVisibleText($, titles), sku = goldenVisibleText($, skus);
  const priceText = goldenVisibleText($, currentAmounts), price = parseWooPrice(priceText);
  if (!name || !sku || sku === 'N/A' || price <= 0 || !/\$/.test(priceText)) return null;
  const stocks = primary('.stock'), stockText = stocks.toArray().map(element => goldenVisibleText($, $(element))).join(' ')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
  const reserve = root.hasClass('onbackorder') || stocks.is('.available-on-backorder, .on-backorder')
    || primary('.acu-pill.is-bo').length > 0 || /reservas?|back[\s-]?order|bajo\s+pedido|disponible\s+en\s+24\s*[-–—/]\s*48\s*(?:hs|horas)/i.test(stockText);
  const unavailable = root.hasClass('outofstock') || stocks.is('.out-of-stock')
    || /\b(?:sin|no\s+(?:hay|tenemos|quedan))\s+(?:stock|existencias|unidades)\b|agotad[oa]|no disponible/i.test(stockText);
  // Una negación no resuelta nunca puede convertirse en stock por subcadena
  // o clase positiva. Texto ambiguo conserva unknown; no inventar agotamiento.
  const negated = /\b(?:no|sin)\b/i.test(stockText);
  const stock = unavailable ? 'out-of-stock' : reserve || negated ? 'unknown'
    : /^(?:ultimas?|pocas?)\s+unidades\b/i.test(stockText) ? 'low-stock'
    : /^(?:hay\s+(?:stock\s+disponible|existencias)|en\s+stock|stock\s+disponible)\s*[.!¡]*$/i.test(stockText) ? 'in-stock' : 'unknown';
  const product = buildSinglePriceProduct({ id: `${store.id}-${slugFromScrapedUrl(canonical)}`, name, category,
    storeId: store.id, storeName: store.name, storeBaseUrl: store.baseUrl, url: canonical, price, stock,
    image: root.find('.woocommerce-product-gallery__wrapper img').first().attr('data-large_image'),
    brand: extractKnownHardwareBrand(name), specs: { SourceListingId: sourceId, SKU: sku } });
  const labels = boxes.children('.acu-cash-l').toArray().map(element => goldenVisibleText($, $(element))).filter(Boolean);
  if (product) product.prices[0].priceCondition = labels.length > 0
    && labels.every(label => /^precio\s+especial\s+efectivo\s*\/\s*transferencia\s*$/i.test(label)) ? 'special' : 'unspecified';
  return product;
}

export function parseWooProductDetail(
  html: string,
  pageUrl: string,
  store: WooStore,
  category: HardwareCategory,
  fallbackSlug: string,
): Product | null {
  const $ = cheerio.load(html);
  // Una publicación con variantes necesita observar la opción exacta.
  if ($('form.variations_form, table.variations').length > 0 || foreignWooCurrency($, pageUrl, store.id)) return null;
  if (store.id === 'katech' && $('.acu-hero, #acu-buy.acu-buy, h1.acu-title').length > 0)
    return parseKatechAcuDetail($, pageUrl, store, category);

  // GoldenTech sirve también una ficha propia según la representación HTTP.
  // Su control debe leer el principal visible, no sanar ausencias con metadata.
  const goldenDetail = store.id === 'goldentechstore' && $('.gt-ficha').length > 0;
  const excluded = '.related, .up-sells, .upsells, .cross-sells, .products, .w-grid-item, .gt-ficha-related';
  const primary = (selector: string) => $(selector).filter((_, element) => (
    $(element).parents(excluded).length === 0
    && (!goldenDetail || ($(element).closest('.gt-ficha__buy').length > 0 && !explicitlyHidden($, $(element))))
  ));
  const canonicals = $('link[rel~="canonical"]').toArray().map(element => $(element).attr('href')?.trim() ?? '');
  const canonicalMatches = (canonical: string) => {
    try { return Boolean(canonical) && sameListing(store.id, new URL(canonical, pageUrl).href, pageUrl); }
    catch { return false; }
  };
  if (goldenDetail && (primary('.gt-ficha__buy').length !== 1
    || primary('h1.gt-ficha__title').length !== 1 || primary('.gt-ficha-cash__now').length !== 1
    || canonicals.length === 0 || !canonicals.every(canonicalMatches))) return null;

  const name = goldenDetail ? goldenVisibleText($, primary('h1.gt-ficha__title')) : (
    $('h1.product_title').first().text().trim() ||
    $('h1.entry-title').first().text().trim() ||
    (store.id === 'scphardstore' ? $('h1.scp-single-product__title').first().text().trim() : '') ||
    $('h1[itemprop="name"]').first().text().trim() ||
    (store.id === 'maxtecno' ? $('main.product h1.product-title').first().text().trim() : '') ||
    (store.id === 'liontech' && $('body.single-product').length ? $('h1').first().text().trim() : '') ||
    $('body.single-product h1.post_title').first().text().trim()
  );
  if (!name) return null;

  // Las recomendaciones pueden contener un precio rebajado antes del importe
  // principal. Nunca usar sus montos como precio de la publicación consultada.
  const primaryPrices = $('.summary, p.price, .product_field.price').filter((_, element) => (
    $(element).parents('.related, .up-sells, .upsells, .cross-sells, .products, .w-grid-item').length === 0
  ));
  const productFieldPrice = primaryPrices.filter('.product_field.price').first().text().trim();
  const insPrice = primaryPrices.find('ins .woocommerce-Price-amount bdi, ins bdi').first().text().trim();
  const anyPrice = primaryPrices.find('.woocommerce-Price-amount bdi, bdi').first().text().trim();
  const metaPrice = $('meta[property="product:price:currency"]').attr('content') === 'ARS'
    ? $('meta[property="product:price:amount"]').attr('content') || '' : '';
  // El importe sin impuestos de SCP también usa las clases estándar de Woo.
  const storePrice = goldenDetail ? goldenVisibleText($, primary('.gt-ficha-cash__now'))
    : store.id === 'scphardstore' ? primary('.scp-price-main__current').first().text().trim()
    : store.id === 'maxtecno' ? primary('main.product .price-showcase-box .price-main').first().text().trim()
    // Click Gaming (04/12/2026): su bloque .product_field.price mezcla lista, ahorro y "10% dcto";
    // el principal es el precio especial efectivo/transferencia, igual al de su Store API.
    : store.id === 'clickgaming' ? primary('.cg-pe .cg-pe-precio').first().text().trim() : '';
  // Katech retira el importe visible al agotar una ficha pero conserva precio
  // en OpenGraph/JSON-LD. Esa metadata no es una nueva observación de precio.
  const katechPriceNode = store.id === 'katech' ? primaryPrices.filter('.product_field.price, p.price')
    .filter((_, element) => !explicitlyHidden($, $(element))).first() : null;
  const katechIns = katechPriceNode?.find('ins .woocommerce-Price-amount bdi, ins bdi')
    .filter((_, element) => !explicitlyHidden($, $(element))).first();
  const katechPrice = katechPriceNode ? (katechIns ? goldenVisibleText($, katechIns) : '')
    || goldenVisibleText($, katechPriceNode) : '';
  const price = parseWooPrice(store.id === 'katech' ? katechPrice : goldenDetail ? storePrice : storePrice || productFieldPrice || insPrice || anyPrice || metaPrice);
  if (price <= 0) return null;

  const imageRaw =
    $('.woocommerce-product-gallery__wrapper img').first().attr('data-large_image') ||
    $('.woocommerce-product-gallery__wrapper img').first().attr('src') ||
    $('.woocommerce-product-gallery img').first().attr('src') ||
    $('img.wp-post-image').first().attr('src') ||
    '';
  const image = imageRaw ? normalizeAbsoluteUrl(store.baseUrl, imageRaw) : undefined;

  const primaryStock = primary('.stock');
  // Sin tildes: "Últimas unidades" también es poco stock.
  const stockText = (goldenDetail ? goldenVisibleText($, primaryStock.first()) : primaryStock.first().text())
    .toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const primaryProduct = primary('[id^=product-].product, main.product');
  const hasOutOfStockClass = primary('.stock.out-of-stock, .out-of-stock').length > 0 || primaryProduct.hasClass('outofstock');
  const hasLowStockText = stockText.includes('ultim') || stockText.includes('pocas');
  const hasOutOfStockText = stockText.includes('sin stock') || stockText.includes('agotad');
  // Una reserva puede permitir añadir al carrito y conservar la clase instock.
  // Sus señales primarias prevalecen sobre disponibilidad o pocas unidades.
  const hasBackorder = primaryStock.is('.available-on-backorder, .on-backorder') || primaryProduct.hasClass('onbackorder')
    || primaryStock.toArray().some(element => /\b(?:reservas?|back[\s-]?orders?|bajo\s+pedido)\b/i.test(
      goldenDetail ? goldenVisibleText($, $(element)) : $(element).text(),
    ));
  // GoldenTech: la pastilla "Disponible en 24-48 hs" no es stock diferido. Su FAQ en la misma
  // ficha (28/11/2026): "Si figura publicado y permite añadir al carrito, tenemos en stock. [...]
  // Si dice disponible en 24-48 hs, está disponible para enviar y para retirar en el local demora
  // entre 24 y 48 horas después de acreditado el pago". Se lee como cualquier otra ficha.
  const stock = hasOutOfStockClass || hasOutOfStockText
    ? 'out-of-stock'
    : hasBackorder
      ? 'unknown'
      : hasLowStockText
        ? 'low-stock'
        : primaryProduct.hasClass('instock') || primary('.stock.in-stock, button.single_add_to_cart_button:not([disabled]), input[name=add-to-cart]:not([disabled])').length > 0 || /(?:hay existencias|disponible|in stock)/i.test(stockText)
          ? 'in-stock' : 'unknown';

  const canonical = goldenDetail ? new URL(canonicals[0], pageUrl).href : $('link[rel="canonical"]').attr('href') || pageUrl;
  const productUrl = normalizeAbsoluteUrl(store.baseUrl, canonical);
  const slugPart = slugFromScrapedUrl(productUrl) || fallbackSlug;
  const detailDescription =
    cleanScrapedText($('.woocommerce-product-details__short-description').first().text()) ||
    cleanScrapedText($('[itemprop="description"]').first().text()) ||
    cleanScrapedText($('meta[property="og:description"]').attr('content')) ||
    '';

  const product = buildSinglePriceProduct({
    id: `${store.id}-${slugPart}`,
    name,
    category,
    storeId: store.id,
    storeName: store.name,
    storeBaseUrl: store.baseUrl,
    url: productUrl,
    price,
    stock,
    image,
    description: detailDescription || name,
    brand: extractKnownHardwareBrand(name),
  });
  const sourceIds = new Set<string>();
  primary('input[name="product_id"], input[name="add-to-cart"], button[name="add-to-cart"]').each((_, element) => {
    const value = $(element).attr('value') ?? '';
    if (/^[1-9]\d{0,14}$/.test(value)) sourceIds.add(value);
  });
  primaryProduct.each((_, element) => {
    const value = ($(element).attr('id') ?? '').match(/^product-([1-9]\d{0,14})$/)?.[1];
    if (value) sourceIds.add(value);
  });
  // Un ID contradictorio no se resuelve eligiendo el primer botón del HTML.
  if (sourceIds.size > 1 || (goldenDetail && sourceIds.size !== 1)) return null;
  if (product && sourceIds.size === 1) product.specs.SourceListingId = [...sourceIds][0];
  const skuNode = primary(goldenDetail ? '.gt-ficha__sku' : '.sku').first();
  const sku = (goldenDetail ? goldenVisibleText($, skuNode) : skuNode.text()).replace(/^sku\s*:\s*/i, '').trim();
  if (product && sku && sku !== 'N/A') product.specs.SKU = sku;
  if (product && (store.id === 'maxtecno' || store.id === 'clickgaming') && storePrice) product.prices[0].priceCondition = 'special';
  if (product && goldenDetail) product.prices[0].priceCondition = 'special';
  if (product && store.id === 'katech' && katechSpecialPriceMatches($, primaryPrices, price)) product.prices[0].priceCondition = 'special';
  return product;
}

export async function fetchWooCommerceProductBySlug(
  productId: string,
  category: HardwareCategory,
  options?: WooRequestOptions,
): Promise<Product | null> {
  const separatorIndex = productId.indexOf('-');
  if (separatorIndex <= 0 || separatorIndex >= productId.length - 1) return null;

  const storeId = productId.slice(0, separatorIndex);
  const slugPart = productId.slice(separatorIndex + 1);
  const store = WOOCOMMERCE_STORES.find((item) => item.id === storeId);
  if (!store) return null;

  const candidateUrls = [
    `${store.baseUrl}/producto/${slugPart}/`,
    `${store.baseUrl}/product/${slugPart}/`,
    `${store.baseUrl}/${slugPart}/`,
  ];

  for (const candidateUrl of candidateUrls) {
    try {
      const res = await fetch(candidateUrl, {
        headers: {
          ...SCRAPE_HEADERS,
          Referer: `${store.baseUrl}/`,
        },
        signal: options?.signal,
      });
      if (!res.ok) continue;
      const html = await res.text();
      const parsed = parseWooProductDetail(html, res.url || candidateUrl, store, category, slugPart);
      if (parsed) return parsed;
    } catch {
      // try next candidate
    }
  }

  return null;
}

/** Publicación conocida: una sola ruta, host configurado y sin búsqueda paginada. */
export async function fetchWooCommerceKnownOffer(storeId: string, rawUrl: string, category: HardwareCategory, signal?: AbortSignal): Promise<Product | null> {
  const store = WOOCOMMERCE_STORES.find(item => item.id === storeId);
  if (!store) return null;
  const url = new URL(rawUrl);
  const host = (value: string) => new URL(value).hostname.replace(/^www\./, '');
  if (url.protocol !== 'https:' || url.username || url.password || url.port || host(rawUrl) !== host(store.baseUrl)) return null;
  const response = await sourceFetch(store.id, url.href, { headers: SCRAPE_HEADERS, signal },8_000_000,[host(store.baseUrl)]);
  const html = await response.text();
  const $ = cheerio.load(html);
  if (foreignWooCurrency($, url.href, store.id)) throw new SourceHttpError('inconsistent-source');
  // Una ficha propia presente pero rechazada conserva ese rechazo. El
  // JSON-LD puede seguir válido mientras el principal falta o contradice IDs.
  const goldenDetail = store.id === 'goldentechstore' && $('.gt-ficha').length > 0;
  const katechDetail = store.id === 'katech' && $('body.single-product, main.product').length > 0;
  const product = parseWooProductDetail(html, url.href, store, category, slugFromScrapedUrl(url.href))
    ?? (!goldenDetail && !katechDetail && $('form.variations_form, table.variations').length === 0
      ? parseKnownProductDetail(html, url.href, store, category) : null);
  if (!product || host(product.prices[0].url) !== host(store.baseUrl)) return null;
  return product;
}
