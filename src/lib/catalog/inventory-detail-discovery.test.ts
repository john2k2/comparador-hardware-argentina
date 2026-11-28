import { expect, it, vi } from 'vitest';
import type { Product } from '@/lib/types';
vi.mock('server-only', () => ({}));
import { acceptInventoryDetail } from './inventory-detail-discovery';
const target = { store_id: 'katech', source_id: '123', url: 'https://katech.com.ar/producto/ram-16gb/', title: 'Memoria RAM Kingston DDR4 16GB' };
const at = Date.now();
const detail = () => ({ id: 'old-slug', name: target.title, category: 'memoria-ram', specs: { SKU: 'store-only' },
  prices: [{ storeId: 'katech', url: target.url, price: 574710, stock: 'in-stock', lastUpdated: new Date(at) }],
}) as unknown as Product;
it('una ficha visible se guarda por ID estable, con precio y hora de esa ficha', () => {
  const accepted = acceptInventoryDetail(target, detail(), at - 1);
  expect(accepted?.id).toBe('katech-api-123');
  expect(accepted?.prices[0]).toMatchObject({ price: 574710, lastUpdated: new Date(at), priceCondition: 'unspecified', sourceIdentity: { title: target.title, storeSku: 'store-only' } });
});
it('conserva la condición special probada por la ficha HTML y no cambia stock ni fecha', () => {
  const product = detail(); product.prices[0].priceCondition = 'special'; product.prices[0].stock = 'unknown';
  expect(acceptInventoryDetail(target, product, at - 1)?.prices[0]).toMatchObject({ priceCondition: 'special', stock: 'unknown', lastUpdated: new Date(at) });
});
it('una presencia de API sin ficha observada no crea una oferta ni un precio nuevo', () => {
  expect(acceptInventoryDetail(target, null, at - 1)).toBeNull();
  expect(acceptInventoryDetail(target, detail(), at + 1)).toBeNull();
});
it('un ID de la ficha distinto al del inventario no se sobrescribe para simular coincidencia', () => {
  const product = detail(); product.specs.SourceListingId = '456';
  expect(acceptInventoryDetail(target, product, at - 1)).toBeNull();
});
it('no acepta otro destino ni una lectura anterior al inicio', () => {
  const wrong = detail(); wrong.prices[0].url = 'https://katech.com.ar/producto/ram-32gb/';
  expect(acceptInventoryDetail(target, wrong, at - 1)).toBeNull();
  expect(acceptInventoryDetail(target, detail(), at + 1)).toBeNull();
});
it('una capacidad contradictoria no crea un producto a partir del inventario antiguo', () => {
  const wrong = detail(); wrong.name = 'Memoria RAM Kingston DDR4 32GB';
  expect(acceptInventoryDetail(target, wrong, at - 1)).toBeNull();
});

it('Qloud: acepta la ficha visible de una tienda con inventario por sitemap, por su ID estable', () => {
  const qloud = { store_id: 'black', source_id: '204675', url: 'https://black.com.ar/placas-de-video/geforce/placa-de-video-asus-prime-rtx-5060-ti-16gb-204675.html', title: 'placa de video asus prime rtx 5060 ti 16gb' };
  const product = { id: 'black-search-id', name: 'Placa De Video ASUS Prime Geforce Rtx 5060 Ti 16GB', category: 'tarjetas-graficas', specs: {},
    prices: [{ storeId: 'black', url: qloud.url, price: 2115694, stock: 'in-stock', lastUpdated: new Date(at) }] } as unknown as Product;
  expect(acceptInventoryDetail(qloud, product, at - 1)).toMatchObject({ id: 'black-api-204675', prices: [{ price: 2115694, stock: 'in-stock' }] });
  expect(acceptInventoryDetail({ ...qloud, store_id: 'mexx' }, product, at - 1)).toBeNull();
});
