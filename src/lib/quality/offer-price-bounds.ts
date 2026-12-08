// Límites de precio plausibles por categoría (ARS), espejo de public.catalog_offer_price_plausible
// (migración 20261208130000). Un precio fuera del rango no es comparable: no entra en la tarjeta,
// la ficha ni los resúmenes, pero la oferta, su historial y su observación se conservan.
//
// Evidencia (copia del catálogo del 21/10/2026): 216 ofertas sobre $30 M y precios de hasta
// $714.999.709.999 por dos precios pegados ("13990" + "17490" → $1.399.017.490 en un combo de
// teclado y mouse de Logg; Gaming City con 118 casos). El filtro de outliers de price-utils.ts
// sólo actúa con dos tiendas o más, y el 86 % de las fichas tiene una sola.
// Los techos dejan unas 2,5 veces de margen sobre lo legítimo más caro visto en cada categoría
// (RTX 5090 a $10,6 M; workstations a $15,9 M; servidores, UPS y storage HPE hasta $49,4 M en
// periféricos y almacenamiento). Revisarlos si la inflación los acerca: se cambian acá y en SQL.
// Sin piso: los renglones de $1 y los servicios ("No Agregar Monitor", "Armado de PC") se
// sacan por nombre, no por precio, porque un accesorio legítimo puede costar poco.

/** min es exclusivo cuando vale 0 (precio positivo); max es inclusivo. */
export type PriceBounds = { min: number; max: number };

export const OFFER_PRICE_BOUNDS: Record<string, PriceBounds> = {
  'procesadores': { min: 0, max: 25_000_000 },
  'tarjetas-graficas': { min: 0, max: 25_000_000 },
  'motherboards': { min: 0, max: 15_000_000 },
  'memoria-ram': { min: 0, max: 20_000_000 },
  'almacenamiento': { min: 0, max: 80_000_000 },
  'fuentes-alimentacion': { min: 0, max: 8_000_000 },
  'gabinetes': { min: 0, max: 8_000_000 },
  'refrigeracion': { min: 0, max: 8_000_000 },
  'computadoras': { min: 0, max: 80_000_000 },
  'perifericos': { min: 0, max: 80_000_000 },
};

/** Cualquier categoría desconocida usa el rango más amplio. */
export const DEFAULT_OFFER_PRICE_BOUNDS: PriceBounds = { min: 0, max: 80_000_000 };

export function isPlausibleOfferPrice(price: number, category?: string | null): boolean {
  if (!Number.isFinite(price) || price <= 0) return false;
  const bounds = (category && OFFER_PRICE_BOUNDS[category]) || DEFAULT_OFFER_PRICE_BOUNDS;
  return price >= bounds.min && price <= bounds.max;
}
