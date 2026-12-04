export const PUBLIC_REDIRECTS = [
  { source: '/about', destination: '/acerca', permanent: true },
  // El id interno de la categoría; la landing pública usa el término que se busca en Argentina.
  { source: '/comparar/tarjetas-graficas', destination: '/comparar/placas-de-video', permanent: true },
  { source: '/tiendas', destination: '/comparativa/comparar', permanent: true },
  { source: '/tiendas/:slug', destination: '/comparativa/comparar', permanent: true },
  { source: '/guia/pc-gamer-4-millones', destination: '/guia/armar?pesos=4000000', permanent: true },
] as const;

type PublicRedirect = (typeof PUBLIC_REDIRECTS)[number];

function sourcePattern(source: string): RegExp {
  // Mismos segmentos que `next.config` (`:slug` = un segmento), con barra final opcional.
  const body = source
    .split('/')
    .map((segment) => (segment.startsWith(':') ? '[^/]+' : segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    .join('/');
  return new RegExp(`^${body}/?$`);
}

const COMPILED_REDIRECTS: ReadonlyArray<{ redirect: PublicRedirect; pattern: RegExp }> = PUBLIC_REDIRECTS.map(
  (redirect) => ({ redirect, pattern: sourcePattern(redirect.source) }),
);

/**
 * Destino de una redirección pública para `pathname` y `search`, o `null`.
 *
 * Next resuelve estas redirecciones después de quitar la barra final, así que `/about/` hacía
 * dos saltos (308 a `/about` y otra 308 a `/acerca`). El Worker principal llama a esta función
 * antes que Next para responder con un solo salto. Copia el orden de consulta de Next: primero
 * los parámetros de origen y después los del destino, que ganan si se repiten.
 */
export function resolvePublicRedirect(pathname: string, search = ''): string | null {
  const match = COMPILED_REDIRECTS.find(({ pattern }) => pattern.test(pathname));
  if (!match) return null;
  const [destinationPath, destinationQuery = ''] = match.redirect.destination.split('?');
  const query = new URLSearchParams(search);
  for (const [key, value] of new URLSearchParams(destinationQuery)) query.set(key, value);
  const serialized = query.toString();
  return serialized ? `${destinationPath}?${serialized}` : destinationPath;
}

/** Respuesta 308 para GET y HEAD de una URL con redirección pública; `null` para el resto. */
export function handlePublicRedirectEdge(request: Request): Response | null {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  const url = new URL(request.url);
  const location = resolvePublicRedirect(url.pathname, url.search);
  if (!location) return null;
  return new Response(null, { status: 308, headers: { Location: location } });
}
