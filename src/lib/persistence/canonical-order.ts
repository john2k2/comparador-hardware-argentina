/**
 * Elección estable de la ficha canónica entre fichas `agrupado-` duplicadas (06/12/2026).
 *
 * Antes se elegía, por clave, la de `updated_at` más nuevo: cada escritura cambiaba la canónica y
 * Google veía 308 que saltaban de destino. Ahora:
 * - una ficha duplicada guarda en `products.canonical_redirect_id` el id de su ganadora (lo escribe la
 *   migración de duplicados, con lista explícita) y nunca es candidata a canónica;
 * - entre las demás fichas de una clave gana la más vieja (`created_at asc`) y después el id.
 * El mismo orden en los cinco lugares que eligen la canónica: readCanonicalProductIdByKey
 * (product-read.ts), el lector D1 (ficha e indexableSql), sortCandidates del sitemap y la RPC
 * read_indexable_sitemap_products (`where canonical_redirect_id is null order by created_at, id`).
 */
export type CanonicalOrderInput = { id: string; createdAt: number };

/** Una fecha que falta o no es un número va al final, igual que `nulls last` en SQL. */
function finiteOrLast(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : Number.POSITIVE_INFINITY;
}

export function compareCanonicalCandidates(first: CanonicalOrderInput, second: CanonicalOrderInput): number {
  // Sin finiteOrLast, Date.parse inválido (NaN) daba 1 en los dos sentidos y el sort quedaba indefinido.
  const firstCreated = finiteOrLast(first.createdAt), secondCreated = finiteOrLast(second.createdAt);
  if (firstCreated !== secondCreated) return firstCreated < secondCreated ? -1 : 1;
  // Por código, como en PostgreSQL con collation C; sólo pesa si también empatan en fecha.
  return first.id < second.id ? -1 : first.id > second.id ? 1 : 0;
}
