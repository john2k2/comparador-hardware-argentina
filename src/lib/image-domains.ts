// ============================================
// Image Domains — Fuente única de dominios de imágenes
// ============================================
// Esta lista se usa tanto en el CSP (proxy.ts) como en
// next.config.ts remotePatterns. Mantener aqui evita
// desincronización entre ambas configuraciones.
// ============================================

export const IMAGE_DOMAINS = [
  '*.mlstatic.com',
  'i.imgur.com',
  '*.vteximg.com.br',
  'mexx-img-2019.s3.amazonaws.com',
  // Las fotos de productos se cargan directamente, sin el optimizador de Next.
  // Sus orígenes también deben estar permitidos en img-src.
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

/** Genera la directiva img-src del CSP a partir de la lista unica */
export function buildCspImgSrc(): string {
  const origins = IMAGE_DOMAINS.map((d) => `https://${d}`).join(' ');
  return `img-src 'self' data: ${origins}`;
}

/** Genera los remotePatterns de Next.js a partir de la lista unica */
export function buildRemotePatterns() {
  return IMAGE_DOMAINS.map((hostname) => ({
    protocol: 'https' as const,
    hostname,
    pathname: '/**',
  }));
}
