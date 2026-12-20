import { writeFile } from 'node:fs/promises';
import { getServerSupabaseServiceClient } from '../../src/lib/server/supabase-server';
import { refreshPriceDrops } from '../../src/lib/offers/price-drops-producer';

const [output] = process.argv.slice(2);
if (process.env.CATALOG_REQUESTED_RUNNER !== '1') throw new Error('REFRESH_RUNNER_REQUIRED');
const started = Date.now();
let result;
try {
  const client = getServerSupabaseServiceClient();
  if (!client) throw new Error('OFFERS_DATABASE_UNAVAILABLE');
  result = await refreshPriceDrops(client);
} catch (error) {
  const code = error instanceof Error && /^OFFERS_[A-Z_]+$/.test(error.message) ? error.message : 'OFFERS_REFRESH_FAILED';
  result = { status: 'failed', code };
  process.exitCode = 1;
}
await writeFile(output, JSON.stringify({ ...result, durationMs: Date.now() - started }, null, 2));
