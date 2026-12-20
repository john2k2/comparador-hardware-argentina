import { describe, expect, it } from 'vitest';
import type { ProductPrice } from '@/lib/types';
import { CATALOG_OFFER_FRESH_MS, OFFER_FRESH_MS } from '@/lib/price-freshness';
import { resolveComparisonPricing } from './comparison-pricing';

function offer(overrides: Partial<ProductPrice> & Pick<ProductPrice, 'storeId' | 'price'>): ProductPrice {
  return {
    storeName: overrides.storeName ?? overrides.storeId,
    url: `https://www.${overrides.storeId}.com.ar/productos/placa`,
    stock: 'in-stock',
    installment: null,
    lastUpdated: new Date(),
    ...overrides,
  };
}

describe('resolveComparisonPricing', () => {
  it('conserva una referencia de catálogo de 4 h sin elegirla como ganadora de compra', () => {
    const pricing = resolveComparisonPricing({
      product1Name: 'RTX 4060', product2Name: 'RX 7600',
      product1Prices: [offer({storeId:'old',price:100_000,lastUpdated:new Date(Date.now()-OFFER_FRESH_MS-60*60*1000)})],
      product2Prices: [offer({storeId:'current',price:120_000})],
    });
    expect(pricing.side1.bestPrice).toBe(100_000);
    expect(pricing.storeCount).toBe(2);
    expect(pricing.priceDiff).toBe(20_000);
    expect(pricing.canDeclareWinner).toBe(false);
    expect(pricing.cheaperName).toBeNull();
  });
  it('no declara ganador con precios antiguos o sin una fecha de observación válida', () => {
    const pricing = resolveComparisonPricing({
      product1Name: 'RTX 4060', product2Name: 'RX 7600',
      product1Prices: [offer({ storeId: 'old', price: 1, lastUpdated: new Date(Date.now() - CATALOG_OFFER_FRESH_MS - 1) }), offer({ storeId: 'invalid', price: 2, lastUpdated: new Date(NaN) })],
      product2Prices: [offer({ storeId: 'current', price: 10 })],
    });
    expect(pricing.side1.offerCount).toBe(0);
    expect(pricing.canDeclareWinner).toBe(false);
    expect(pricing.side2.offerCount).toBe(1);
  });
  it('no declara ganador ni delta cuando un lado no tiene ofertas en stock', () => {
    const pricing = resolveComparisonPricing({
      product1Name: 'RTX 4060',
      product2Name: 'RX 7600',
      product1Prices: [],
      product2Prices: [offer({ storeId: 'shopgamer', storeName: 'ShopGamer', price: 957_728 })],
    });

    expect(pricing.canDeclareWinner).toBe(false);
    expect(pricing.cheaperName).toBeNull();
    expect(pricing.priceDiff).toBeNull();
    expect(pricing.side1.offerCount).toBe(0);
    expect(pricing.side2.offerCount).toBe(1);
    expect(pricing.side2.bestPrice).toBe(957_728);
    expect(pricing.storeCoverageCopy).not.toMatch(/20/);
  });

  it('no deja que un precio 0 o un OOS gane como más barato', () => {
    const pricing = resolveComparisonPricing({
      product1Name: 'RTX 4060',
      product2Name: 'RX 7600',
      product1Prices: [
        offer({ storeId: 'ghost', price: 0 }),
        offer({ storeId: 'oos', price: 100_000, stock: 'out-of-stock' }),
      ],
      product2Prices: [offer({ storeId: 'mexx', storeName: 'Mexx', price: 400_000 })],
    });

    expect(pricing.canDeclareWinner).toBe(false);
    expect(pricing.side1.bestPrice).toBeNull();
    expect(pricing.side2.bestPrice).toBe(400_000);
  });

  it('descarta enlaces ajenos y precios sin stock antes de elegir una oferta por tienda', () => {
    const { side2 } = resolveComparisonPricing({
      product1Name: 'RTX 4060', product2Name: 'RX 7600',
      product2Prices: [
        offer({ storeId: 'mexx', price: 300_000, url: 'https://example.com/otra-tienda' }),
        offer({ storeId: 'mexx', price: 310_000, url: '' }),
        offer({ storeId: 'mexx', price: 350_000, stock: 'unknown' }),
        offer({ storeId: 'mexx', price: 400_000, stock: 'low-stock' }),
        offer({ storeId: 'mexx', price: 410_000 }),
      ],
    });
    expect(side2.bestPrice).toBe(400_000);
    expect(side2.offerCount).toBe(1);
  });

  it('declara ganador solo con dos lados en stock y cuenta tiendas reales', () => {
    const pricing = resolveComparisonPricing({
      product1Name: 'RTX 4060',
      product2Name: 'RX 7600',
      product1Prices: [
        offer({ storeId: 'venex', storeName: 'Venex', price: 500_000 }),
        offer({ storeId: 'mexx', storeName: 'Mexx', price: 520_000 }),
      ],
      product2Prices: [
        offer({ storeId: 'venex', storeName: 'Venex', price: 480_000 }),
        offer({ storeId: 'fullh4rd', storeName: 'FullH4rd', price: 490_000 }),
      ],
    });

    expect(pricing.canDeclareWinner).toBe(true);
    expect(pricing.cheaperName).toBe('RX 7600');
    expect(pricing.priceDiff).toBe(20_000);
    expect(pricing.storeCount).toBe(3);
    expect(pricing.storeCoverageCopy).toContain('3 tiendas');
    expect(pricing.side1.offerCount).toBe(2);
    expect(pricing.side2.offerCount).toBe(2);
  });
});

it('una oferta histórica sin dictamen tampoco compara HDD como SSD en una comparativa', () => {
  const pricing = resolveComparisonPricing({
    product1Name: 'Disco Solido SSD WD Green 1TB', product2Name: 'SSD Kingston NV3 1TB',
    product1Prices: [offer({ storeId: 'maxtecno', price: 254647.83,
      url: 'https://maxtecno.com.ar/producto/disco-externo-hdd-western-digital-elements-1tb-usb/' })],
    product2Prices: [offer({ storeId: 'mexx', price: 277869,
      url: 'https://mexx.com.ar/ssd-kingston-nv3-1tb' })],
  });
  expect(pricing.side1.bestPrice).toBeNull();
  expect(pricing.side1.offerCount).toBe(0);
  expect(pricing.canDeclareWinner).toBe(false);
  expect(pricing.side2.bestPrice).toBe(277869);
});
