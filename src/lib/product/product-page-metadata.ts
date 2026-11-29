import { formatPriceARS, getAvailableComparableStorePrices, isComparableStoreOffer } from '@/lib/price-utils';
import { isCatalogOfferFresh } from '@/lib/price-freshness';
import { SITE_NAME, SITE_URL } from '@/lib/site-config';
import { normalizeDisplayText } from '@/lib/text-utils';
import type { Product } from '@/lib/types';
import { buildCategoryLandingPath } from '@/lib/seo/category-landing-routes';
import { DEFAULT_OG_IMAGE as DEFAULT_SITE_OG_IMAGE } from '@/lib/seo/metadata';
import { getProductImageSource } from '@/lib/product-images';
import { COMPARABLE_CATEGORIES } from '@/lib/comparison/dynamic-comparison';

export const DEFAULT_OG_IMAGE = DEFAULT_SITE_OG_IMAGE;
export const PRODUCT_TITLE_SUFFIX = ` | ${SITE_NAME}`;

export function buildCanonicalUrl(id: string): string {
  return `${SITE_URL}/product/${encodeURIComponent(id)}`;
}

export function truncateText(value: string, maxLength: number): string {
  const normalized = value.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) return normalized;
  const sliced = normalized.slice(0, Math.max(0, maxLength - 1)).trimEnd();
  const lastSpace = sliced.lastIndexOf(' ');
  const safeSlice = lastSpace > maxLength * 0.55 ? sliced.slice(0, lastSpace) : sliced;
  return `${safeSlice.trimEnd()}…`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// El modelo scrapeado a veces ya trae la marca metida adentro del texto
// (ej: model="MOTHER GIGABYTE (LGA1851) Z890 EAGLE" con brand="Gigabyte"),
// lo que duplicaba la marca en el title tag ("Gigabyte MOTHER GIGABYTE...").
function stripBrandFromModel(model: string, brand: string): string {
  if (!brand) return model;
  const pattern = new RegExp(`\\b${escapeRegExp(brand)}\\b`, 'gi');
  return model.replace(pattern, '').replace(/\s{2,}/g, ' ').trim();
}

const PRODUCT_TITLE_INTENT = ': precios';
const PRODUCT_TITLE_NAME_MAX = 46 - PRODUCT_TITLE_INTENT.length;

function truncateTitleName(value: string, maxLength: number): string {
  const normalized = value.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) return normalized;

  const sliced = normalized.slice(0, maxLength).trimEnd();
  const lastSpace = sliced.lastIndexOf(' ');
  return (lastSpace > maxLength * 0.55 ? sliced.slice(0, lastSpace) : sliced).trimEnd();
}

export function buildShortProductTitle(product: Product): string {
  const brand = normalizeDisplayText(product.brand);
  const rawModel = normalizeDisplayText(product.model);
  const model = stripBrandFromModel(rawModel, brand);
  const fallbackName = normalizeDisplayText(product.name);
  const compact = [brand, model].filter(Boolean).join(' ').trim() || fallbackName;

  return `${truncateTitleName(compact, PRODUCT_TITLE_NAME_MAX)}${PRODUCT_TITLE_INTENT}`;
}

export function resolveProductImage(product: Product | null): string {
  const rawImage = product ? getProductImageSource(product) ?? '' : '';
  if (!rawImage) return DEFAULT_OG_IMAGE;

  if (/^https?:\/\//i.test(rawImage)) {
    return rawImage;
  }

  if (rawImage.startsWith('/')) {
    return `${SITE_URL}${rawImage}`;
  }

  return DEFAULT_OG_IMAGE;
}

export function buildProductDescription(product: Product): string {
  const name = normalizeDisplayText(product.name);
  const recentOffers = getRecentProductOffers(product);
  const storesCompared = recentOffers.length;
  const lowest = recentOffers[0]?.price ?? 0;
  const storeLabel = storesCompared === 1 ? '1 tienda' : `${storesCompared} tiendas`;
  const core = truncateText(
    storesCompared > 0
      ? `Compará precios de ${name} en ${storeLabel} de Argentina.`
      : `Compará precios de ${name} en tiendas de Argentina.`,
    120,
  );
  const withPrice = lowest > 0 ? `${core} Mejor precio relevado en 24 horas: ${formatPriceARS(lowest)}.` : core;

  return withPrice.length <= 160 ? withPrice : core.endsWith('…') ? `${core.slice(0, -1).trimEnd()}.` : core;
}

export function getRecentProductOffers(product: Product) {
  return getAvailableComparableStorePrices(product.prices.filter((price) => (
    isCatalogOfferFresh(price.lastUpdated)
    && Boolean(price.url)
    && isComparableStoreOffer(price, product)
  )), product);
}

export function stockToSchemaAvailability(stock: Product['prices'][number]['stock']): string {
  if (stock === 'in-stock' || stock === 'low-stock') {
    return 'https://schema.org/InStock';
  }
  if (stock === 'out-of-stock') {
    return 'https://schema.org/OutOfStock';
  }
  return 'https://schema.org/LimitedAvailability';
}

const SKU_KEYS = ['sku', 'codigo', 'código', 'codigo de producto', 'código de producto'];
const MPN_KEYS = ['mpn', 'part number', 'numero de parte', 'número de parte'];
const MAX_SCHEMA_IDENTIFIER_LENGTH = 50;

function readSchemaIdentifier(specs: Product['specs'], keys: string[], excludeWhitespace = false): string | undefined {
  const normalizedKeys = new Set(keys.map((key) => key.toLocaleLowerCase('es-AR')));

  for (const [rawKey, rawValue] of Object.entries(specs ?? {})) {
    if (!normalizedKeys.has(rawKey.trim().toLocaleLowerCase('es-AR'))) continue;

    const value = normalizeDisplayText(rawValue);
    if (!value || value.length > MAX_SCHEMA_IDENTIFIER_LENGTH || (excludeWhitespace && /\p{White_Space}/u.test(value))) return undefined;
    return value;
  }

  return undefined;
}

export function buildProductJsonLd(product: Product, id: string) {
  const productUrl = buildCanonicalUrl(id);
  const displayName = normalizeDisplayText(product.name);
  const displayBrand = normalizeDisplayText(product.brand || 'Generica');
  const displayDescription = normalizeDisplayText(product.description || product.name);
  const displayModel = normalizeDisplayText(product.model);
  const sku = readSchemaIdentifier(product.specs, SKU_KEYS, true);
  const mpn = readSchemaIdentifier(product.specs, MPN_KEYS);
  const offers = getRecentProductOffers(product)
    .filter((price) => price.price > 0 && price.url)
    .map((price) => ({
      '@type': 'Offer',
      priceCurrency: 'ARS',
      price: price.price,
      availability: stockToSchemaAvailability(price.stock),
      url: price.url,
      seller: {
        '@type': 'Organization',
        name: normalizeDisplayText(price.storeName || price.storeId),
      },
      itemCondition: 'https://schema.org/NewCondition',
    }));
  const offerPrices = offers.map((offer) => offer.price);
  const aggregateOffers = offers.length > 0
    ? {
        '@type': 'AggregateOffer',
        priceCurrency: 'ARS',
        lowPrice: Math.min(...offerPrices),
        highPrice: Math.max(...offerPrices),
        offerCount: offers.length,
        offers,
      }
    : null;

  const breadcrumbItems = [
    {
      '@type': 'ListItem',
      position: 1,
      name: 'Inicio',
      item: SITE_URL,
    },
    {
      '@type': 'ListItem',
      position: 2,
      // El nombre público de la categoría ("Placas de video"), no su id interno.
      name: COMPARABLE_CATEGORIES.find((entry) => entry.id === product.category)?.label ?? product.category,
      item: `${SITE_URL}${buildCategoryLandingPath(product.category)}`,
    },
    {
      '@type': 'ListItem',
      position: 3,
      name: displayName,
      item: productUrl,
    },
  ];

  return [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: breadcrumbItems,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      '@id': `${SITE_URL}#organization`,
      name: SITE_NAME,
      url: SITE_URL,
      logo: DEFAULT_SITE_OG_IMAGE,
    },
    ...(aggregateOffers ? [{
      '@context': 'https://schema.org',
      '@type': 'Product',
      '@id': `${productUrl}#product`,
      name: displayName,
      description: displayDescription,
      url: productUrl,
      image: [resolveProductImage(product)],
      ...(displayModel ? { model: displayModel } : {}),
      ...(sku ? { sku } : {}),
      ...(mpn ? { mpn } : {}),
      category: product.category,
      brand: {
        '@type': 'Brand',
        name: displayBrand,
      },
      offers: aggregateOffers,
    }] : []),
  ];
}
