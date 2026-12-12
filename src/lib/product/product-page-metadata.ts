import { formatPriceARS, getAvailableComparableStorePrices, isComparableStoreOffer } from '@/lib/price-utils';
import { isCatalogOfferFresh } from '@/lib/price-freshness';
import { SITE_NAME, SITE_URL } from '@/lib/site-config';
import { normalizeDisplayText } from '@/lib/text-utils';
import type { Product } from '@/lib/types';
import { buildCategoryLandingPath } from '@/lib/seo/category-landing-routes';
import { DEFAULT_OG_IMAGE as DEFAULT_SITE_OG_IMAGE } from '@/lib/seo/metadata';
import { getProductImageSource } from '@/lib/product-images';
import { COMPARABLE_CATEGORIES } from '@/lib/comparison/dynamic-comparison';
import { hasProductVariant, productVariantItemCondition, productVariantLabel, readProductVariant, stripVariantWords } from '@/lib/seo/product-variant';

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

// Las tiendas anteponen el tipo de pieza al modelo ("Micro", "Placa De Video", "Mother").
// En el título sobra: marca y modelo ya dicen qué es, y ese texto le quitaba lugar al
// modelo (auditoría SEO del 03/12/2026: "AMD Micro Ryzen 5 7600 5.1 Ghz AM5: precios").
const TITLE_TYPE_PREFIXES: Partial<Record<Product['category'], RegExp>> = {
  procesadores: /^(?:micro\s*procesador|procesador|micro|cpu)\b[\s:-]*/i,
  'tarjetas-graficas': /^(?:placa\s+de\s+video|tarjeta\s+de\s+video|tarjeta\s+gr[aá]fica|placa\s+gr[aá]fica|video)\b[\s:-]*/i,
  motherboards: /^(?:motherboard|mother|placa\s+madre|placa\s+base)\b[\s:-]*/i,
};

// La frecuencia del procesador no se busca y desplaza al socket o la generación.
const CPU_CLOCK_PATTERN = /\s*\b\d+(?:[.,]\d+)?\s*ghz\b/gi;

// Siglas que las tiendas escriben en "Title Case" ("Msi Rtx 5060 Oc 8Gb Gddr7").
const HARDWARE_TOKEN_CASE: Record<string, string> = {
  rtx: 'RTX', gtx: 'GTX', rx: 'RX', xt: 'XT', xtx: 'XTX', ti: 'Ti', oc: 'OC',
  gddr5: 'GDDR5', gddr6: 'GDDR6', gddr6x: 'GDDR6X', gddr7: 'GDDR7',
  ddr3: 'DDR3', ddr4: 'DDR4', ddr5: 'DDR5', ssd: 'SSD', hdd: 'HDD', nvme: 'NVMe', pcie: 'PCIe',
  rgb: 'RGB', argb: 'ARGB', atx: 'ATX', itx: 'ITX', matx: 'mATX', am4: 'AM4', am5: 'AM5', lga: 'LGA',
  usb: 'USB', hdmi: 'HDMI', wifi: 'WiFi', msi: 'MSI', amd: 'AMD', ghz: 'GHz', mhz: 'MHz',
};
const UNIT_TOKEN_PATTERN = /^(\d+(?:[.,]\d+)?)(gb|tb|mb|w|mhz|ghz)$/i;
const UNIT_CASE: Record<string, string> = { gb: 'GB', tb: 'TB', mb: 'MB', w: 'W', mhz: 'MHz', ghz: 'GHz' };

/** Corrige mayúsculas de siglas de hardware sin tocar el resto del texto. */
export function formatHardwareTokens(value: string): string {
  // Un número con decimales y su unidad ("2.5ghz") o una palabra; nunca la puntuación vecina.
  return value.replace(/\d+(?:[.,]\d+)?[A-Za-z]*|[A-Za-z][A-Za-z0-9]*/g, (token) => {
    const known = HARDWARE_TOKEN_CASE[token.toLowerCase()];
    if (known) return known;
    const unit = token.match(UNIT_TOKEN_PATTERN);
    return unit ? `${unit[1]}${UNIT_CASE[unit[2].toLowerCase()]}` : token;
  });
}

// Algunas fichas guardan "Generica" como marca (9 de 40 en una muestra del 03/12/2026).
// No es una marca: en el título desplazaba al modelo y en el JSON-LD se publicaba como Brand.
const PLACEHOLDER_BRAND = /^(?:gen[eé]ric[ao]s?|sin marca|otr[ao]s?|varios|n\/?a)$/i;

/** Marca visible para metadatos; vacía cuando el dato es un relleno. */
export function resolveMetadataBrand(brand: string | null | undefined): string {
  const display = normalizeDisplayText(brand);
  return PLACEHOLDER_BRAND.test(display) ? '' : display;
}

function stripTitleNoise(model: string, category: Product['category']): string {
  const prefix = TITLE_TYPE_PREFIXES[category];
  let cleaned = prefix ? model.replace(prefix, '') : model;
  if (category === 'procesadores') cleaned = cleaned.replace(CPU_CLOCK_PATTERN, '');
  cleaned = cleaned.replace(/\s{2,}/g, ' ').trim();
  // Si el texto era sólo el tipo de pieza, conviene el modelo original.
  return cleaned || model;
}

function truncateTitleName(value: string, maxLength: number): string {
  const normalized = value.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) return normalized;

  const sliced = normalized.slice(0, maxLength).trimEnd();
  // Si el corte cae justo en un espacio, la última palabra está completa y se conserva.
  const endsOnWord = normalized[maxLength] === ' ' || normalized[maxLength - 1] === ' ';
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = (endsOnWord || lastSpace <= maxLength * 0.55 ? sliced : sliced.slice(0, lastSpace)).trimEnd();
  // Un corte dentro de un paréntesis ("1700 (Sin") deja un fragmento sin cerrar.
  const open = cut.lastIndexOf('(');
  const closed = open > maxLength * 0.55 && cut.indexOf(')', open) === -1 ? cut.slice(0, open).trimEnd() : cut;
  // Tampoco conviene terminar en una palabra que pide continuación ("TRAY SIN COOLER SIN").
  return closed.replace(/(?:\s+(?:sin|con|de|del|y|para|en|c\/|s\/|\+|-|\/))+$/i, '').trimEnd() || closed;
}

export function buildShortProductTitle(product: Product): string {
  const brand = resolveMetadataBrand(product.brand);
  const rawModel = normalizeDisplayText(product.model);
  const variant = readProductVariant(product.canonicalProductKey);
  // Una ficha de variante comparte marca y modelo con la neutra: sin el sufijo, las dos tendrían el
  // mismo <title>. Las palabras de variante que la tienda dejó en el modelo se cambian por el texto
  // estándar de la clave, que va al final para que el recorte no lo pierda.
  const variantLabel = hasProductVariant(variant) ? productVariantLabel(variant) : '';
  const baseModel = variantLabel ? stripVariantWords(rawModel) : rawModel;
  const model = stripTitleNoise(stripBrandFromModel(baseModel, brand), product.category);
  const fallbackName = normalizeDisplayText(variantLabel ? stripVariantWords(product.name) : product.name);
  const compact = formatHardwareTokens([brand, model].filter(Boolean).join(' ').trim() || fallbackName);
  if (!variantLabel) return `${truncateTitleName(compact, PRODUCT_TITLE_NAME_MAX)}${PRODUCT_TITLE_INTENT}`;

  const baseMax = Math.max(PRODUCT_TITLE_NAME_MAX - variantLabel.length - 1, 12);
  return `${truncateTitleName(compact, baseMax)} ${variantLabel}${PRODUCT_TITLE_INTENT}`;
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
  const name = formatHardwareTokens(normalizeDisplayText(product.name));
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
  // Sin marca conocida se omite: "Generica" no es una marca y Google la mostraría como tal.
  const displayBrand = resolveMetadataBrand(product.brand);
  // El nombre público de la categoría ("Placas de video"), no su id interno.
  const categoryLabel = COMPARABLE_CATEGORIES.find((entry) => entry.id === product.category)?.label ?? product.category;
  const displayDescription = normalizeDisplayText(product.description || product.name);
  const displayModel = normalizeDisplayText(product.model);
  const sku = readSchemaIdentifier(product.specs, SKU_KEYS, true);
  const mpn = readSchemaIdentifier(product.specs, MPN_KEYS);
  // Usado o reacondicionado según la variante de la clave; en outlet no se declara.
  const itemCondition = productVariantItemCondition(readProductVariant(product.canonicalProductKey));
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
      ...(itemCondition ? { itemCondition } : {}),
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
      name: categoryLabel,
      item: `${SITE_URL}${buildCategoryLandingPath(product.category)}`,
    },
    {
      '@type': 'ListItem',
      position: 3,
      name: displayName,
      item: productUrl,
    },
  ];

  // La Organization del sitio ya sale en el layout de todas las páginas: repetirla
  // en la ficha duplicaba el mismo @id con menos datos.
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: breadcrumbItems,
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
      category: categoryLabel,
      ...(displayBrand ? { brand: { '@type': 'Brand', name: displayBrand } } : {}),
      offers: aggregateOffers,
    }] : []),
  ];
}
