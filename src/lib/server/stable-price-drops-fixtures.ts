import type { HardwareCategory, Product } from '@/lib/types';
import type { PriceDrop } from '@/lib/offers/price-drops';
import { sourceContract } from '@/lib/scrapers/source-contracts';

// Bajas sintéticas para el modo estable E2E: sin base local, /ofertas mostraría sólo el aviso de error.
// Repiten la forma de producción del 02/12/2026 (una categoría mucho más larga que las demás,
// nombres y tiendas largos) para probar el diseño en celular. Nunca se visitan sus URLs.

type FixtureRow = [id: string, name: string, category: HardwareCategory, storeId: string, storeName: string, today: number, typical: number, days: number, lowest30: boolean];

const ROWS: FixtureRow[] = [
  ['baja-b860m-lightning', 'Mother Asrock B860M LIGHTNING WIFI LGA1851 DDR5', 'motherboards', 'compragamer', 'CompraGamer', 179_999, 335_323, 13, true],
  ['baja-b850-elite', 'Mother Gigabyte B850 A Elite Wf7 Ice Socket Am5', 'motherboards', 'maxtecno', 'MaxTecno', 464_930, 705_295, 6, true],
  ['baja-b840m-gaming', 'Mother Gigabyte B840M Gaming P Wf6E Socket Am5', 'motherboards', 'maxtecno', 'MaxTecno', 247_037, 341_125, 6, true],
  ['baja-b860m-pro', 'Mother Asrock B860M PRO RS WIFI LGA1851 DDR5', 'motherboards', 'compragamer', 'CompraGamer', 220_686, 291_458, 12, false],
  ['baja-b860m-eagle', 'MOTHER GIGABYTE B860M EAGLE WIFI6 DDR5 S1851', 'motherboards', 'xtpc', 'Xt-PC', 259_630, 332_065, 5, false],
  ['baja-9700x', 'Procesador Amd Ryzen 7 9700X 5.5 Ghz - AM5 (Sin Cooler)', 'procesadores', 'mexx', 'Mexx', 614_369, 768_343, 5, true],
  ['baja-z890-riptide', 'Mother Asrock Z890 RIPTIDE WIFI LGA1851 DDR5', 'motherboards', 'compragamer', 'CompraGamer', 419_900, 529_133, 8, true],
  ['baja-h810m-b', 'Mother MSI H810M-B LGA1851 DDR5', 'motherboards', 'compragamer', 'CompraGamer', 158_911, 196_140, 8, true],
  ['baja-7700x', 'Procesador Amd Ryzen 7 7700X 5.4 Ghz - AM5 (Sin Cooler)', 'procesadores', 'mexx', 'Mexx', 534_549, 652_689, 7, true],
  ['baja-5700g', 'Procesador Amd Ryzen 7 5700G 4.6 Ghz - AM4', 'procesadores', 'mexx', 'Mexx', 348_299, 423_371, 5, false],
  ['baja-a620m-hdv', 'Mother Asrock A620M-HDV/M.2+ AM5 DDR5', 'motherboards', 'mymcomputacion', 'MyM Computación', 129_990, 157_800, 9, false],
  ['baja-rx9060xt', 'Placa de Video Asrock Radeon RX 9060 XT 16GB Challenger OC', 'tarjetas-graficas', 'goldentechstore', 'Golden Tech', 799_999, 965_420, 14, true],
  ['baja-b650m-hdv', 'Mother Asrock B650M-HDV/M.2 AM5 DDR5', 'motherboards', 'maximus', 'Maximus', 189_999, 228_400, 11, false],
  ['baja-990-pro', 'Disco Sólido SSD M.2 Samsung 990 PRO 2TB NVMe PCIe 4.0', 'almacenamiento', 'compragamer', 'CompraGamer', 289_990, 346_700, 10, true],
  ['baja-b760m-ds3h', 'Mother Gigabyte B760M DS3H AX DDR4 LGA1700', 'motherboards', 'maxtecno', 'MaxTecno', 176_500, 210_310, 7, false],
  ['baja-4500', 'Microprocesador AMD Ryzen 5 4500 AM4', 'procesadores', 'maximus', 'Maximus', 170_544, 193_726, 5, false],
  ['baja-rtx5060', 'Placa de Video MSI GeForce RTX 5060 8GB Ventus 2X OC', 'tarjetas-graficas', 'mymcomputacion', 'MyM Computación', 549_000, 621_900, 9, false],
  ['baja-x870-tomahawk', 'Mother MSI MAG X870 TOMAHAWK WIFI AM5 DDR5', 'motherboards', 'goldentechstore', 'Golden Tech', 589_999, 664_000, 6, false],
  ['baja-mx500', 'Disco Sólido SSD Crucial MX500 1TB SATA 2.5"', 'almacenamiento', 'mexx', 'Mexx', 98_999, 111_250, 12, false],
  ['baja-14400', 'Procesador Intel Core i5 14400 4.7 Ghz Raptor Lake 1700', 'procesadores', 'goldentechstore', 'Golden Tech', 374_099, 413_999, 5, false],
  ['baja-cv650', 'Fuente Corsair CV650 650W 80 Plus Bronze', 'fuentes-alimentacion', 'compragamer', 'CompraGamer', 89_990, 99_500, 8, true],
  ['baja-b550m-k', 'Mother MSI PRO B550M-K AM4 DDR4', 'motherboards', 'xtpc', 'Xt-PC', 139_900, 154_300, 10, false],
  ['baja-nv3', 'Disco Sólido SSD M.2 Kingston NV3 1TB NVMe PCIe 4.0', 'almacenamiento', 'maximus', 'Maximus', 79_990, 87_900, 13, false],
  ['baja-rx7600', 'Placa de Video Gigabyte Radeon RX 7600 8GB Gaming OC', 'tarjetas-graficas', 'maxtecno', 'MaxTecno', 429_990, 471_800, 7, false],
  ['baja-z790-ud', 'Mother Gigabyte Z790 UD AX DDR5 LGA1700', 'motherboards', 'maxtecno', 'MaxTecno', 349_900, 382_600, 6, false],
  ['baja-mwe750', 'Fuente Cooler Master MWE 750 Bronze V3 230V', 'fuentes-alimentacion', 'mymcomputacion', 'MyM Computación', 104_999, 114_300, 9, false],
  ['baja-wd-blue', 'Disco Sólido SSD M.2 WD Blue SN5000 1TB NVMe', 'almacenamiento', 'goldentechstore', 'Golden Tech', 84_990, 92_400, 6, false],
  ['baja-a520m-k', 'Mother MSI A520M-A PRO AM4 DDR4', 'motherboards', 'compragamer', 'CompraGamer', 89_999, 96_200, 11, false],
];

function toDrop([id, name, category, storeId, storeName, today, typical, days, lowest30]: FixtureRow, now: Date): PriceDrop {
  const url = new URL(`/producto/fixture-${id}`, sourceContract(storeId)!.baseUrl).href;
  const product: Product = {
    id: `fixture-${id}`, name, category, brand: name.split(' ')[1] ?? '', model: name, description: 'Baja sintética para modo estable E2E.',
    specs: {}, prices: [{ storeId, storeName, url, price: today, stock: 'in-stock', installment: null, lastUpdated: now }],
    lowestPrice: today, highestPrice: today, averagePrice: today, createdAt: now, updatedAt: now,
  };
  return { product, observedAt: now, today, typical, min30: lowest30 ? today : Math.round(today * 0.97), days, dropPercent: 1 - today / typical, storeName, url, lowest30 };
}

/** Mismo orden que buildPriceDrops: mayor baja primero. */
export function getStablePriceDrops(): PriceDrop[] {
  const now = new Date();
  return ROWS.map((row) => toDrop(row, now)).sort((a, b) => b.dropPercent - a.dropPercent || a.product.id.localeCompare(b.product.id));
}
