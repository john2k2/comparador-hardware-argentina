/**
 * Procesadores cuya caja de fábrica no trae cooler, según la ficha oficial del fabricante
 * (06/12/2026). Cada fila lleva la página donde se leyó el dato; nunca sale de títulos de tiendas.
 *
 * Con esta tabla, un título que no dice nada del cooler se lee como «sin cooler»: no existe una
 * versión en caja con cooler que se pueda confundir. Es corroboración con un dato verificado, no
 * aceptar una ausencia (docs/catalog-identity-evidence.md). Nunca se completa «con cooler»: de los
 * modelos que lo traen también se venden versiones tray sin cooler. Un modelo fuera de la tabla
 * sigue como antes (cooler sin dato). Espejo SQL en catalog_exact_offer_attributes.
 *
 * Fuera a propósito: Ryzen 7 5800XT, Ryzen 9 7900 y Ryzen 7 7700. Desde el 1/8/2025 AMD vende
 * algunas cajas de las series 5000 y 7000 sin cooler (aviso del cooler SR4 en sus fichas), así que
 * el cooler de esos modelos depende de la caja. Ryzen 5 8400F y 8700F: la ficha no informa el dato.
 *
 * Clave: familia, número y sufijos de parseCpuModelSignature («ryzen7:9700:x»).
 */
const AMD = 'https://www.amd.com/en/products/processors/desktops/ryzen';
const AMD_SUPPORT = 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-5000-series';
const INTEL_BOX_ITEMS = 'https://www.intel.com/content/www/us/en/support/articles/000095154/processors.html';
const INTEL_K_RULE = 'https://www.intel.com/content/www/us/en/support/articles/000005940/processors.html';

export const CPU_BOX_WITHOUT_COOLER: ReadonlyMap<string, string> = new Map([
  // AMD: «Thermal Solution (PIB): Not Included» en las 25 páginas, revisadas el 06/12/2026.
  ['ryzen5:5500:x3d', `${AMD}/5000-series/amd-ryzen-5-5500x3d.html`],
  ['ryzen5:5600:x3d', `${AMD_SUPPORT}/amd-ryzen-5-5600x3d.html`],
  ['ryzen7:5700:x', `${AMD_SUPPORT}/amd-ryzen-7-5700x.html`],
  ['ryzen7:5700:x3d', `${AMD_SUPPORT}/amd-ryzen-7-5700x3d.html`],
  ['ryzen7:5800:x', `${AMD}/5000-series/amd-ryzen-7-5800x.html`],
  ['ryzen7:5800:x3d', `${AMD}/5000-series/amd-ryzen-7-5800x3d.html`],
  ['ryzen9:5900:x', `${AMD}/5000-series/amd-ryzen-9-5900x.html`],
  ['ryzen9:5900:xt', `${AMD}/5000-series/amd-ryzen-9-5900xt.html`],
  ['ryzen9:5950:x', `${AMD}/5000-series/amd-ryzen-9-5950x.html`],
  ['ryzen5:7600:x', `${AMD}/7000-series/amd-ryzen-5-7600x.html`],
  ['ryzen5:7600:x3d', `${AMD}/7000-series/amd-ryzen-5-7600x3d.html`],
  ['ryzen7:7700:x', `${AMD}/7000-series/amd-ryzen-7-7700x.html`],
  ['ryzen7:7800:x3d', `${AMD}/7000-series/amd-ryzen-7-7800x3d.html`],
  ['ryzen9:7900:x', `${AMD}/7000-series/amd-ryzen-9-7900x.html`],
  ['ryzen9:7900:x3d', `${AMD}/7000-series/amd-ryzen-9-7900x3d.html`],
  ['ryzen9:7950:x', `${AMD}/7000-series/amd-ryzen-9-7950x.html`],
  ['ryzen9:7950:x3d', `${AMD}/7000-series/amd-ryzen-9-7950x3d.html`],
  ['ryzen5:9600:x', `${AMD}/9000-series/amd-ryzen-5-9600x.html`],
  ['ryzen7:9700:x', `${AMD}/9000-series/amd-ryzen-7-9700x.html`],
  ['ryzen7:9800:x3d', `${AMD}/9000-series/amd-ryzen-7-9800x3d.html`],
  ['ryzen7:9850:x3d', `${AMD}/9000-series/amd-ryzen-7-9850x3d.html`],
  ['ryzen9:9900:x', `${AMD}/9000-series/amd-ryzen-9-9900x.html`],
  ['ryzen9:9900:x3d', `${AMD}/9000-series/amd-ryzen-9-9900x3d.html`],
  ['ryzen9:9950:x', `${AMD}/9000-series/amd-ryzen-9-9950x.html`],
  ['ryzen9:9950:x3d', `${AMD}/9000-series/amd-ryzen-9-9950x3d.html`],
  // Intel. Las fichas de especificaciones no informan el contenido de la caja (sólo «Thermal
  // Solution Specification», una norma de diseño). El dato sale de artículos de soporte de Intel,
  // leídos en Chrome el 06/12/2026:
  // - 000095154 («What Items Are Shipped in the Box…», Last Reviewed 10/09/2023) lista por modelo las
  //   cajas «( i9-13900KS, i9-13900K, i9-13900KF, i7-13700K, i7-13700KF)» y «( i9-12900KS, i9-12900K,
  //   i9-12900KF, i7-12700K, i7-12700KF, i5-12600K, i5-12600KF)» con sólo «Intel® Core™ Processor - 1
  //   unit» y «User manual»;
  // - 000005940 (Last Reviewed 03/11/2026): «All Intel® Core™ and Intel® Core™ Ultra Desktop
  //   Processors that have the letters K, KF, KS, XE, or X in their number are not shipped with Intel®
  //   Thermal Solution (fan heatsink).» Nombra al i7-14700K, al i5-13600KF y al i9-12900K como
  //   ejemplos y es la única fuente para los demás K/KF de 13.ª y 14.ª gen.
  ['corei5:12600:k', INTEL_BOX_ITEMS], ['corei5:12600:kf', INTEL_BOX_ITEMS],
  ['corei7:12700:k', INTEL_BOX_ITEMS], ['corei7:12700:kf', INTEL_BOX_ITEMS],
  ['corei9:12900:k', INTEL_BOX_ITEMS], ['corei9:12900:kf', INTEL_BOX_ITEMS],
  ['corei7:13700:k', INTEL_BOX_ITEMS], ['corei7:13700:kf', INTEL_BOX_ITEMS],
  ['corei9:13900:k', INTEL_BOX_ITEMS], ['corei9:13900:kf', INTEL_BOX_ITEMS],
  ['corei5:13600:k', INTEL_K_RULE], ['corei5:13600:kf', INTEL_K_RULE],
  ['corei5:14600:k', INTEL_K_RULE], ['corei5:14600:kf', INTEL_K_RULE],
  ['corei7:14700:k', INTEL_K_RULE], ['corei7:14700:kf', INTEL_K_RULE],
  ['corei9:14900:k', INTEL_K_RULE], ['corei9:14900:kf', INTEL_K_RULE],
]);

export function cpuBoxCoolerKey(family: string, number: string, suffixes: readonly string[]): string {
  return `${family}:${number}:${suffixes.join('-')}`;
}
