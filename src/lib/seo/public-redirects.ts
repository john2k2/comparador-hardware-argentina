export const PUBLIC_REDIRECTS = [
  { source: '/about', destination: '/acerca', permanent: true },
  // El id interno de la categoría; la landing pública usa el término que se busca en Argentina.
  { source: '/comparar/tarjetas-graficas', destination: '/comparar/placas-de-video', permanent: true },
  { source: '/tiendas', destination: '/comparativa/comparar', permanent: true },
  { source: '/tiendas/:slug', destination: '/comparativa/comparar', permanent: true },
  { source: '/guia/pc-gamer-4-millones', destination: '/guia/armar?pesos=4000000', permanent: true },
] as const;
