import type { HardwareCategory, StockStatus } from '@/lib/types';
import { readGuideRamKit } from '@/lib/catalog/guide-ram-kit';

export const DEFAULT_LIMIT = 240;
export const MAX_LIMIT = 1200;
export const EMPTY_RESULT_ERROR_CODES = new Set(['PGRST116']);

// La categoría ya exige que sea un CPU. Su descriptor comercial no debe
// recortar modelos según que la tienda los titule Procesador, Micro o CPU.
export function prepareCatalogQuery(query: string, category?: HardwareCategory): string {
  if (category !== 'procesadores') return query;
  return query.replace(/\b(?:procesador(?:es)?|microprocesador(?:es)?|micro|cpu)\b/gi, ' ')
    .replace(/\s+/g, ' ').trim();
}
// El mapper expone campos explícitos; el comodín anidado permite desplegar antes
// de agregar identity_review sin romper las lecturas del catálogo existente.
export const PRODUCT_SELECT_FIELDS = `
  id,
  name,
  category,
  brand,
  model,
  description,
  image,
  normalized_title,
  canonical_product_key,
  family_key,
  variant_key,
  refresh_priority,
  last_scraped_at,
  last_normalized_at,
  specs,
  lowest_price,
  highest_price,
  average_price,
  created_at,
  updated_at,
  canonical_redirect_id,
  product_prices (*)
`;

export type SharedProductQueryFilters = {
  category?: HardwareCategory;
  minPrice?: number;
  maxPrice?: number;
  searchTerm?: string;
};

export function clampLimit(limit?: number): number {
  if (!limit || !Number.isFinite(limit)) return DEFAULT_LIMIT;
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_LIMIT);
}

export function toNumber(value: number | string | null | undefined, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

export function toDate(value: string | null | undefined): Date {
  if (!value) return new Date();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

export function toStockStatus(value: string | null | undefined): StockStatus {
  if (value === 'in-stock' || value === 'low-stock' || value === 'out-of-stock') return value;
  return 'unknown';
}

export function sanitizeSearchTerm(value: string): string {
  return value
    .replace(/[%,()']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildSearchOrFilter(searchTerm: string): string {
  const tokens = searchTerm.split(/\s+/).filter(Boolean);
  const databaseCandidate = [...tokens].sort((first, second) => {
    const firstHasDigit = /\d/.test(first) ? 1 : 0;
    const secondHasDigit = /\d/.test(second) ? 1 : 0;
    return secondHasDigit - firstHasDigit || second.length - first.length;
  })[0] ?? searchTerm;

  return `name.ilike.%${databaseCandidate}%,brand.ilike.%${databaseCandidate}%,model.ilike.%${databaseCandidate}%,normalized_title.ilike.%${databaseCandidate}%,family_key.ilike.%${databaseCandidate}%,variant_key.ilike.%${databaseCandidate}%`;
}

/** Las guías consultan modelos concretos antes de aplicar su ventana de ocho
 * resultados. Usar sólo «3200» dejaba afuera Mancer Vant entre RAM sin relación. */
export function buildGuideSearchOrFilter(searchTerm: string): string | null {
  const tokens = [...new Set(searchTerm.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .match(/[a-z0-9]+/g) ?? [])];
  if (!tokens.length) return null;
  const fields = ['name', 'brand', 'model', 'normalized_title', 'canonical_product_key'];
  // Cada término puede estar en cualquiera de los campos del resolver de guías;
  // la marca no siempre se repite en el título. Todos los términos son exigidos.
  // Sólo caracteres alfanuméricos entran a la sintaxis PostgREST.
  const clauses = tokens.map((token) => `or(${fields.map((field) => `${field}.ilike.%${token}%`).join(',')})`);
  // catalog_document es generado desde estos campos y tiene un índice GIN.
  // Un término alfanumérico con dígitos no cambia por sus reemplazos de sinónimos.
  // El prefiltro reduce la lectura; todos los requisitos originales permanecen.
  const indexedToken = tokens.filter((token) => token.length >= 3 && /\d/.test(token))
    .sort((first, second) => second.length - first.length)[0];
  if (indexedToken) clauses.unshift(`catalog_document.ilike.%${indexedToken}%`);
  return `and(${clauses.join(',')})`;
}

export function applySharedProductFilters<TQuery>(queryBuilder: TQuery, filters: SharedProductQueryFilters): TQuery {
  let next = queryBuilder as TQuery & {
    eq: (column: string, value: string) => TQuery;
    gte: (column: string, value: number) => TQuery;
    lte: (column: string, value: number) => TQuery;
    or: (expression: string) => TQuery;
  };

  if (filters.category) {
    next = next.eq('category', filters.category) as typeof next;
  }
  if (filters.minPrice !== undefined) {
    next = next.gte('lowest_price', filters.minPrice) as typeof next;
  }
  if (filters.maxPrice !== undefined) {
    next = next.lte('lowest_price', filters.maxPrice) as typeof next;
  }
  if (filters.searchTerm) {
    next = next.or(buildSearchOrFilter(filters.searchTerm)) as typeof next;
  }

  return next;
}


export type GuideCandidateConstraints = {
  name: string;
  exactModel?: string;
  requiresIncludedCooler?: boolean;
};

/** Prefiltros de presentación editorial. No acreditan precio, stock ni identidad
 * de una oferta: el resolver sigue comprobándolos después de la lectura. */
export function buildGuideNameFilters(category: HardwareCategory, spec: GuideCandidateConstraints): {
  include: string[];
  exclude: string[];
} {
  const normalize = (value: string) => value.toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const boundary = (pattern: string) => `(^|[^a-z0-9])(${pattern})([^a-z0-9]|$)`;
  const include: string[] = [];
  const exclude: string[] = [];
  // El texto editorial sólo aporta tokens alfanuméricos, nunca sintaxis regex
  // ni operadores PostgREST. Los separadores se generan aquí.
  const model = normalize(spec.exactModel ?? '').split(' ').filter(Boolean);
  if (model.length) include.push(boundary(model.join('[^a-z0-9]+')));
  const requested = normalize(spec.name);
  if (category === 'procesadores') {
    if (/\bwraith\b/.test(requested)) include.push(boundary('wraith'));
    if (spec.requiresIncludedCooler) {
      include.push(boundary('(con|c)[^a-z0-9]+(cooler|disipador)|(cooler|disipador)[^a-z0-9]+incluid[oa]|wraith[^a-z0-9]+(stealth|spire|prism)'));
      exclude.push(boundary('(sin|no|s)[^a-z0-9]+(cooler|disipador)|no[^a-z0-9]+incluye[^a-z0-9]+(cooler|disipador)|(cooler|disipador)[^a-z0-9]+no[^a-z0-9]+incluid[oa]|(sin|no|s|no[^a-z0-9]+incluye)[^a-z0-9]+(amd[^a-z0-9]+)?wraith'));
    }
  }
  if (category === 'memoria-ram') {
    const generation = requested.match(/\bddr[45]\b/)?.[0];
    const capacity = requested.match(/\b(\d+)gb\b/)?.[1];
    const speed = requested.match(/\b([2-9]\d{3})\s*mhz\b/)?.[1];
    const kit = readGuideRamKit(requested);
    const latency = requested.match(/\bcl\s*(\d{2,3})\b/)?.[1];
    if (generation) include.push(boundary(generation));
    if (capacity) include.push(boundary(`${capacity}gb`));
    if (speed) include.push(boundary(`${speed}([^a-z0-9]*mhz)?`));
    if (kit.state === 'value') include.push(boundary(`${kit.modules}[^a-z0-9]*x[^a-z0-9]*${kit.moduleCapacityGb}[^a-z0-9]*gb`));
    // Una presentación editorial contradictoria no puede desactivar el filtro.
    if (kit.state === 'ambiguous') include.push('^$');
    if (latency) include.push(boundary(`cl[^a-z0-9]*${latency}`));
    if (/\b1 modulo\b/.test(requested)) exclude.push(boundary('[24][^a-z0-9]*x[^a-z0-9]*[0-9]+[^a-z0-9]*gb'));
  }
  return { include, exclude };
}
