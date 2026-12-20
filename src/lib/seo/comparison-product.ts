import { logger } from '@/lib/logger';
import { readCanonicalProductIdForProductId, readProductDetailByIdFromDatabase } from '@/lib/persistence/product-read';
import { isStableRuntimeMode } from '@/lib/server/runtime-flags';
import type { Product } from '@/lib/types';
import { CANONICAL_LINK_TIMEOUT_MS } from './canonical-product-links';

// La búsqueda sólo elige el modelo. Incluso un resultado ya agrupado puede
// omitir publicaciones recientes que la ficha incorpora por variante exacta.
export async function readComparisonProduct(candidate?: Product, timeoutMs = CANONICAL_LINK_TIMEOUT_MS) {
  if (!candidate || isStableRuntimeMode()) return candidate;
  let id = candidate.id;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let expired = false;
  const readDetail = async () => {
    id = await readCanonicalProductIdForProductId(candidate.id) ?? candidate.id;
    return expired ? null : readProductDetailByIdFromDatabase(id);
  };
  try {
    const detail = await Promise.race([
      readDetail(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          expired = true;
          reject(new Error('Tiempo de lectura agotado'));
        }, timeoutMs);
      }),
    ]);
    if (detail) return detail;
  } catch (error) {
    logger.warn('Ficha no disponible para la comparativa', { id, error: error instanceof Error ? error.message : String(error) });
  } finally {
    if (timer) clearTimeout(timer);
  }
  // Conservar el enlace sin presentar como mínimo una muestra incompleta.
  return { ...candidate, id, prices: [], lowestPrice: 0, highestPrice: 0, averagePrice: 0 };
}
