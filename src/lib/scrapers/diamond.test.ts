import { describe, expect, it } from 'vitest';
import { diamondCategory, parseDiamondProduct } from './diamond';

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
});
