import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DROP_KEY, DROP_TTL, readDropSnapshot } from './drop-snapshot';
import { readPriceDrops } from './price-drops-reader';
import { refreshPriceDrops } from './price-drops-producer';

const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/runtime-flags', () => ({ isStableRuntimeMode: () => false }));
vi.mock('@/lib/server/supabase-server', () => ({
  getServerSupabaseServiceClient: () => ({ from }),
  getServerSupabaseReadClient: () => ({ rpc }),
}));

const now = Date.parse('2026-12-20T00:15:00Z');
const expires = new Date(now + DROP_TTL).toISOString();
const card = {
  product: { id: 'cpu', name: 'AMD Ryzen 9 7900X', category: 'procesadores' },
  storeId: 'noxie', storeName: 'Noxie Store', today: 620000, typical: 684689.67, min30: 620000, days: 30,
  observedAt: now - 3600000, supportingAt: now - 7200000,
  url: 'https://noxiestore.com/procesadores/amd/procesador-amd-ryzen-9-7900x-12-nucleos-am5-s-cooler-y-c-video-28595.html',
};
const payload = { generatedAt: now, cards: [card] };

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now); });
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

it('lee una fila y reconstruye la fecha, el mínimo y la baja sin consultas de catálogo', async () => {
  const eq = vi.fn().mockReturnThis();
  const maybeSingle = vi.fn().mockResolvedValueOnce({ data: { payload, expires_at: expires } })
    .mockResolvedValueOnce({ data: null }).mockRejectedValueOnce(new Error('timeout'));
  from.mockReturnValue({ select: vi.fn().mockReturnThis(), eq, abortSignal: vi.fn().mockReturnThis(), maybeSingle });
  const result = await readPriceDrops();
  expect(from).toHaveBeenCalledExactlyOnceWith('api_cache_entries');
  expect(eq).toHaveBeenCalledExactlyOnceWith('cache_key', DROP_KEY);
  expect(result?.[0]).toMatchObject({ today: 620000, lowest30: true, observedAt: new Date(card.observedAt) });
  expect(result?.[0].dropPercent).toBeCloseTo(0.09448);
  expect(await readPriceDrops()).toBeNull();
  expect(await readPriceDrops()).toBeNull();
  expect(rpc).not.toHaveBeenCalled();
});

it('distingue muestra vacía, vencida y corrupta, sin volver al mínimo de otra ficha', () => {
  expect(readDropSnapshot({ ...payload, cards: [] }, expires)).toEqual([]);
  expect(readDropSnapshot(payload, new Date(now).toISOString())).toBeNull();
  expect(readDropSnapshot(payload, new Date(now + 2 * DROP_TTL).toISOString(), now + DROP_TTL)).toBeNull();
  for (const patch of [{ today: 360191, typical: 358999.12 }, { days: 4 }, { url: 'https://example.org/otro' }]) {
    expect(readDropSnapshot({ ...payload, cards: [{ ...card, ...patch }] }, expires)).toBeNull();
  }
});

it.each(['observedAt', 'supportingAt'])('retira la baja si vence %s aun con la caché vigente', key => {
  const sample = { ...payload, cards: [{ ...card, [key]: now - 86400000 }, card] };
  expect(readDropSnapshot(sample, expires, now + 1)).toHaveLength(1);
});

it('un error del ranking no pisa la última muestra válida', async () => {
  rpc.mockReturnValue({ abortSignal: async () => ({ error: 'timeout' }) });
  await expect(refreshPriceDrops({ from } as never)).rejects.toThrow('OFFERS_READ_FAILED');
  expect(from).not.toHaveBeenCalled();
});
