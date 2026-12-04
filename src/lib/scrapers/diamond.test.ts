import { describe, expect, it, vi } from 'vitest';
import { diamondCategory, fetchDiamondCatalogProducts, parseDiamondProduct } from './diamond';

const item = (overrides: Record<string, unknown> = {}, offer: Record<string, unknown> = {}) => ({
  productId: '3267', productName: 'Procesador AMD Ryzen 7 5800X3D AM4', brand: 'AMD', productReference: '100-100000651WOF',
  link: 'https://www.diamondcomputacion.com.ar/procesador-amd-ryzen-7-5800x3d-am4/p',
  categories: ['/Componentes de PC/Procesadores/AMD/', '/Componentes de PC/Procesadores/', '/Componentes de PC/'],
  items: [{ images: [{ imageUrl: 'https://diamondsystemar.vteximg.com.br/arquivos/ids/1/cpu.png' }],
    sellers: [{ commertialOffer: { Price: 876200, ListPrice: 876200, AvailableQuantity: 1, IsAvailable: true, ...offer } }] }],
  ...overrides,
});
const at = new Date('2026-11-28T17:00:00Z');

describe('Diamond (VTEX)', () => {
  it('toma precio exacto, ID estable y categoría de la ruta; cantidad 1 no es "poco stock"', () => {
    const product = parseDiamondProduct(item(), at);
    expect(product).toMatchObject({ id: 'diamond-api-3267', category: 'procesadores', specs: { SourceListingId: '3267', SKU: '100-100000651WOF' } });
    expect(product?.prices[0]).toMatchObject({ storeId: 'diamond', price: 876200, stock: 'in-stock', lastUpdated: at,
      url: 'https://www.diamondcomputacion.com.ar/procesador-amd-ryzen-7-5800x3d-am4/p' });
  });
  it('no disponible es agotado', () => {
    expect(parseDiamondProduct(item({}, { IsAvailable: false, AvailableQuantity: 0 }), at)?.prices[0].stock).toBe('out-of-stock');
  });
  it('deja afuera insumos y datos dudosos', () => {
    expect(parseDiamondProduct(item({ categories: ['/Insumos Originales/Tintas Originales/'], productName: 'Tinta Epson 504' }), at)).toBeNull();
    expect(parseDiamondProduct(item({ link: 'https://otro.example/cpu/p' }), at)).toBeNull();
    expect(parseDiamondProduct(item({ link: 'https://www.diamondcomputacion.com.ar/cpu/p?utm=1' }), at)).toBeNull();
    expect(parseDiamondProduct(item({}, { Price: 0 }), at)).toBeNull();
    expect(parseDiamondProduct(item({ items: [] }), at)).toBeNull();
  });
  it('mapea las ramas de hardware del árbol de categorías', () => {
    expect(diamondCategory(['/Componentes de PC/Placas de Video/NVIDIA/'])).toBe('tarjetas-graficas');
    expect(diamondCategory(['/Componentes de PC/Discos Rígidos/SSD/'])).toBe('almacenamiento');
    expect(diamondCategory(['/Resmas/'])).toBeNull();
  });

  it('pagina el catálogo con orden explícito para que total y páginas sean coherentes', async () => {
    const urls: string[] = [];
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(JSON.stringify([item()]), { status: 200, headers: { 'content-type': 'application/json', resources: '0-0/1' } });
    });
    try {
      const products = await fetchDiamondCatalogProducts();
      expect(products.map(product => product.id)).toEqual(['diamond-api-3267']);
      expect(urls).toHaveLength(1);
      const url = new URL(urls[0]);
      expect([url.searchParams.get('_from'), url.searchParams.get('_to'), url.searchParams.get('O')]).toEqual(['0', '49', 'OrderByNameASC']);
    } finally {
      fetchMock.mockRestore();
    }
  });

  const pagedCatalog = (pages: Array<{ total: number; items: unknown[] }>) => vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const from = Number(new URL(String(input instanceof Request ? input.url : input)).searchParams.get('_from'));
    const page = pages[from / 50];
    return new Response(JSON.stringify(page.items), { status: 200, headers: { 'content-type': 'application/json', resources: `${from}-${from + 49}/${page.total}` } });
  });
  const cpu = (id: number, price = 100_000) => item({ productId: String(id), productName: `Procesador AMD Ryzen 5 ${5000 + id} AM4`,
    link: `https://www.diamondcomputacion.com.ar/procesador-${id}/p` }, { Price: price });
  const filler = (from: number, to: number) => Array.from({ length: to - from }, (_, index) => cpu(from + index));

  it('tolera una deriva chica del catálogo en vivo y descarta sólo el repetido con datos distintos', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    // Un alta a mitad de lectura: el total sube de 60 a 61 y la página 2 repite el 49 (igual) y el 48 (otro precio).
    const fetchMock = pagedCatalog([{ total: 60, items: filler(0, 50) }, { total: 61, items: [cpu(48, 90_000), cpu(49), ...filler(50, 59)] }]);
    try {
      const read = fetchDiamondCatalogProducts();
      await vi.runAllTimersAsync();
      const ids = (await read).map(product => product.id);
      expect(ids).toHaveLength(58);
      expect(ids).toContain('diamond-api-49');
      expect(ids).not.toContain('diamond-api-48');
    } finally {
      fetchMock.mockRestore(); vi.useRealTimers();
    }
  });

  it('rechaza una deriva mayor que la tolerancia', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const fetchMock = pagedCatalog([{ total: 60, items: filler(0, 50) }, { total: 70, items: filler(50, 60) }]);
    try {
      const read = fetchDiamondCatalogProducts().catch((error: unknown) => error);
      await vi.runAllTimersAsync();
      expect(await read).toMatchObject({ reason: 'invalid-response' });
    } finally {
      fetchMock.mockRestore(); vi.useRealTimers();
    }
  });
});
