import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { fetchWiztechProducts, resetWiztechCatalogCache } from './wiztech';

vi.mock('../logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('wiztech scraper', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetWiztechCatalogCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('fetchWiztechProducts', () => {
    it('returns empty array when API returns no products', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ Ok: true, Result: [] }),
      }));

      const result = await fetchWiztechProducts('empty', 'procesadores');
      expect(result).toEqual([]);
    });

    it('filters products by category', async () => {
      const mockApiResponse = {
        Ok: true,
        Result: [
          {
            IdProducto: 12345,
            Marca: 'NVIDIA',
            Componente: 'placa de video',
            Modelo: 'RTX 4080 Super 16GB',
            Precio: 1899999,
            Descripcion: 'Placa de Video RTX 4080 Super 16GB',
            HabilitadoWeb: 1,
            Consultar: false,
          },
          {
            IdProducto: 67890,
            Marca: 'AMD',
            Componente: 'procesador',
            Modelo: 'Ryzen 9 7950X',
            Precio: 899999,
            Descripcion: 'Procesador AMD Ryzen 9 7950X',
            HabilitadoWeb: 1,
            Consultar: false,
          },
        ],
      };
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockApiResponse,
      }));

      const result = await fetchWiztechProducts('rtx', 'tarjetas-graficas');
      expect(result.every(p => p.category === 'tarjetas-graficas')).toBe(true);
    });

    it('lee el catálogo una vez para varias búsquedas y sólo da stock con Cantidad', async () => {
      const base = { Marca: 'Zotac', Componente: 'Placa de video', HabilitadoWeb: 1, Consultar: false };
      const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ Ok: true, Result: [
        { ...base, IdProducto: 1521, Modelo: 'RTX 5060 AMP 8GB', Cantidad: null, Precio: 517000, ProductUrl: 'catalogo/producto/placa-de-video/1521/zotac-rtx-5060-amp-8gb' },
        { ...base, IdProducto: 1600, Modelo: 'RTX 5060 Twin Edge 8GB', Cantidad: 5, Precio: 520000, ProductUrl: 'catalogo/producto/placa-de-video/1600/zotac-rtx-5060-twin-edge-8gb' },
        { ...base, IdProducto: 1601, Modelo: 'RTX 5060 Solo 8GB', Cantidad: 2, Precio: 515000, ProductUrl: 'catalogo/producto/placa-de-video/1601/zotac-rtx-5060-solo-8gb' },
      ] }) });
      vi.stubGlobal('fetch', fetchMock);

      const first = await fetchWiztechProducts('rtx 5060', 'tarjetas-graficas');
      await fetchWiztechProducts('rtx 5060 amp', 'tarjetas-graficas');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(Object.fromEntries(first.map(p => [p.name, p.prices[0].stock]))).toEqual({
        'Zotac RTX 5060 AMP 8GB': 'unknown',
        'Zotac RTX 5060 Twin Edge 8GB': 'in-stock',
        'Zotac RTX 5060 Solo 8GB': 'low-stock',
      });
    });
  });
});
