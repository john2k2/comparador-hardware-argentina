// ============================================
// Image Domains — Fuente única de dominios de imágenes
// ============================================
// Esta lista alimenta next.config.ts remotePatterns y la
// validación de hosts. El CSP de imágenes (proxy.ts) acepta
// cualquier HTTPS: ver buildCspImgSrc.
// ============================================

export const IMAGE_DOMAINS = [
  '*.mlstatic.com',
  'i.imgur.com',
  '*.vteximg.com.br',
  'mexx-img-2019.s3.amazonaws.com',
  // Las fotos de productos se cargan directamente, sin el optimizador de Next.
  'imagenes.compragamer.com',
  'products.eneba.games',
  'www.venex.com.ar',
  'www.fullh4rd.com.ar',
  'compugarden.com.ar',
  '*.compugarden.com.ar',
  'gamingcity.com.ar',
  'www.gamingcity.com.ar',
  'logg.api.cygnus.market',
  'katech.com.ar',
  'dinobyte.ar',
  'www.maximus.com.ar',
  'maximus.com.ar',
  'maxtecno.com.ar',
  'www.maxtecno.com.ar',
  'thegamershop.com.ar',
  'hardcorecomputacion.com.ar',
  'goldentechstore.com.ar',
  'www.armytech.com.ar',
  'beings.com.ar',
  'rockethard.com.ar',
  'hypergaming.com.ar',
  'hftecnologia.com.ar',
  'clickgaming.com.ar',
  'megasoftargentina.com.ar',
  'noxiestore.com',
  // static.nb.com.ar sirve 426 imágenes del catálogo (28/11/2026) y la entrada sin comodín no las cubría.
  '*.nb.com.ar',
  'portalstore.com.ar',
  '*.acdn-us.mitiendanube.com',
  'acdn-us.mitiendanube.com',
  'www.acuarioinsumos.com.ar',
  'www.gamerspoint.com.ar',
  'liontech.com.ar',
  'www.scphardstore.com',
  'spacegamer.com.ar',
  'vrx.com.ar',
  'wiztech.com.ar',
  'www.xt-pc.com.ar',
  // Qloud sirve imágenes desde varios subdominios (cdn, statics, secure). Next.js admite
  // como máximo 50 remotePatterns: los comodines dejan lugar para los CDN propios.
  '*.qloud.ar',
  '*.qloud.com.ar',
  'cdn.black.com.ar',
  'cdn.netgaming.ar',
  'cdn.bracatech.com.ar',
  // Noxie sirve sus fotos desde cdn.noxiestore.com: la CSP las bloqueaba en la búsqueda (28/11/2026).
  'cdn.noxiestore.com',
  // Diamond (VTEX): diamondsystemar.vteximg.com.br.
  '*.vteximg.com.br',
  'app.contabilium.com',
] as const;

export type ImageDomain = (typeof IMAGE_DOMAINS)[number];

/**
 * Directiva img-src del CSP: cualquier imagen HTTPS.
 *
 * Medición del 01/12/2026 sobre 36 páginas públicas de categoría: la lista de
 * arriba bloqueaba 117 de 307 fotos de producto (38 %). Las tiendas sirven
 * fotos desde CDN de fabricantes y proveedores (MSI, Gigabyte, ASUS, Crosshair,
 * mayoristas) que cambian sin aviso, y cada foto bloqueada se veía como la caja
 * de "imagen no disponible". Una imagen no ejecuta código: la protección contra
 * inyección sigue en script-src con nonce. La lista queda para remotePatterns.
 */
export function buildCspImgSrc(): string {
  return "img-src 'self' data: https:";
}

/** Genera los remotePatterns de Next.js a partir de la lista unica */
export function buildRemotePatterns() {
  return IMAGE_DOMAINS.map((hostname) => ({
    protocol: 'https' as const,
    hostname,
    pathname: '/**',
  }));
}
