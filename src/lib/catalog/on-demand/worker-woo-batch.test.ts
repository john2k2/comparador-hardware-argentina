import { expect, it, vi } from 'vitest';
import type { Product } from '@/lib/types';
const mocks = vi.hoisted(() => ({ batch: vi.fn(async () => [] as Product[]) }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/supabase-server', () => ({ getServerSupabaseServiceClient: () => null }));
vi.mock('@/lib/scrapers/woocommerce-known-batch', () => ({ WOO_BATCH_STORES: new Set(['maxtecno']), fetchWooStoreKnownBatch: mocks.batch }));
import { createKnownOfferContext, prepareKnownOfferBatch } from './worker';

it('parte en grupos de 24 las publicaciones de una tienda WooCommerce compartida', async () => {
  const products = new Map<string, Product>(), targets = [];
  for (let index = 0; index < 30; index++) {
    products.set(`p${index}`, { id: `p${index}`, category: 'memoria-ram' } as unknown as Product);
    targets.push({ productId: `p${index}`, storeId: 'maxtecno', url: `https://maxtecno.com.ar/producto/ram-${index}/` });
  }
  await prepareKnownOfferBatch(products, targets, createKnownOfferContext(true));
  expect(mocks.batch.mock.calls.map(call => (call as unknown[])[1] as unknown[]).map(group => group.length)).toEqual([24, 6]);
});
