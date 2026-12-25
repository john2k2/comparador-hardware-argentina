/**
 * Variante explícita de una ficha, leída de su clave canónica.
 *
 * Formato de Scrapers (06/12/2026): `procesadores::cpu:<modelo>` y después, en orden fijo y sólo si
 * difieren del estándar de fábrica del modelo, `|packaging=box|oem|box-oem`,
 * `|cooler=excluded|included|conflict` y `|condition=outlet|used|refurbished`. Tray se escribe
 * `oem`. Las claves o valores desconocidos se ignoran: Scrapers puede sumar atributos nuevos.
 */
export type ProductPackaging = 'box' | 'oem' | 'box-oem';
export type ProductCooler = 'excluded' | 'included' | 'conflict';
export type ProductCondition = 'outlet' | 'used' | 'refurbished';

export interface ProductVariant {
  packaging?: ProductPackaging;
  cooler?: ProductCooler;
  condition?: ProductCondition;
}

const PACKAGING: readonly ProductPackaging[] = ['box', 'oem', 'box-oem'];
const COOLER: readonly ProductCooler[] = ['excluded', 'included', 'conflict'];
const CONDITION: readonly ProductCondition[] = ['outlet', 'used', 'refurbished'];

function pick<T extends string>(allowed: readonly T[], value: string): T | undefined {
  return (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
}

export function readProductVariant(canonicalProductKey: string | null | undefined): ProductVariant {
  const variant: ProductVariant = {};
  if (!canonicalProductKey) return variant;
  for (const segment of canonicalProductKey.split('|').slice(1)) {
    const separator = segment.indexOf('=');
    if (separator <= 0) continue;
    const name = segment.slice(0, separator).trim();
    const value = segment.slice(separator + 1).trim();
    if (name === 'packaging') variant.packaging = pick(PACKAGING, value) ?? variant.packaging;
    else if (name === 'cooler') variant.cooler = pick(COOLER, value) ?? variant.cooler;
    else if (name === 'condition') variant.condition = pick(CONDITION, value) ?? variant.condition;
  }
  return variant;
}

export function hasProductVariant(variant: ProductVariant): boolean {
  return Boolean(variant.packaging || variant.cooler || variant.condition);
}

const PACKAGING_LABEL: Record<ProductPackaging, string> = { box: 'Box', oem: 'OEM', 'box-oem': 'Box OEM' };
// `conflict` no se nombra: el título de la tienda se contradice y la ficha queda noindex.
const COOLER_LABEL: Record<ProductCooler, string> = { excluded: 'sin cooler', included: 'con cooler', conflict: '' };
const CONDITION_LABEL: Record<ProductCondition, string> = { outlet: 'outlet', used: 'usado', refurbished: 'reacondicionado' };

/** Texto de la variante para el título, en el orden del nombre canónico: «OEM sin cooler usado». */
export function productVariantLabel(variant: ProductVariant): string {
  return [
    variant.packaging && PACKAGING_LABEL[variant.packaging],
    variant.cooler && COOLER_LABEL[variant.cooler],
    variant.condition && CONDITION_LABEL[variant.condition],
  ].filter(Boolean).join(' ');
}

/**
 * Palabras de variante que las tiendas dejan en el modelo («(OEM) S/Cooler», «TRAY SIN COOLER»).
 * Se quitan sólo cuando la clave declara la variante, para reemplazarlas por el texto estándar.
 */
const VARIANT_WORDS = /\(\s*(?:oem|tray|box|bulk|mpk)\s*\)|\b(?:oem|tray|box|bulk|mpk|outlet|usado|reacondicionado)\b|(?:\b(?:sin|con)\s+|\b[sc]\/\s*)cooler\b/gi;

export function stripVariantWords(model: string): string {
  return model.replace(VARIANT_WORDS, ' ').replace(/\(\s*\)/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

const SCHEMA_CONDITION: Record<ProductCondition, string | undefined> = {
  // Outlet puede ser caja abierta o exhibición con detalles: ni «nuevo» ni «usado» es seguro, así que
  // se omite (itemCondition es opcional para Google).
  outlet: undefined,
  used: 'https://schema.org/UsedCondition',
  refurbished: 'https://schema.org/RefurbishedCondition',
};

/** `itemCondition` de schema.org para las ofertas de la ficha; `undefined` cuando no se sabe. */
export function productVariantItemCondition(variant: ProductVariant): string | undefined {
  return variant.condition ? SCHEMA_CONDITION[variant.condition] : 'https://schema.org/NewCondition';
}
