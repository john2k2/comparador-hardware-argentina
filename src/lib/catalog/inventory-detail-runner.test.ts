import { beforeEach, expect, it, vi } from 'vitest';
import type { Product } from '@/lib/types';
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), update: vi.fn(), detail: vi.fn(), woo: vi.fn(), persist: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/supabase-server', () => ({ getServerSupabaseServiceClient: () => ({
  rpc: mocks.rpc, from: () => ({ update: () => ({ eq: mocks.update }) }) }) }));
vi.mock('@/lib/scrapers/known-product-detail', () => ({ fetchKnownProductDetail: mocks.detail }));
vi.mock('@/lib/scrapers/woocommerce-shared', () => ({ fetchWooCommerceKnownOffer: mocks.woo }));
vi.mock('@/lib/persistence/product-catalog', () => ({ persistProductsSnapshot: mocks.persist }));
vi.mock('@/lib/scrapers/store-crawl-delay', () => ({ storeSpacingMs: () => 0 }));
import { runInventoryDetailDiscovery } from './inventory-detail-discovery';

const target = (store: string, id: string, url: string) => ({ store_id: store, source_id: id, url, title: 'placa de video rtx 5060' });
const page = (store: string, url: string) => ({ id: 'x', name: 'Placa de video RTX 5060', category: 'tarjetas-graficas', specs: {},
  prices: [{ storeId: store, url, price: 1000, stock: 'in-stock', lastUpdated: new Date(Date.now() + 1000) }] }) as unknown as Product;

beforeEach(() => {
  vi.resetAllMocks();
  process.env.CATALOG_REQUESTED_RUNNER = '1';
  mocks.update.mockResolvedValue({ error: null });
  mocks.persist.mockResolvedValue(undefined);
});

it('procesa cada tienda de la tanda y pide otra hasta vaciar la cola', async () => {
  const black = target('black', '1', 'https://black.com.ar/placa-1.html'), net = target('netgaming', '2', 'https://netgaming.ar/placa-2.html');
  mocks.rpc.mockImplementation(async (name: string) => name === 'finish_catalog_inventory_detail' ? { data: true, error: null } : { data: [], error: null });
  mocks.rpc.mockImplementationOnce(async () => ({ data: [black, net], error: null }));
  mocks.detail.mockImplementation(async (url: string) => page(url.includes('black') ? 'black' : 'netgaming', url));
  const result = await runInventoryDetailDiscovery({ maxRunMs: 60_000 });
  expect(result).toMatchObject({ status: 'completed', attempted: 2, imported: 2, rounds: 1 });
  expect(mocks.detail).toHaveBeenCalledTimes(2);
  expect(mocks.rpc.mock.calls.filter(([name]) => name === 'claim_catalog_inventory_details')).toHaveLength(2);
  expect(mocks.update).toHaveBeenCalled();
});

it('un error al reclamar la primera tanda no lee fichas', async () => {
  mocks.rpc.mockResolvedValue({ data: null, error: { message: 'x' } });
  expect(await runInventoryDetailDiscovery({ maxRunMs: 60_000 })).toMatchObject({ status: 'failed', code: 'REFRESH_DETAIL_CLAIM_FAILED', attempted: 0 });
  expect(mocks.detail).not.toHaveBeenCalled();
});
