import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Product } from '@/lib/types';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/lib/server/supabase-server', () => ({
  getServerSupabaseReadClient: () => ({ rpc }),
}));

import { historyOfferUrls, readProductPriceHistory } from './product-price-history';

const product = {
  id: 'agrupado-gpu', name: 'Placa de video Gigabyte RTX 5060 Eagle 8GB', category: 'tarjetas-graficas', brand: 'Gigabyte', model: 'RTX 5060',
  specs: {}, lowestPrice: 0, highestPrice: 0, averagePrice: 0, createdAt: new Date(), updatedAt: new Date(),
  prices: [
    { storeId: 'mexx', storeName: 'Mexx', url: 'https://www.mexx.com.ar/productos-rubro/placas-de-video/gigabyte-rtx-5060-eagle-8gb/', price: 600000, stock: 'out-of-stock', installment: null, lastUpdated: new Date() },
    { storeId: 'mexx', storeName: 'Mexx', url: '', price: 1, stock: 'in-stock', installment: null, lastUpdated: new Date() },
  ],
} as unknown as Product;

describe('readProductPriceHistory', () => {
  beforeEach(() => rpc.mockReset());

  it('pide el historial de las publicaciones aceptadas aunque hoy estén agotadas', () => {
    expect(historyOfferUrls(product)).toEqual([product.prices[0].url]);
  });

  it('convierte las filas y descarta las malformadas', async () => {
    rpc.mockReturnValue({ abortSignal: () => Promise.resolve({ data: [
      { store_id: 'mexx', offer_url: 'u', price: '599999.50', recorded_at: '2026-11-20T00:00:00Z' },
      { store_id: 'mexx', offer_url: 'u', price: 'x', recorded_at: '2026-11-20T00:00:00Z' },
      null,
    ], error: null }) });
    await expect(readProductPriceHistory(product)).resolves.toEqual([
      { storeId: 'mexx', offerUrl: 'u', price: 599999.5, recordedAt: '2026-11-20T00:00:00Z' },
    ]);
    expect(rpc).toHaveBeenCalledWith('product_price_history', { p_product_id: 'agrupado-gpu', p_offer_urls: [product.prices[0].url] });
  });

  it('sin la función (migración pendiente) la ficha sigue sin el bloque', async () => {
    rpc.mockReturnValue({ abortSignal: () => Promise.resolve({ data: null, error: { message: 'Could not find the function' } }) });
    await expect(readProductPriceHistory(product)).resolves.toBeNull();
  });
});
