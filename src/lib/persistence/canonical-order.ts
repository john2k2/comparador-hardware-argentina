/**
 * Orden de las fichas `agrupado-` candidatas a canónica de una misma clave (06/12/2026).
 *
 * Antes se elegía la de `updated_at` más nuevo: cada escritura cambiaba la canónica y Google veía
 * 308 con destinos que saltaban. Ahora la elección queda guardada en `products.canonical_rank`
 * (0 la ganadora de su grupo; la escriben la migración de duplicados y el lote de agrupado) y, sin
 * rank, gana la más vieja. Lo mismo, en el mismo orden, en los cuatro lugares que eligen la canónica:
 * readCanonicalProductIdByKey (product-read.ts), el lector D1, sortCandidates del sitemap y la RPC
 * read_indexable_sitemap_products (`canonical_rank asc nulls last, created_at asc, id asc`).
 */
export type CanonicalOrderInput = { id: string; canonicalRank?: number | null; createdAt: number };

function rank(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : Number.POSITIVE_INFINITY;
}

export function compareCanonicalCandidates(first: CanonicalOrderInput, second: CanonicalOrderInput): number {
  const firstRank = rank(first.canonicalRank), secondRank = rank(second.canonicalRank);
  if (firstRank !== secondRank) return firstRank < secondRank ? -1 : 1;
  if (first.createdAt !== second.createdAt) return first.createdAt < second.createdAt ? -1 : 1;
  // Por código, como en PostgreSQL con collation C; sólo pesa si también empatan en fecha.
  return first.id < second.id ? -1 : first.id > second.id ? 1 : 0;
}
