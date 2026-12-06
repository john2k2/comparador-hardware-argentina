import { describe, expect, it } from 'vitest';
import {
  PRODUCT_TITLE_SUFFIX,
  buildCanonicalUrl,
  buildProductDescription,
  buildProductJsonLd,
  buildShortProductTitle,
  formatHardwareTokens,
  resolveMetadataBrand,
  stockToSchemaAvailability,
  truncateText,
} from './product-page-metadata';
import type { Product } from '@/lib/types';
import { CATALOG_OFFER_FRESH_MS } from '@/lib/price-freshness';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'agrupado-motherboards-gigabyte-eagle-lga1851-z890-12a7yda',
    name: 'MOTHER GIGABYTE (LGA1851) Z890 EAGLE DDR5',
    category: 'motherboards',
    brand: 'Gigabyte',
    model: 'MOTHER GIGABYTE (LGA1851) Z890 EAGLE',
    specs: {},
    prices: [
      {
        storeId: 'scp',
        storeName: 'SCP Hardstore',
        url: 'https://www.scphardstore.com/producto/mother-gigabyte-z890-eagle-ddr5-lga1851/',
        price: 363736,
        stock: 'in-stock',
        installment: null,
        lastUpdated: new Date(),
      },
      {
        storeId: 'venex',
        storeName: 'Venex',
        url: 'https://venex.com.ar/producto/mother-gigabyte-z890-eagle',
        price: 370000,
        stock: 'in-stock',
        installment: null,
        lastUpdated: new Date(),
      },
    ],
    lowestPrice: 363736,
    highestPrice: 370000,
    averagePrice: 366868,
    createdAt: new Date('2026-05-01'),
    updatedAt: new Date('2026-05-01'),
    ...overrides,
  };
}

describe('truncateText', () => {
  it('deja el texto intacto si entra en el limite', () => {
    expect(truncateText('Ryzen 5 7600', 20)).toBe('Ryzen 5 7600');
  });

  it('corta en el ultimo espacio y agrega elipsis', () => {
    const result = truncateText('Compara este producto en varias tiendas de Argentina', 20);
    expect(result.length).toBeLessThanOrEqual(21);
    expect(result.endsWith('…')).toBe(true);
    expect(result).not.toMatch(/\s…$/);
  });
});

describe('buildShortProductTitle', () => {
  it('no repite la marca cuando el modelo scrapeado ya la incluye', () => {
    const product = makeProduct();
    const title = buildShortProductTitle(product);

    const brandOccurrences = title.toUpperCase().split('GIGABYTE').length - 1;
    expect(brandOccurrences).toBe(1);
  });

  it('no filtra el ID interno del producto en el titulo', () => {
    const product = makeProduct();
    const title = buildShortProductTitle(product);

    expect(title).not.toContain('#12a7yd');
    expect(title).not.toMatch(/#[a-z0-9]{4,}/i);
  });

  it('usa el nombre completo cuando no hay marca ni modelo', () => {
    const product = makeProduct({ brand: '', model: '', name: 'Producto generico sin marca' });
    const title = buildShortProductTitle(product);
    expect(title).toContain('Producto generico sin marca');
  });

  it('respeta un largo razonable para SERP (<=60 caracteres)', () => {
    const product = makeProduct({
      brand: 'Gigabyte',
      model: 'MOTHERBOARD GIGABYTE ATX GAMING X870E AORUS ELITE WIFI7 DDR5 EXPANSION SLOTS',
    });
    const title = buildShortProductTitle(product);
    expect(title.length).toBeLessThanOrEqual(46);
    expect(title).not.toContain('…');
    expect(`${title}${PRODUCT_TITLE_SUFFIX}`.length).toBeLessThanOrEqual(80);
    expect(PRODUCT_TITLE_SUFFIX).toContain('Comparador Hardware Argentina');
  });

  // Casos reales de producción (auditoría SEO del 03/12/2026).
  it.each([
    ['procesadores', 'AMD', 'Micro Ryzen 5 7600 5.1 Ghz AM5', 'AMD Ryzen 5 7600 AM5: precios'],
    ['procesadores', 'Intel', 'Procesador Core i5 12400F 4.4 Ghz Alder Lake 1700 (Sin Gpu)', 'Intel Core i5 12400F Alder Lake 1700: precios'],
    ['tarjetas-graficas', 'MSI', 'Placa De Video Msi Rtx 5060 Cyclone Oc 8Gb Gddr7', 'MSI RTX 5060 Cyclone OC 8GB GDDR7: precios'],
    ['motherboards', 'Gigabyte', 'MOTHER GIGABYTE (LGA1851) Z890 EAGLE', 'Gigabyte (LGA1851) Z890 EAGLE: precios'],
  ] as const)('limpia el tipo de pieza y las siglas en %s: %s %s', (category, brand, model, expected) => {
    const title = buildShortProductTitle(makeProduct({ category, brand, model }));
    expect(title).toBe(expected);
    expect(title.length).toBeLessThanOrEqual(46);
  });

  it('no termina el título cortado en una palabra suelta', () => {
    expect(buildShortProductTitle(makeProduct({ category: 'procesadores', brand: 'AMD', model: 'Micro Ryzen 3 3200G 4.0 Ghz TRAY SIN COOLER SIN VIDEO EXTRA' })))
      .toBe('AMD Ryzen 3 3200G TRAY SIN COOLER: precios');
  });

  it('no pone "Generica" como marca al comienzo del título', () => {
    expect(buildShortProductTitle(makeProduct({ category: 'almacenamiento', brand: 'Generica', model: 'DISCO SSD 2TB SANDISK PLUS' })))
      .toBe('DISCO SSD 2TB SANDISK PLUS: precios');
    expect(resolveMetadataBrand('Genérico')).toBe('');
    expect(resolveMetadataBrand('Gigabyte')).toBe('Gigabyte');
  });

  it('conserva el modelo cuando sólo traía el tipo de pieza', () => {
    expect(buildShortProductTitle(makeProduct({ category: 'procesadores', brand: '', model: 'Procesador', name: 'Procesador' })))
      .toBe('Procesador: precios');
  });

  it('no quita la frecuencia fuera de procesadores ni toca palabras comunes', () => {
    const title = buildShortProductTitle(makeProduct({ category: 'memoria-ram', brand: 'Kingston', model: 'Fury Beast 16Gb 3200mhz Ddr4 Con Disipador' }));
    expect(title).toBe('Kingston Fury Beast 16GB 3200MHz DDR4: precios');
  });

  it('orienta el snippet a comparar precios sin meter el importe en el title', () => {
    const title = buildShortProductTitle(makeProduct());

    expect(title.endsWith(': precios')).toBe(true);
    expect(title).not.toMatch(/\$|363/);
    expect(`${title}${PRODUCT_TITLE_SUFFIX}`).toContain('| Comparador Hardware Argentina');
  });
});

describe('formatHardwareTokens', () => {
  it('corrige siglas y unidades sin tocar la puntuación ni los modelos', () => {
    expect(formatHardwareTokens('Placa De Video Msi Rtx 5060 Ti Oc 8Gb Gddr7, Rgb'))
      .toBe('Placa De Video MSI RTX 5060 Ti OC 8GB GDDR7, RGB');
    expect(formatHardwareTokens('Core i5 12400F 2.5ghz Nvme 1tb 650w')).toBe('Core i5 12400F 2.5GHz NVMe 1TB 650W');
    expect(formatHardwareTokens('Radeon Rx 9060 Xt')).toBe('Radeon RX 9060 XT');
  });
});

describe('buildProductDescription', () => {
  it('escribe las siglas del nombre en mayúsculas', () => {
    expect(buildProductDescription(makeProduct({ name: 'Placa De Video Msi Rtx 5060 Oc 8Gb' })))
      .toContain('Compará precios de Placa De Video MSI RTX 5060 OC 8GB en 2 tiendas');
  });

  it('termina en una oracion completa, nunca cortada a mitad de palabra', () => {
    const product = makeProduct({
      name: 'MOTHERBOARD GIGABYTE ATX GAMING X870E AORUS ELITE WIFI7 DDR5 EXPANSION SLOTS PREMIUM EDITION',
    });
    const description = buildProductDescription(product);
    expect(description.length).toBeLessThanOrEqual(160);
    expect(description.endsWith('.')).toBe(true);
  });

  it('incluye el precio cuando el nombre es corto', () => {
    const product = makeProduct({ name: 'RTX 4060' });
    const description = buildProductDescription(product);
    expect(description).toContain('Compará precios de RTX 4060 en 2 tiendas');
    expect(description).toContain('Mejor precio relevado en 24 horas:');
    expect(description).toContain('$');
  });

  it('no deja que un OOS mas barato aparezca como mejor precio del snippet', () => {
    const product = makeProduct({
      name: 'RTX 4060',
      lowestPrice: 190_000,
      prices: [
        {
          storeId: 'venex',
          storeName: 'Venex',
          url: 'https://venex.com.ar/rtx-4060',
          price: 190_000,
          stock: 'out-of-stock',
          installment: null,
          lastUpdated: new Date(),
        },
        {
          storeId: 'mexx',
          storeName: 'Mexx',
          url: 'https://mexx.com.ar/rtx-4060',
          price: 250_000,
          stock: 'in-stock',
          installment: null,
          lastUpdated: new Date(),
        },
      ],
    });

    expect(buildProductDescription(product)).toContain('250.000');
    expect(buildProductDescription(product)).not.toContain('190.000');
  });
});

describe('buildCanonicalUrl', () => {
  it('codifica el id en la url', () => {
    expect(buildCanonicalUrl('abc def')).toContain('abc%20def');
  });
});

describe('stockToSchemaAvailability', () => {
  it('mapea in-stock y low-stock a InStock', () => {
    expect(stockToSchemaAvailability('in-stock')).toBe('https://schema.org/InStock');
    expect(stockToSchemaAvailability('low-stock')).toBe('https://schema.org/InStock');
  });

  it('mapea out-of-stock a OutOfStock', () => {
    expect(stockToSchemaAvailability('out-of-stock')).toBe('https://schema.org/OutOfStock');
  });

  it('mapea unknown a LimitedAvailability', () => {
    expect(stockToSchemaAvailability('unknown')).toBe('https://schema.org/LimitedAvailability');
  });
});

describe('buildProductJsonLd', () => {
  it('no anuncia fuentes de otro modelo como ofertas del Arkham Coreshield', () => {
    const product = makeProduct({ name: 'Fuente 650W Arkham by XPG Coreshield 80 PLUS Gold - OEM', category: 'fuentes-alimentacion',
      prices: [
        { storeId: 'goldentechstore', storeName: 'Golden Tech', url: 'https://goldentechstore.com.ar/producto/fuente-gamer-650w-raidmax-xtb/',
          price: 50072, stock: 'in-stock', lastUpdated: new Date() },
        { storeId: 'xtpc', storeName: 'XT-PC', url: 'https://www.xt-pc.com.ar/prod/32916/fuente-650w-arkham-coreshield-by-xpg-80-plus-gold-oem',
          price: 95240, stock: 'in-stock', lastUpdated: new Date() },
      ] });
    const entry = buildProductJsonLd(product, product.id).find(item => item['@type'] === 'Product') as {
      offers: { lowPrice: number; offerCount: number; offers: Array<{ url: string }> };
    };
    expect(entry.offers.lowPrice).toBe(95240);
    expect(entry.offers.offerCount).toBe(1);
    expect(entry.offers.offers.map(offer => offer.url)).toEqual([product.prices[1].url]);
    expect(product.prices).toHaveLength(2); // La lectura no borra la observación histórica.
  });
  it('genera BreadcrumbList y Product con offers reales, sin repetir la Organization del layout', () => {
    const product = makeProduct();
    const jsonLd = buildProductJsonLd(product, product.id);

    const types = jsonLd.map((entry) => entry['@type']);
    expect(types).toEqual(['BreadcrumbList', 'Product']);

    const breadcrumb = jsonLd[0] as { itemListElement: Array<{ name: string; item: string }> };
    expect(breadcrumb.itemListElement[1]).toMatchObject({ name: 'Motherboards' });
    const gpu = buildProductJsonLd(makeProduct({ category: 'tarjetas-graficas' }), 'gpu')[0] as typeof breadcrumb;
    expect(gpu.itemListElement[1]).toMatchObject({ name: 'Placas de video', item: expect.stringMatching(/\/comparar\/placas-de-video$/) });

    const productEntry = jsonLd.find((entry) => entry['@type'] === 'Product') as {
      offers: {
        '@type': string;
        priceCurrency: string;
        lowPrice: number;
        highPrice: number;
        offerCount: number;
        offers: Array<{ price: number; priceCurrency: string }>;
      };
    };
    expect(productEntry.offers['@type']).toBe('AggregateOffer');
    expect(productEntry.offers.priceCurrency).toBe('ARS');
    expect(productEntry.offers.lowPrice).toBe(363736);
    expect(productEntry.offers.highPrice).toBe(370000);
    expect(productEntry.offers.offerCount).toBe(2);
    expect(productEntry.offers.offers).toHaveLength(2);
    expect(productEntry.offers.offers[0].priceCurrency).toBe('ARS');
  });

  it('usa la categoría pública y omite una marca desconocida en lugar de inventar "Generica"', () => {
    const withBrand = buildProductJsonLd(makeProduct({ category: 'tarjetas-graficas' }), 'gpu')
      .find((entry) => entry['@type'] === 'Product') as { category: string; brand?: { name: string } };
    expect(withBrand.category).toBe('Placas de video');
    expect(withBrand.brand).toEqual({ '@type': 'Brand', name: 'Gigabyte' });

    const withoutBrand = buildProductJsonLd(makeProduct({ brand: '' }), 'sin-marca')
      .find((entry) => entry['@type'] === 'Product') as { brand?: unknown };
    expect(withoutBrand).toBeDefined();
    expect(withoutBrand.brand).toBeUndefined();
    expect(JSON.stringify(buildProductJsonLd(makeProduct({ brand: 'Generica' }), 'sin-marca'))).not.toContain('Generica');
  });

  it('publica identificadores comerciales solo cuando vienen de especificaciones confiables', () => {
    const jsonLd = buildProductJsonLd(makeProduct({
      model: 'MOTHER GIGABYTE (LGA1851) Z890 EAGLE DDR5 NOMBRE MUY LARGO',
      specs: {
        SKU: 'Z890-EAGLE-WIFI7',
        MPN: 'Z890-EAGLE-WIFI7-AR',
      },
    }), 'agrupado-motherboards-gigabyte-eagle-lga1851-z890-12a7yda');
    const productEntry = jsonLd.find((entry) => entry['@type'] === 'Product') as {
      model: string;
      sku?: string;
      mpn?: string;
    };

    expect(productEntry.model).toContain('GIGABYTE');
    expect(productEntry.sku).toBe('Z890-EAGLE-WIFI7');
    expect(productEntry.mpn).toBe('Z890-EAGLE-WIFI7-AR');
  });

  it('omite sku y mpn inventados cuando no existen en las especificaciones', () => {
    const jsonLd = buildProductJsonLd(makeProduct({ specs: {} }), 'agrupado-motherboards-gigabyte-eagle-lga1851-z890-12a7yda');
    const productEntry = jsonLd.find((entry) => entry['@type'] === 'Product') as {
      sku?: string;
      mpn?: string;
    };

    expect(productEntry.sku).toBeUndefined();
    expect(productEntry.mpn).toBeUndefined();
  });

  it('omite un sku con espacios sin alterar el identificador original', () => {
    const jsonLd = buildProductJsonLd(makeProduct({ specs: { SKU: 'Z890 EAGLE', MPN: 'Z890 EAGLE' } }), 'producto');
    const productEntry = jsonLd.find((entry) => entry['@type'] === 'Product') as { sku?: string; mpn?: string };

    expect(productEntry.sku).toBeUndefined();
    expect(productEntry.mpn).toBe('Z890 EAGLE');
  });

  it('excluye ofertas sin precio o sin url', () => {
    const product = makeProduct({
      prices: [
        {
          storeId: 'a',
          storeName: 'Tienda A',
          url: '',
          price: 100,
          stock: 'in-stock',
          installment: null,
          lastUpdated: new Date(),
        },
        {
          storeId: 'b',
          storeName: 'Tienda B',
          url: 'https://tienda-b.com.ar/producto',
          price: 0,
          stock: 'in-stock',
          installment: null,
          lastUpdated: new Date(),
        },
      ],
    });
    const jsonLd = buildProductJsonLd(product, product.id);
    expect(jsonLd.map((entry) => entry['@type'])).toEqual(['BreadcrumbList']);
  });

  it('no publica como oferta comparable una tienda agotada', () => {
    const jsonLd = buildProductJsonLd(makeProduct({
      prices: [
        { storeId: 'agotada', storeName: 'Agotada', url: 'https://agotada.example/a', price: 100_000, stock: 'out-of-stock', installment: null, lastUpdated: new Date() },
        { storeId: 'disponible', storeName: 'Disponible', url: 'https://disponible.example/a', price: 150_000, stock: 'in-stock', installment: null, lastUpdated: new Date() },
      ],
    }), 'agrupado-motherboards-gigabyte-eagle-lga1851-z890-12a7yda');
    const productEntry = jsonLd.find((entry) => entry['@type'] === 'Product') as { offers: { lowPrice: number; offerCount: number } };

    expect(productEntry.offers.lowPrice).toBe(150_000);
    expect(productEntry.offers.offerCount).toBe(1);
  });

  it('no publica ofertas antiguas como precios vigentes en el snippet ni en los datos estructurados', () => {
    const product = makeProduct({ name: 'RTX 4060', prices: makeProduct().prices.map((offer) => ({
      ...offer, lastUpdated: new Date(Date.now() - CATALOG_OFFER_FRESH_MS - 1),
    })) });
    const jsonLd = buildProductJsonLd(product, product.id);
    expect(buildProductDescription(product)).not.toContain('Mejor precio relevado');
    expect(buildProductDescription(product)).not.toContain('$');
    expect(jsonLd.map((entry) => entry['@type'])).toEqual(['BreadcrumbList']);
  });

  it('omite Product cuando todas las tiendas están agotadas', () => {
    const product = makeProduct({ prices: makeProduct().prices.map((offer) => ({ ...offer, stock: 'out-of-stock' as const })) });
    const jsonLd = buildProductJsonLd(product, product.id);

    expect(jsonLd.map((entry) => entry['@type'])).toEqual(['BreadcrumbList']);
  });
});

describe('fichas de variante (clave con «|», formato de Scrapers del 06/12/2026)', () => {
  const cpu = (model: string, canonicalProductKey: string) => makeProduct({
    category: 'procesadores', brand: 'AMD', model, name: `Procesador AMD ${model}`, canonicalProductKey,
  });

  it('la neutra y la OEM del mismo modelo no comparten <title>', () => {
    const neutral = buildShortProductTitle(cpu('Ryzen 7 9700X AM5', 'procesadores::cpu:ryzen79700x'));
    const oem = buildShortProductTitle(cpu('Ryzen 7 9700X AM5 (OEM) S/Cooler', 'procesadores::cpu:ryzen79700x|packaging=oem|cooler=excluded'));
    expect(neutral).toBe('AMD Ryzen 7 9700X AM5: precios');
    expect(oem).toBe('AMD Ryzen 7 9700X AM5 OEM sin cooler: precios');
    expect(oem.length).toBeLessThanOrEqual(46);
  });

  it('el recorte se come el modelo, nunca la variante', () => {
    const title = buildShortProductTitle(cpu(
      'Micro Ryzen 5 5600 4.4 Ghz AM4 6 Nucleos 12 Hilos Tray',
      'procesadores::cpu:ryzen55600|packaging=oem|cooler=excluded|condition=refurbished',
    ));
    expect(title.endsWith(' OEM sin cooler reacondicionado: precios')).toBe(true);
    expect(title).not.toMatch(/tray/i);
  });

  it('sin «|» en la clave el título queda como antes, aunque el modelo diga TRAY', () => {
    expect(buildShortProductTitle(cpu('Micro Ryzen 3 3200G 4.0 Ghz TRAY SIN COOLER SIN VIDEO EXTRA', 'procesadores::cpu:ryzen33200g')))
      .toBe('AMD Ryzen 3 3200G TRAY SIN COOLER: precios');
  });

  it('itemCondition sigue la condición de la clave y se omite en outlet', () => {
    const conditionOf = (key: string | undefined) => {
      const product = makeProduct({ canonicalProductKey: key });
      const entry = buildProductJsonLd(product, product.id).find((item) => item['@type'] === 'Product') as {
        offers: { offers: Array<{ itemCondition?: string }> };
      };
      return entry.offers.offers.map((offer) => offer.itemCondition);
    };
    expect(conditionOf(undefined)[0]).toBe('https://schema.org/NewCondition');
    expect(conditionOf('motherboards::x|condition=used')[0]).toBe('https://schema.org/UsedCondition');
    expect(conditionOf('motherboards::x|condition=refurbished')[0]).toBe('https://schema.org/RefurbishedCondition');
    expect(conditionOf('motherboards::x|condition=outlet')[0]).toBeUndefined();
  });
});
