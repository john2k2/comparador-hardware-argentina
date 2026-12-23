// Caché breve de documentos públicos. Conserva fechas de precios, excluye
// sesiones y regenera el nonce tanto en CSP como en HTML y datos de hidratación.
//
// Cada documento guarda el nonce aleatorio de su propio render y al servirlo se
// cambia por uno nuevo. Hasta el 01/12/2026 se guardaba con un marcador fijo
// público: un `<script nonce="…marcador…">` inyectado en el render (por ejemplo
// desde datos de una tienda) quedaba habilitado al servir. Con el nonce del
// render, un script inyectado no puede conocerlo: misma garantía que el nonce
// por pedido. Ver docs/reports/cache-html-borde-2026-12-01.md.
import { compileOffersTemplate, type OffersEnv, type OffersTemplate } from '../offers/edge-document';
import { parseSearchState } from '@/lib/search/search-state';
import { isCategoryCanonicalLanding } from '@/lib/search/search-seo';

const RENDER_NONCE = /^[a-f0-9]{32}$/;
const MAXIMUM_BYTES = 512_000;
const LIFETIME_SECONDS = 60;
type FetchHandler = (request: Request, env: DocumentCacheEnv, context: DocumentCacheContext) => Promise<Response>;
type DocumentCacheEnv = OffersEnv & { CATALOG_SEARCH_DOCUMENT?: string; CF_VERSION_METADATA?: { id: string } };
type DocumentCacheContext = { waitUntil(promise: Promise<unknown>): void };
type CacheStore = Pick<Cache, 'match' | 'put'>;
// Contacto depende del correo configurado en el Worker. Un documento generado
// sin esa variable publicaba un canal deshabilitado aunque el runtime lo tuviera.
const STATIC_ROUTES = new Set(['/', '/comparativa/comparar', '/guia/armar', '/acerca', '/privacidad', '/terminos']);

function hasSearchSessionCookie(header: string | null) {
  if(header===null)return false;
  const cookies=header.split(';').map(value=>value.trim()).filter(Boolean);
  if(!cookies.length)return true;
  // GA y la comprobación de bots no cambian el documento público vacío.
  // Una sesión, una preferencia desconocida o sintaxis inválida conserva SSR.
  return cookies.some(cookie=>{
    const separator=cookie.indexOf('=');if(separator<1)return true;
    const name=cookie.slice(0,separator).trim();
    return !/^(?:_ga(?:_[A-Za-z0-9_]{1,64})?|_gid|_gat(?:_[A-Za-z0-9_]{1,64})?|cf_clearance)$/.test(name);
  });
}
function eligibleSearchDocument(request: Request, url: URL) {
  if (url.pathname !== '/search' || !['GET', 'HEAD'].includes(request.method)
    || !['www.comparador-hardware.com.ar', 'comparador-hardware.com.ar'].includes(url.hostname)
    || hasSearchSessionCookie(request.headers.get('cookie'))
    || ['authorization', 'rsc', 'next-router-state-tree', 'next-action', 'range'].some((name) => request.headers.has(name))
    || url.searchParams.has('_rsc')) return false;
  // Conserva el SSR editorial y su metadata para las categorías canónicas.
  // Los parámetros repetidos se interpretan igual que searchParams de Next.
  const params: Record<string, string[]> = Object.create(null);
  for (const [key, value] of url.searchParams) (params[key] ??= []).push(value);
  return !isCategoryCanonicalLanding(parseSearchState(params));
}

function eligible(request: Request, allowStaticSession = false) {
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.headers.has('authorization') || (!allowStaticSession && (request.headers.has('rsc') || request.headers.has('next-router-state-tree'))) || request.headers.has('next-action') || request.headers.has('range')) return false;
  if (!allowStaticSession && /\bsb-(?:access-token|refresh-token|[\w-]+-auth-token(?:\.\d+)?)=/.test(request.headers.get('cookie') ?? '')) return false;
  const onlyFlightMarker = request.headers.get('rsc') === '1' && [...url.searchParams.keys()].every((key) => key === '_rsc');
  if ((url.search && !(allowStaticSession && onlyFlightMarker)) || !['www.comparador-hardware.com.ar', 'comparador-hardware.com.ar'].includes(url.hostname)) return false;
  return /^(?:\/(?:acerca|about|privacidad|terminos|contacto|guia|comparativa|ofertas)?|\/(?:product|comparar|guia|comparativa)\/[a-zA-Z0-9-]{1,160})$/.test(url.pathname);
}

function defaultCache(): CacheStore | undefined {
  return (globalThis.caches as CacheStorage & { default?: Cache } | undefined)?.default;
}

export function freshDocument(html: string, source: Headers, render: string) {
  const headers = new Headers(source);
  const previous = headers.get('x-content-security-policy-nonce');
  const policy = headers.get('content-security-policy');
  // Un documento con el marcador fijo anterior o sin nonce propio vuelve al SSR.
  if (!previous || !RENDER_NONCE.test(previous) || !policy?.includes(`'nonce-${previous}'`)) throw new Error('DOCUMENT_CACHE_INVALID_NONCE');
  const nonce = crypto.randomUUID().replace(/-/g, '');
  headers.set('Content-Security-Policy', policy.replaceAll(previous, nonce));
  headers.set('x-content-security-policy-nonce', nonce);
  // El navegador recibe siempre un nonce distinto. Sólo la caché interna
  // comparte el documento; nunca se comparte una autorización. Sin no-store:
  // permite la caché de ida y vuelta (bfcache) al volver desde una tienda.
  headers.set('Cache-Control', 'private, no-cache');
  headers.set('X-Comparador-Render', render);
  for (const name of ['content-length', 'content-encoding', 'etag', 'last-modified', 'age']) headers.delete(name);
  return new Response(html.replaceAll(previous, nonce), { status: 200, headers });
}

export function createPublicDocumentCache(
  next: FetchHandler,
  cacheFactory = defaultCache,
  fetcher: typeof fetch = globalThis.fetch.bind(globalThis),
  template?: OffersTemplate,
): FetchHandler {
  const offersDocument = template && compileOffersTemplate(template);
  return async (request, env, context) => {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/__public-documents/') || url.pathname.startsWith('/__public-document-cache/') || url.pathname.startsWith('/measurement-shell-build')) return new Response('Not Found', { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
    // El shell de búsqueda no depende de la caché de documentos ni de portada.
    // Sólo contiene el estado vacío: query/filtros se restauran en el cliente.
    if (env.CATALOG_SEARCH_DOCUMENT === '1' && env.ASSETS && eligibleSearchDocument(request, url)) {
      try {
        const asset = await env.ASSETS.fetch(new Request('https://assets.local/__public-documents/search.json'));
        if (asset.ok && !asset.headers.has('set-cookie')) {
          const document = await asset.json() as { version?: number; route?: string; html?: string; headers?: Record<string, string> };
          const headers = new Headers(document.headers);
          if (document.version === 1 && document.route === '/search' && typeof document.html === 'string'
            && document.html.length <= MAXIMUM_BYTES && document.headers && !headers.has('set-cookie')
            && headers.get('content-type')?.includes('text/html')
            && !/id=["']__next_error__|NEXT_REDIRECT|NEXT_HTTP_ERROR_FALLBACK/.test(document.html)) {
            headers.set('X-Robots-Tag', 'noindex, nofollow');
            const response = freshDocument(document.html, headers, 'static-search-document');
            return request.method === 'HEAD' ? new Response(null, { headers: response.headers }) : response;
          }
        }
      } catch { /* Un documento ausente o inválido conserva el SSR habitual. */ }
    }
    const cache = cacheFactory();
    const version = env.CF_VERSION_METADATA?.id;
    // Ofertas no personaliza el documento. UTM, cookies y navegación de
    // Next reciben el mismo HTML público, sin ejecutar React en el Worker.
    if (url.pathname === '/ofertas' && template && ['GET', 'HEAD'].includes(request.method)
      && ['www.comparador-hardware.com.ar', 'comparador-hardware.com.ar'].includes(url.hostname)) {
      const key = new Request(url.origin + '/__public-document-cache/' + encodeURIComponent(version ?? '') + '/ofertas');
      const respond = (html: string, headers: Headers, render: string) => {
        const response = freshDocument(html, headers, render);
        return request.method === 'HEAD' ? new Response(null, { headers: response.headers }) : response;
      };
      if (cache && version) {
        try {
          const cached = await cache.match(key);
          if (cached) return respond(await cached.text(), cached.headers, 'document-cache');
        } catch { /* El documento también se arma sin Cache API. */ }
      }
      try {
        if (!offersDocument) throw new Error('OFFERS_TEMPLATE_INVALID');
        const { html, headers, validUntil } = await offersDocument(env, fetcher);
        const response = respond(html, headers, 'offers-document');
        const ttl = Math.min(LIFETIME_SECONDS, Math.floor((validUntil - Date.now()) / 1000));
        if (cache && version && ttl > 0 && html.length <= MAXIMUM_BYTES) {
          headers.set('Cache-Control', 'public, max-age=' + ttl);
          context.waitUntil(cache.put(key, new Response(html, { headers })).catch(() => undefined));
        }
        return response;
      } catch {
        // Una publicación incompleta no debe disparar el SSR que agotaba la CPU.
        return new Response(request.method === 'HEAD' ? null : 'Ofertas temporalmente no disponibles.', {
          status: 502, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' },
        });
      }
    }
    if (!cache || !version) return next(request, env, context);
    if (STATIC_ROUTES.has(url.pathname) && env.ASSETS && eligible(request, true)) {
      // Next 16 convierte una respuesta HTML a navegación de documento completo
      // (fetch-server-response.js). También evita SSR al seguir enlaces internos;
      // no reutiliza HTML como si fuera un fragmento de React.
      try {
        const asset = await env.ASSETS.fetch(new Request(`https://assets.local/__public-documents/${url.pathname === '/' ? 'home' : url.pathname.slice(1).replaceAll('/', '-')}.json`));
        if (asset.ok) {
          const document = await asset.json() as { version?: number; route?: string; html?: string; headers?: Record<string, string> };
          if (document.version === 1 && document.route === url.pathname && typeof document.html === 'string' && document.html.length <= MAXIMUM_BYTES && document.headers) return freshDocument(document.html, new Headers(document.headers), 'static-document');
        }
      } catch { /* Sin un documento verificado se conserva el transporte normal. */ }
    }
    if (!eligible(request)) return next(request, env, context);
    const key = new Request(`${url.origin}/__public-document-cache/${encodeURIComponent(version)}${url.pathname}`);
    try {
      const cached = await cache.match(key);
      if (cached) return freshDocument(await cached.text(), cached.headers, 'document-cache');
    } catch { /* Una caída de caché conserva el transporte normal. */ }
    const response = await next(request, env, context);
    const nonce = response.headers.get('x-content-security-policy-nonce');
    if (response.status !== 200 || response.headers.has('set-cookie') || !response.headers.get('content-type')?.includes('text/html') || !nonce || !/^[a-f0-9]{32}$/.test(nonce) || !response.headers.get('content-security-policy')?.includes(`'nonce-${nonce}'`)) return response;
    const html = await response.clone().text();
    if (html.length > MAXIMUM_BYTES || /id=["']__next_error__|NEXT_REDIRECT|NEXT_HTTP_ERROR_FALLBACK/.test(html)) return response;
    // El aviso transitorio también responde 200. La siguiente visita debe poder ver la muestra recuperada.
    if (url.pathname === '/ofertas' && html.includes('data-offers-unavailable="true"')) return response;
    // Se guarda con el nonce de este render (no sale de la caché interna).
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', `public, max-age=${LIFETIME_SECONDS}`);
    for (const name of ['content-length', 'content-encoding', 'etag', 'last-modified', 'vary']) headers.delete(name);
    context.waitUntil(cache.put(key, new Response(html, { status: 200, headers })).catch(() => undefined));
    return freshDocument(html, headers, 'server');
  };
}
