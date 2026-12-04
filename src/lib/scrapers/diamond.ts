import { sourceFetch, SourceHttpError } from './source-http';
import { buildSinglePriceProduct } from './scraper-helpers';
import { resolveHardwareCategoryForProduct } from '@/lib/catalog/hardware-categories';
import type { HardwareCategory, Product, StockStatus } from '@/lib/types';
import { SCRAPER_USER_AGENT } from './scraper-user-agent';

/**
 * Diamond System (diamondcomputacion.com.ar) sobre VTEX. Su API pública de catálogo trae precio y
 * disponibilidad de cada producto. Contrastado el 28/11/2026 con la ficha renderizada (la ficha arma
 * el precio con JavaScript desde la misma API): Ryzen 7 5800X3D $876.200 y Tinta Epson 504 $36.400,
 * iguales al precio principal visible; "En stock online" coincide con IsAvailable.
 * robots.txt no excluye /api/ (sólo /busca/, /checkout/ y /account/).
 */
export const DIAMOND_STORE = { id: 'diamond', name: 'Diamond', baseUrl: 'https://www.diamondcomputacion.com.ar' } as const;
const PAGE_SIZE = 50;
const MAX_PRODUCTS = 5000;

// Sólo hardware: tintas, resmas, cables o celulares no son parte del comparador.
const CATEGORY_BY_PATH: Array<[RegExp, HardwareCategory | undefined]> = [
  [/^\/Componentes de PC\/Procesadores\//i, 'procesadores'],
  [/^\/Componentes de PC\/Placas de Video\//i, 'tarjetas-graficas'],
  [/^\/Componentes de PC\/Motherboards\//i, 'motherboards'],
  [/^\/Componentes de PC\/Memorias Ram\//i, 'memoria-ram'],
  [/^\/Componentes de PC\/Discos R[ií]gidos\//i, 'almacenamiento'],
  [/^\/Componentes de PC\/Fuentes\//i, 'fuentes-alimentacion'],
  [/^\/Componentes de PC\/Gabinetes\//i, 'gabinetes'],
  [/^\/Componentes de PC\/Coolers\//i, 'refrigeracion'],
  [/^\/PCs Armadas\//i, 'computadoras'],
  [/^\/(?:Perifericos|Monitores)\//i, 'perifericos'],
  [/^\/Almacenamiento\//i, undefined],
];

export function diamondCategory(paths: unknown): HardwareCategory | null | undefined {
  if (!Array.isArray(paths)) return null;
  for (const path of paths) {
    if (typeof path !== 'string') continue;
    for (const [pattern, category] of CATEGORY_BY_PATH) if (pattern.test(path)) return category;
  }
  return null;
}

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** Un producto VTEX con un único ítem y vendedor; null si no es hardware o falta un dato. */
export function parseDiamondProduct(item: unknown, observedAt: Date): Product | null {
  if (!object(item) || typeof item.productId !== 'string' || !/^\d{1,12}$/.test(item.productId)
    || typeof item.productName !== 'string' || typeof item.link !== 'string' || !Array.isArray(item.items) || item.items.length !== 1) return null;
  const pathCategory = diamondCategory(item.categories);
  if (pathCategory === null) return null;
  let url: URL;
  try { url = new URL(item.link); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash
    || url.hostname !== 'www.diamondcomputacion.com.ar' || !url.pathname.endsWith('/p')) return null;
  const sku = item.items[0];
  if (!object(sku) || !Array.isArray(sku.sellers) || sku.sellers.length !== 1 || !object(sku.sellers[0])) return null;
  const offer = sku.sellers[0].commertialOffer;
  if (!object(offer) || typeof offer.Price !== 'number' || !Number.isFinite(offer.Price) || offer.Price <= 0
    || typeof offer.IsAvailable !== 'boolean' || typeof offer.AvailableQuantity !== 'number') return null;
  // VTEX informa cantidad 1 en productos que la ficha muestra "En stock online" (Ryzen 7 5800X3D,
  // 28/11/2026): la cantidad no acredita "últimas unidades", sólo disponibilidad.
  const stock: StockStatus = offer.IsAvailable && offer.AvailableQuantity > 0 ? 'in-stock' : 'out-of-stock';
  const image = Array.isArray(sku.images) && object(sku.images[0]) && typeof sku.images[0].imageUrl === 'string' ? sku.images[0].imageUrl : undefined;
  const product = buildSinglePriceProduct({
    id: `diamond-api-${item.productId}`, name: item.productName,
    category: resolveHardwareCategoryForProduct(item.productName, pathCategory),
    storeId: DIAMOND_STORE.id, storeName: DIAMOND_STORE.name, storeBaseUrl: DIAMOND_STORE.baseUrl,
    url: url.href, price: offer.Price, stock, image, brand: typeof item.brand === 'string' ? item.brand : undefined,
  });
  if (!product) return null;
  // El constructor común redondea; la API informa el importe exacto.
  product.prices[0].price = offer.Price;
  product.lowestPrice = product.highestPrice = product.averagePrice = offer.Price;
  product.prices[0].lastUpdated = observedAt;
  product.prices[0].priceCondition = 'unspecified';
  product.specs.SourceListingId = item.productId;
  if (typeof item.productReference === 'string' && item.productReference.length <= 160) product.specs.SKU = item.productReference;
  return product;
}

/**
 * Deriva tolerada entre páginas: el catálogo cambia mientras se lee (~75 s). El 04/12/2026 el total pasó de
 * 1414 a 1416 entre dos lecturas; un alta o baja a mitad de camino corre una página y deja un repetido.
 */
export const diamondDriftTolerance = (total: number) => Math.max(5, Math.ceil(total * 0.01));

/**
 * Catálogo completo por páginas de 50. Sin orden explícito, VTEX pagina en un orden inestable (04/12/2026:
 * totales 1418/1416 en una misma lectura y repetidos entre páginas vecinas, y la regla estricta tiraba el
 * catálogo entero: invalid-response desde el 02/12); ordenado por nombre, el total queda fijo. La cabecera
 * `resources` y los repetidos se aceptan dentro de `diamondDriftTolerance`; un repetido con datos distintos
 * se descarta (esa oferta espera a la próxima lectura). Fuera de la tolerancia, invalid-response.
 */
export async function fetchDiamondCatalogProducts(signal?: AbortSignal): Promise<Product[]> {
  const products = new Map<string, Product>(), conflicting = new Set<string>(), seen = new Set<string>();
  let first: number | undefined, total: number | undefined, repeated = 0;
  for (let from = 0; total === undefined || from < total; from += PAGE_SIZE) {
    // Una página por segundo: unas 29 solicitudes para el catálogo entero.
    if (from > 0) await new Promise(resolve => setTimeout(resolve, 1000));
    signal?.throwIfAborted();
    const url = new URL('/api/catalog_system/pub/products/search', DIAMOND_STORE.baseUrl);
    url.searchParams.set('_from', String(from)); url.searchParams.set('_to', String(from + PAGE_SIZE - 1));
    url.searchParams.set('O', 'OrderByNameASC');
    const response = await sourceFetch(DIAMOND_STORE.id, url.href, { signal, headers: { Accept: 'application/json', 'User-Agent': SCRAPER_USER_AGENT } },
      8_000_000, ['www.diamondcomputacion.com.ar']);
    const range = response.headers.get('resources')?.match(/^(\d+)-(\d+)\/(\d+)$/);
    const count = range ? Number(range[3]) : NaN;
    if (!range || !Number.isSafeInteger(count) || count < 1 || count > MAX_PRODUCTS
      || (first !== undefined && Math.abs(count - first) > diamondDriftTolerance(first)))
      throw new SourceHttpError('invalid-response');
    first ??= count; total = count;
    const data: unknown = await response.json();
    if (!Array.isArray(data) || data.length > PAGE_SIZE || (data.length === 0 && from < total)) throw new SourceHttpError('invalid-response');
    const observedAt = new Date();
    for (const item of data) {
      const id = object(item) && typeof item.productId === 'string' ? item.productId : undefined;
      if (id !== undefined && seen.has(id) && ++repeated > diamondDriftTolerance(first)) throw new SourceHttpError('invalid-response');
      if (id !== undefined) seen.add(id);
      const product = parseDiamondProduct(item, observedAt);
      if (!product) continue;
      const prior = products.get(product.id);
      if (!prior) { products.set(product.id, product); continue; }
      const [a, b] = [prior.prices[0], product.prices[0]];
      if (a.price !== b.price || a.stock !== b.stock || a.url !== b.url) conflicting.add(product.id);
    }
  }
  return [...products.values()].filter(product => !conflicting.has(product.id));
}

/** Una publicación conocida por su ruta `/slug/p` (refrescos puntuales; el barrido usa el catálogo). */
export async function fetchDiamondKnownOffer(rawUrl: string, signal?: AbortSignal): Promise<Product | null> {
  let url: URL;
  try { url = new URL(rawUrl); } catch { return null; }
  const slug = url.hostname === 'www.diamondcomputacion.com.ar' && !url.search ? url.pathname.match(/^\/([a-z0-9-]{1,200})\/p$/i)?.[1] : undefined;
  if (!slug) return null;
  const api = new URL(`/api/catalog_system/pub/products/search/${slug}/p`, DIAMOND_STORE.baseUrl);
  const response = await sourceFetch(DIAMOND_STORE.id, api.href, { signal, headers: { Accept: 'application/json', 'User-Agent': SCRAPER_USER_AGENT } },
    2_000_000, ['www.diamondcomputacion.com.ar']);
  const data: unknown = await response.json();
  if (!Array.isArray(data) || data.length > 1) throw new SourceHttpError('invalid-response');
  return data.length ? parseDiamondProduct(data[0], new Date()) : null;
}
