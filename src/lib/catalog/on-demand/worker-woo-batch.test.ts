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

it('una URL vieja sin forma de ficha Woo no tumba el grupo: queda como no-observation sin pedirse', async () => {
  mocks.batch.mockClear();
  const products = new Map<string, Product>(), targets = [];
  for (let index = 0; index < 3; index++) {
    products.set(`q${index}`, { id: `q${index}`, category: 'tarjetas-graficas' } as unknown as Product);
  }
  targets.push({ productId: 'q0', storeId: 'maxtecno', url: 'https://maxtecno.com.ar/producto/vga-0/' });
  targets.push({ productId: 'q1', storeId: 'maxtecno', url: 'https://maxtecno.com.ar/placas-de-video/vga-vieja-123456.html' });
  targets.push({ productId: 'q2', storeId: 'maxtecno', url: 'https://maxtecno.com.ar/producto/vga-2/' });
  const context = createKnownOfferContext(true);
  await prepareKnownOfferBatch(products, targets, context);
  const groups = mocks.batch.mock.calls.map(call => ((call as unknown[])[1] as Array<{ url: string }>).map(item => item.url));
  expect(groups).toEqual([['https://maxtecno.com.ar/producto/vga-0/', 'https://maxtecno.com.ar/producto/vga-2/']]);
  expect(context.failures.get('https://maxtecno.com.ar/placas-de-video/vga-vieja-123456.html')).toBe('no-observation');
  expect(context.failures.has('https://maxtecno.com.ar/producto/vga-0/')).toBe(false);
});
