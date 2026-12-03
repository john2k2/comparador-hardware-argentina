import { readCanonicalProductIdForProductId } from '@/lib/persistence/product-read';
import { isStableRuntimeMode } from '@/lib/server/runtime-flags';
import { logger } from '@/lib/logger';

// Guías y comparativas enlazan la ficha del producto que eligieron (03/12/2026: cg-10535,
// rockethard-api-164885, maximus-19491-…). Esas fichas no agrupadas son noindex y redirigen con 308
// al agrupado canónico: Google gasta un rastreo en la redirección y el enlace no suma a la ficha
// que sí se indexa. Se enlaza directo al mismo destino que usaría la redirección de la ficha
// (readCanonicalProductIdForProductId). Sin agrupado canónico, el enlace queda como estaba.

/** Una lectura lenta no puede demorar la guía: sin respuesta a tiempo, el enlace queda como estaba. */
export const CANONICAL_LINK_TIMEOUT_MS = 1_500;

async function readCanonicalWithin(id: string, timeoutMs: number): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      readCanonicalProductIdForProductId(id),
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs); }),
    ]);
  } catch (error) {
    logger.warn('Ficha canónica no disponible para un enlace editorial', { id, error: error instanceof Error ? error.message : String(error) });
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Devuelve, para cada id que la ficha redirigiría, el id de la ficha canónica.
 * Los ids sin redirección no aparecen: el llamador conserva el suyo.
 */
export async function resolveCanonicalProductIds(
  ids: ReadonlyArray<string | null | undefined>,
  timeoutMs = CANONICAL_LINK_TIMEOUT_MS,
): Promise<Record<string, string>> {
  // En modo estable (E2E) las fichas salen de fixtures: no se consulta la base.
  if (isStableRuntimeMode()) return {};
  const unique = [...new Set(ids.filter((id): id is string => typeof id === 'string' && id.length > 0))];
  const resolved = await Promise.all(unique.map(async (id) => [id, await readCanonicalWithin(id, timeoutMs)] as const));
  return Object.fromEntries(resolved.filter((entry): entry is readonly [string, string] => Boolean(entry[1]) && entry[1] !== entry[0]));
}

