import 'server-only';
import { getServerSupabaseServiceClient } from '@/lib/server/supabase-server';
import { isStableRuntimeMode } from '@/lib/server/runtime-flags';
import { getStablePriceDrops } from '@/lib/server/stable-price-drops-fixtures';
import { logger } from '@/lib/logger';
import { DROP_KEY, readDropSnapshot, type DropCardData } from './drop-snapshot';

// El Worker nunca reconstruye el catálogo, ni siquiera ante un fallo o un vencimiento.
export async function readPriceDrops(limit = 60): Promise<DropCardData[] | null> {
  if (isStableRuntimeMode()) return getStablePriceDrops().slice(0, limit);
  try {
    const client = getServerSupabaseServiceClient();
    if (!client) return null;
    const { data, error } = await client.from('api_cache_entries').select('payload,expires_at')
      .eq('cache_key', DROP_KEY).abortSignal(AbortSignal.timeout(3000)).maybeSingle();
    if (error || !data) return null;
    return readDropSnapshot(data.payload, data.expires_at)?.slice(0, limit) ?? null;
  } catch {
    logger.warn('No se pudo leer la muestra de bajas de precio');
    return null;
  }
}
