import { extractGpuBoardAttributes, normalizeIdentityText, parseCpuModelSignature, parseGpuChipSignature } from '@/lib/product-identity';
import { exactListingProofMatches, type ExactListingProof } from './exact-listing-proof';
import { createBoundedIdentityTextMemo } from '@/lib/identity-text-memo';
import { exactSsdAttributes } from './storage-identity';
import { exactRamAttributes } from './ram-identity';
import { captureRamSpecs, planRamEnrichment, type RamSubject } from './ram-enrichment';
import { listingReference } from '@/lib/scrapers/listing-reference';
import { CPU_BOX_WITHOUT_COOLER, cpuBoxCoolerKey } from './cpu-box-cooler';
import type { OfferSourceIdentity } from '@/lib/types';

export type ManufacturerRamProof = { version: 2; method: 'manufacturer-ram'; mpn: string;
  target: { title: string; sku: string; specs: Record<string, string | number> };
  source: { title: string; sku: string; specs: Record<string, string | number> };
  binding: { storeId: 'compragamer'; url: string; listingRef: string }; attributes: Record<string, string> };
export type OfferAttributeProof = { version: 1; method: 'exact-attributes'; attributes: Record<string, string> } | ManufacturerRamProof | ExactListingProof;
type ProofContext = { targetSpecs?: Record<string, unknown>; sourceIdentity?: OfferSourceIdentity; url?: string };
function stableJson(value: unknown): string {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`).join(',')}}`
    : JSON.stringify(value) ?? 'undefined';
}

/** Los títulos siguen siendo originales; el enriquecimiento tiene un método separado. */
export function proveManufacturerRamAttributes(target: RamSubject, source: RamSubject,
  binding: { storeId: string; url: string; listingRef: string }): ManufacturerRamProof | null {
  if (binding.storeId !== 'compragamer' || listingReference(binding.storeId, binding.url) !== binding.listingRef
    || typeof target.title !== 'string' || typeof source.title !== 'string' || target.title.length > 400 || source.title.length > 400
    || typeof target.sku !== 'string' || typeof source.sku !== 'string') return null;
  const targetSpecs = captureRamSpecs(target.specs), sourceSpecs = captureRamSpecs(source.specs);
  if (!targetSpecs || !sourceSpecs || targetSpecs.SKU !== target.sku || sourceSpecs.SKU !== source.sku) return null;
  const capturedTarget = { title: target.title, sku: target.sku, specs: targetSpecs };
  const capturedSource = { title: source.title, sku: source.sku, specs: sourceSpecs };
  const plan = planRamEnrichment({ manufacturerMpn: target.sku, target: capturedTarget, source: capturedSource });
  if (!plan.ok) return null;
  return { version: 2, method: 'manufacturer-ram', mpn: plan.mpn, target: capturedTarget, source: capturedSource,
    binding: { storeId: 'compragamer', url: binding.url, listingRef: binding.listingRef }, attributes: plan.target.attributes };
}

/**
 * Cooler no declarado que igual se sabe «sin cooler» (06/12/2026): un tray u OEM nunca lo trae, y los
 * modelos de CPU_BOX_WITHOUT_COOLER tampoco en caja, según la ficha del fabricante. Sólo completa una
 * ausencia; un cooler declarado en el título prevalece. Nunca deduce «con cooler».
 */
function impliedCpuCoolerExcluded(name: string, packaging: string): boolean {
  if (/\b(?:tray|oem)\b/.test(packaging)) return true;
  const chip = parseCpuModelSignature(name);
  return Boolean(chip && chip.family !== 'unknown' && CPU_BOX_WITHOUT_COOLER.has(cpuBoxCoolerKey(chip.family, chip.number, chip.suffixes)));
}

export function cpuVariantAttributes(name: string): Record<string, string> {
  return cpuVariantMemo(name);
}
const cpuVariantMemo=createBoundedIdentityTextMemo(cpuVariantAttributesUncached,value=>({...value}),128);
const CPU_COOLER_EXCLUDED=/\b(?:sin|no|s) (?:cooler|disipador)\b|\bno incluye (?:cooler|disipador)\b/;
const CPU_COOLER_INCLUDED=/\b(?:con|c) (?:cooler|disipador)\b|\b(?:cooler|disipador) incluid[oa]\b|\bwraith (?:stealth|spire|prism)\b/;
/** El título declara el cooler (con, sin o ambos), sin contar lo implícito por modelo o empaque. */
function declaredCpuCooler(name: string): boolean {
  const text=normalizeIdentityText(name);
  return CPU_COOLER_EXCLUDED.test(text)||CPU_COOLER_INCLUDED.test(text);
}
function cpuVariantAttributesUncached(name: string): Record<string, string> {
  const text=normalizeIdentityText(name);
  const excluded=CPU_COOLER_EXCLUDED.test(text);
  const included=CPU_COOLER_INCLUDED.test(text);
  const packaging=[...new Set(text.match(/\b(box|tray|oem)\b/g)??[])].sort().join('-');
  return {
    packaging,
    cooler:excluded&&included?'conflict':excluded?'excluded':included?'included':impliedCpuCoolerExcluded(name,packaging)?'excluded':'',
    condition:/\boutlet\b/.test(text)?'outlet':/\b(usado|used)\b/.test(text)?'used':/\b(reacondicionado|refurbished)\b/.test(text)?'refurbished':'',
  };
}

/**
 * Tipo de memoria que el chip determina sin variantes conocidas (04/12/2026). Espejo SQL en
 * catalog_exact_offer_attributes. Muestra pública: unas 25 de 1.100 ofertas frescas de GPU
 * quedaban sin prueba sólo porque un título decía GDDR7 y el otro lo omitía.
 * Fuera a propósito: RTX 5050 (GDDR6 en escritorio) y RX 9060 sin XT.
 */
export function impliedGpuMemoryType(family: string, model: string, suffixes: readonly string[]): string {
  const suffix = suffixes.join('-');
  if (family === 'rtx' && ['5060', '5070', '5080', '5090'].includes(model) && (suffix === '' || suffix === 'ti')) return 'gddr7';
  if (family === 'rx' && ((model === '9060' && suffix === 'xt') || (model === '9070' && (suffix === '' || suffix === 'xt')))) return 'gddr6';
  return '';
}

/** Omisiones y coincidencias aproximadas requieren revisión; nunca se inventa un score. */
export function exactOfferAttributes(name: string, category: string): Record<string, string> | null {
  if(typeof name!=='string'||typeof category!=='string')return exactOfferAttributesUncached(name,category);
  return exactAttributesMemo(JSON.stringify([name,category]));
}
// Sólo texto inmutable. No memoriza SKU, prueba, stock, fecha ni elegibilidad.
const exactAttributesMemo=createBoundedIdentityTextMemo((key:string)=>{
  const [name,category]=JSON.parse(key) as [string,string];return exactOfferAttributesUncached(name,category);
},value=>value?{...value}:null,256);
function exactOfferAttributesUncached(name: string, category: string): Record<string, string> | null {
  const text = normalizeIdentityText(name);
  if (category !== 'memoria-ram' && /\b(combo|pc gamer|computadora|notebook|laptop|bundle)\b/.test(text)) return null;
  if (category === 'procesadores') {
    const chip = parseCpuModelSignature(name);
    if (!chip || chip.family === 'unknown' || chip.family === 'ryzen') return null;
    const variant=cpuVariantAttributes(name);
    if(variant.cooler==='conflict') return null;
    return { family: chip.family, model: chip.number, suffixes: chip.suffixes.join('-'), ...variant };
  }
  if (category === 'tarjetas-graficas') {
    const chip = parseGpuChipSignature(name), board = extractGpuBoardAttributes(name);
    const memory = text.match(/\b(?:o)?(\d{1,2})\s*gb\b/)?.[1];
    if (!chip || !board.brand || !board.series || !memory) return null;
    const attributes: Record<string, string> = { family: chip.family, model: chip.number, suffixes: chip.suffixes.join('-'), memory,
      ...Object.fromEntries(Object.entries(board).map(([key, value]) => [key, value ?? ''])) };
    // Sólo completa una ausencia: un tipo explícito distinto sigue siendo otra clave.
    if (!attributes.memoryType) attributes.memoryType = impliedGpuMemoryType(chip.family, chip.number, chip.suffixes);
    return attributes;
  }
  if (category === 'memoria-ram') return exactRamAttributes(name);
  if (category === 'almacenamiento') return exactSsdAttributes(name);
  return null;
}

export function proveOfferAttributes(name: string, category: string, sourceTitle: string): Extract<OfferAttributeProof,{method:'exact-attributes'}> | null {
  const target = exactOfferAttributes(name, category), source = exactOfferAttributes(sourceTitle, category);
  if (!target || !source || JSON.stringify(target) !== JSON.stringify(source)) return null;
  return { version: 1, method: 'exact-attributes', attributes: target };
}

export function attributeProofMatches(proof: OfferAttributeProof | undefined, name: string, category: string, title: string, context?: ProofContext): boolean {
  if (proof?.version === 3 && proof.method === 'exact-listing') {
    return Boolean(context && title === context.sourceIdentity?.title
      && exactListingProofMatches(proof, {name,category,specs:context.targetSpecs}, context.sourceIdentity, context.url));
  }
  if (proof?.version === 2 && proof.method === 'manufacturer-ram') {
    if (category !== 'memoria-ram' || !context?.targetSpecs || !context.sourceIdentity || !context.url
      || !proof.target || !proof.source || !proof.binding || !proof.attributes
      || typeof proof.target.title !== 'string' || typeof proof.source.title !== 'string'
      || normalizeIdentityText(proof.target.title) !== normalizeIdentityText(name)
      || proof.source.title !== title || context.sourceIdentity.title !== title
      || context.targetSpecs.SKU !== proof.mpn || context.sourceIdentity.storeSku !== proof.mpn
      || proof.target.sku !== proof.mpn || proof.source.sku !== proof.mpn
      || proof.binding.url !== context.url || proof.binding.listingRef !== context.sourceIdentity.listingRef) return false;
    if (context.sourceIdentity.sourceId !== undefined && context.sourceIdentity.sourceId !== proof.binding.listingRef.split(':').at(-1)) return false;
    const expected = proveManufacturerRamAttributes(proof.target, proof.source, proof.binding);
    const current = proveManufacturerRamAttributes({ title: name, sku: String(context.targetSpecs.SKU), specs: context.targetSpecs },
      proof.source, proof.binding);
    return Boolean(expected && current && stableJson(expected) === stableJson(proof)
      && JSON.stringify(current.attributes) === JSON.stringify(expected.attributes));
  }
  const expected = proveOfferAttributes(name, category, title);
  if (!expected || !proof || proof.version !== 1 || proof.method !== 'exact-attributes' || !proof.attributes) return false;
  const same = (attributes: Record<string, string>) => {
    const keys = Object.keys(attributes);
    return keys.length === Object.keys(proof.attributes).length && keys.every(key => proof.attributes[key] === attributes[key]);
  };
  if (same(expected.attributes)) return true;
  // Pruebas guardadas antes de la memoria implícita (04/12/2026): valen si ningún título trae el
  // tipo explícito, es decir, si coinciden con el cálculo anterior. Un tipo explícito no entra acá.
  if (category === 'tarjetas-graficas') return proof.attributes.memoryType === ''
    && !extractGpuBoardAttributes(name).memoryType && !extractGpuBoardAttributes(title).memoryType
    && same({ ...expected.attributes, memoryType: '' });
  // Pruebas guardadas antes del cooler implícito (06/12/2026): con cooler '' valen si ningún título
  // declara el cooler, es decir, si el «sin cooler» actual sale sólo de la tabla o del tray/OEM. Un
  // cooler declarado en cualquiera de los dos títulos no entra acá.
  return category === 'procesadores' && proof.attributes.cooler === '' && expected.attributes.cooler === 'excluded'
    && !declaredCpuCooler(name) && !declaredCpuCooler(title) && same({ ...expected.attributes, cooler: '' });
}
