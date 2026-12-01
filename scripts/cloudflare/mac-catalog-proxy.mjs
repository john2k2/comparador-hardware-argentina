// Worker híbrido: sólo lectura del catálogo. No contiene rutas ni configuración de despliegue.
export const MAC_ORIGIN = 'https://mac-catalog-private.comparador-hardware.com.ar';
export const LEGACY_ORIGIN = 'https://comparador-hardware-argentina.ortiz-jonathan.workers.dev';
const publicHosts = new Set(['www.comparador-hardware.com.ar', 'comparador-hardware.com.ar']);
const forwardedHost = 'www.comparador-hardware.com.ar';
const originHeader = 'x-comparador-origin-token', pilotHeader = 'x-comparador-pilot-token';
const exactRoutes = new Set(['/search', '/comparativa/comparar', '/api/search', '/api/search/suggestions', '/api/products', '/api/categories', '/api/stores', '/api/pc-builder/catalog', '/sitemap-index.xml', '/api/home/observed-sections', '/api/home/sections']);
// Selecciones editoriales conocidas: comparten generación con sus fichas y ofertas.
const guideRoutes = new Set(['/guia/pc-gamer-1-millon', '/guia/pc-gamer-2-millones', '/guia/pc-gamer-3-millones']);

export function routeKind(pathname) {
  if (/%(?:2f|5c|00)/i.test(pathname) || pathname.includes('\\')) return null;
  if (/^\/_next\/static\/(?:[^/]+\/)*[^/]+$/.test(pathname)) return 'static';
  const path = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;
  if (exactRoutes.has(path) || guideRoutes.has(path) || /^\/product-sitemap\/\d+(?:\.xml)?$/.test(path) || /^\/(?:product|comparar)\/[^/]+$/.test(path)) return 'catalog';
  return null;
}
function token(value) { return typeof value === 'string' && /^[A-Za-z0-9_.=+/-]{32,512}$/.test(value); }
function equalSecret(value, expected) {
  if (typeof value !== 'string' || value.length !== expected.length) return false;
  let different = 0; for (let i = 0; i < value.length; i++) different |= value.charCodeAt(i) ^ expected.charCodeAt(i);
  return different === 0;
}
export function allowedRequestHost(url, env) {
  if (env.MAC_CATALOG_MODE === 'production') return url.protocol === 'https:' && !url.port && publicHosts.has(url.hostname);
  if (env.MAC_CATALOG_MODE !== 'pilot') return false;
  if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return ['http:', 'https:'].includes(url.protocol);
  const host = env.MAC_CATALOG_PILOT_HOST;
  return typeof host === 'string' && /^[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(host)
    && url.protocol === 'https:' && !url.port && url.hostname === host;
}
function failure(status, code, extra = {}) {
  return new Response(JSON.stringify({ error: code }), { status, headers: {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'CDN-Cache-Control': 'no-store', 'Cloudflare-CDN-Cache-Control': 'no-store', ...extra } });
}
function clientIp(request) {
  const value = request.headers.get('cf-connecting-ip');
  // El borde Cloudflare entrega CF-Connecting-IP; nunca usamos X-Forwarded-For del visitante.
  if (value && value.length <= 45) {
    if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(value) && value.split('.').every(part => Number(part) <= 255)) return value;
    if (value.includes(':') && /^[a-f0-9:]+$/i.test(value)) try { new URL('http://[' + value + ']/'); return value; } catch { /* IP inválida. */ }
  }
  return 'unknown';
}
function macHeaders(request, secret) {
  const headers = new Headers(request.headers), ip = clientIp(request);
  for (const key of ['host', 'forwarded', pilotHeader, originHeader, 'x-forwarded-host', 'x-forwarded-for',
    'x-forwarded-proto', 'x-real-ip', 'x-comparador-forwarded-host', 'x-comparador-forwarded-ip', 'x-comparador-forwarded-proto']) headers.delete(key);
  headers.set(originHeader, secret);
  headers.set('x-comparador-forwarded-host', forwardedHost);
  headers.set('x-comparador-forwarded-ip', ip); headers.set('x-comparador-forwarded-proto', 'https');
  headers.set('x-forwarded-host', forwardedHost); headers.set('x-forwarded-for', ip); headers.set('x-real-ip', ip);
  headers.set('x-forwarded-proto', 'https');
  if (ip === 'unknown') headers.delete('cf-connecting-ip'); else headers.set('cf-connecting-ip', ip);
  return headers;
}
function assetHeaders(request) {
  // Allowlist de headers de assets: jamás reenviar cookies, sesión o secretos de transporte.
  const headers = new Headers();
  for (const key of ['accept', 'accept-encoding', 'if-none-match', 'if-modified-since', 'range', 'if-range']) {
    const value = request.headers.get(key); if (value !== null) headers.set(key, value);
  }
  return headers;
}
export function allowedLocation(location) {
  try {
    if (typeof location !== 'string' || !location.trim()) return false;
    const url = new URL(location, 'https://' + forwardedHost);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && publicHosts.has(url.hostname);
  } catch { return false; }
}
// Documento público: sin no-store para que el navegador pueda guardarlo en la caché de ida y vuelta
// (bfcache) al volver desde una tienda. Cloudflare sigue sin guardar respuestas con nonce.
function publicDocumentHeaders(headers) {
  headers.set('cache-control', 'private, no-cache'); headers.set('CDN-Cache-Control', 'no-store'); headers.set('Cloudflare-CDN-Cache-Control', 'no-store');
}
function wrapResponse(upstream, kind, method, { body = upstream.body, render } = {}) {
  const headers = new Headers(upstream.headers), location = headers.get('location');
  if (location !== null && !allowedLocation(location)) {
    void upstream.body?.cancel().catch(() => {}); return failure(503, 'catalog_redirect_unavailable');
  }
  // Secretos de transporte nunca son headers de respuesta al visitante.
  headers.delete(originHeader); headers.delete(pilotHeader);
  const cacheableStatic = kind === 'static' && [200, 206, 304].includes(upstream.status) && headers.has('cache-control');
  if (render) { publicDocumentHeaders(headers); headers.set('x-comparador-render', render); }
  else if (!cacheableStatic) {
    headers.set('cache-control', 'no-store'); headers.set('CDN-Cache-Control', 'no-store'); headers.set('Cloudflare-CDN-Cache-Control', 'no-store');
  }
  if (method === 'HEAD') void body?.cancel().catch(() => {});
  return new Response(method === 'HEAD' ? null : body, { status: upstream.status, statusText: upstream.statusText, headers });
}

// Caché de documentos públicos en el borde (01/12/2026). Fichas, búsqueda, comparaciones y guías se
// renderizaban en el VPS en cada visita: 0,2–0,8 s de servidor sobre ~0,11 s de red, medido desde
// Cloudflare GRU. El VPS firma cada render con un nonce aleatorio (src/proxy.ts); acá se guarda ese
// HTML con su propio nonce y, al servir, se cambia en el CSP y en todo el HTML (incluidos los datos
// de hidratación) por uno nuevo por respuesta. Un script inyectado durante el render no pudo conocer
// ese nonce, así que nunca queda habilitado: la misma garantía que el nonce por pedido. No usar un
// marcador fijo: cualquiera que lo lea en el repositorio podría escribirlo dentro de una página.
// Hashes no sirven: Cloudflare agrega en el borde su propio script inline y le copia el nonce.
export const DOCUMENT_FRESH_MS = 60_000, DOCUMENT_STALE_MS = 240_000;
const DOCUMENT_MAX_CHARS = 1_000_000, DOCUMENT_CACHE_PREFIX = '/__catalog-document-cache/';
// Cookies que no cambian el HTML. Cualquier otra (sesión, una preferencia nueva) va directo al VPS.
const publicCookie = /^(?:_ga(?:_[A-Za-z0-9_]{1,64})?|_gid|_gat(?:_[A-Za-z0-9_]{1,64})?|cf_clearance|__cf_bm|_cfuvid)$/;
const privateRequestHeaders = ['authorization', 'rsc', 'next-router-state-tree', 'next-router-prefetch',
  'next-router-segment-prefetch', 'next-action', 'range'];
// Una página de error o redirección no se guarda: repetirla 5 minutos alargaría una falla breve.
const errorDocument = /id=["']__next_error__|NEXT_REDIRECT|NEXT_HTTP_ERROR_FALLBACK|\\?"digest\\?":/;
const revalidating = new Set();

function publicCookies(header) {
  if (header === null) return true;
  return header.split(';').map(value => value.trim()).filter(Boolean).every(cookie => {
    const separator = cookie.indexOf('=');
    return separator > 0 && publicCookie.test(cookie.slice(0, separator).trim());
  });
}
export function documentCacheEligible(request, url) {
  const path = url.pathname;
  const document = path === '/search' || path === '/comparativa/comparar' || guideRoutes.has(path) || /^\/(?:product|comparar)\/[^/]+$/.test(path);
  return document && ['GET', 'HEAD'].includes(request.method) && url.search.length <= 1024 && !url.searchParams.has('_rsc')
    && !privateRequestHeaders.some(name => request.headers.has(name)) && publicCookies(request.headers.get('cookie'));
}
function renderNonce(headers) {
  const nonce = headers.get('x-content-security-policy-nonce');
  return nonce && /^[a-f0-9]{32}$/.test(nonce) && headers.get('content-security-policy')?.includes(`'nonce-${nonce}'`) ? nonce : null;
}
function storableDocument(upstream) {
  return upstream.status === 200 && Boolean(upstream.headers.get('content-type')?.includes('text/html'))
    && !upstream.headers.has('set-cookie') && !upstream.headers.has('location') && Boolean(renderNonce(upstream.headers));
}
async function storeDocument(cache, key, upstreamHeaders, body, now) {
  const html = await new Response(body).text(), nonce = renderNonce(upstreamHeaders);
  if (!nonce || html.length > DOCUMENT_MAX_CHARS || !html.includes(`nonce="${nonce}"`) || errorDocument.test(html)) return false;
  const headers = new Headers(upstreamHeaders);
  for (const name of ['content-length', 'content-encoding', 'etag', 'last-modified', 'age', 'set-cookie', originHeader, pilotHeader]) headers.delete(name);
  // La Cache API no distingue por Vary: se guarda aparte y se devuelve al navegador.
  const vary = headers.get('vary'); headers.delete('vary'); if (vary) headers.set('x-comparador-vary', vary);
  headers.set('x-comparador-cached-at', String(now));
  headers.set('cache-control', `public, max-age=${(DOCUMENT_FRESH_MS + DOCUMENT_STALE_MS) / 1000}`);
  await cache.put(key, new Response(html, { status: 200, headers }));
  return true;
}
async function cachedDocument(cached, method, render) {
  const previous = renderNonce(cached.headers);
  if (!previous) { void cached.body?.cancel().catch(() => {}); return null; }
  const nonce = crypto.randomUUID().replace(/-/g, ''), headers = new Headers(cached.headers);
  headers.set('content-security-policy', headers.get('content-security-policy').replaceAll(previous, nonce));
  headers.set('x-content-security-policy-nonce', nonce);
  const vary = headers.get('x-comparador-vary'); if (vary) headers.set('vary', vary);
  headers.delete('x-comparador-vary'); headers.delete('x-comparador-cached-at');
  publicDocumentHeaders(headers); headers.set('x-comparador-render', render);
  const html = await cached.text();
  return new Response(method === 'HEAD' ? null : html.replaceAll(previous, nonce), { status: 200, headers });
}
const defaultDocumentCache = () => globalThis.caches?.default;

export function createMacCatalogProxy({ fetch: fetcher = globalThis.fetch, clock = Date.now,
  timeoutMs = 15000, signalFactory = AbortSignal.timeout, cacheFactory = defaultDocumentCache } = {}) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 15000) throw Error('MAC_PROXY_TIMEOUT_CONFIGURATION');
  return { async fetch(request, env, context) {
    if (request.url.length > 8192) return failure(414, 'catalog_url_too_long');
    const url = new URL(request.url), mode = env.MAC_CATALOG_MODE;
    if (!token(env.MAC_ORIGIN_TOKEN) || !['pilot', 'production'].includes(mode)
      || mode === 'production' && env.MAC_CATALOG_ENABLED !== '1') return failure(503, 'catalog_proxy_disabled');
    if (mode === 'production' && typeof env.ASSETS?.fetch !== 'function') return failure(503, 'catalog_assets_unavailable');
    if (!allowedRequestHost(url, env)) return failure(503, 'catalog_host_unavailable');
    if (mode === 'pilot') {
      if (!token(env.MAC_CATALOG_PILOT_TOKEN) || !Number.isFinite(Date.parse(env.MAC_CATALOG_PILOT_EXPIRES_AT))
        || Date.parse(env.MAC_CATALOG_PILOT_EXPIRES_AT) <= clock()) return failure(503, 'catalog_pilot_expired');
      if (!equalSecret(request.headers.get(pilotHeader), env.MAC_CATALOG_PILOT_TOKEN)) return failure(401, 'catalog_pilot_unauthorized');
    }
    const kind = routeKind(url.pathname);
    if (!kind) return failure(404, 'catalog_route_not_found');
    if (!['GET', 'HEAD'].includes(request.method)) return failure(405, 'catalog_method_not_allowed', { Allow: 'GET, HEAD' });
    const signal = signalFactory(timeoutMs);
    try {
      if (kind === 'static') {
        if (typeof env.ASSETS?.fetch !== 'function') return failure(503, 'catalog_assets_unavailable');
        const upstream = await env.ASSETS.fetch(new Request(request.url, { method: request.method,
          headers: assetHeaders(request), redirect: 'manual', signal }));
        if (upstream.status !== 404) return wrapResponse(upstream, kind, request.method);
        await upstream.body?.cancel();
        // Worker→Worker de la misma zona usa service binding, nunca routing HTTP workers.dev.
        if (typeof env.LEGACY_ASSETS?.fetch !== 'function') return failure(503, 'catalog_legacy_assets_unavailable');
        const fallback = await env.LEGACY_ASSETS.fetch(new Request(LEGACY_ORIGIN + url.pathname + url.search, {
          method: request.method, headers: assetHeaders(request), redirect: 'manual', signal }));
        return wrapResponse(fallback, kind, request.method);
      }
      const target = MAC_ORIGIN + url.pathname + url.search;
      // La versión del Worker cambia en cada despliegue del catálogo: nunca mezcla HTML de builds distintos.
      const version = env.CF_VERSION_METADATA?.id;
      const cache = typeof version === 'string' && version && documentCacheEligible(request, url) ? cacheFactory() : undefined;
      const key = cache && new Request(url.origin + DOCUMENT_CACHE_PREFIX + encodeURIComponent(version) + url.pathname + url.search);
      if (cache) {
        let cached;
        try { cached = await cache.match(key); } catch { cached = undefined; }
        const age = cached ? clock() - Number(cached.headers.get('x-comparador-cached-at')) : NaN;
        if (cached && age >= 0 && age < DOCUMENT_FRESH_MS + DOCUMENT_STALE_MS) {
          const stale = age >= DOCUMENT_FRESH_MS;
          const response = await cachedDocument(cached, request.method, stale ? 'catalog-stale' : 'catalog-cache');
          if (response) {
            // Vencido: se entrega igual (hasta 5 min) y un único render en segundo plano lo renueva.
            if (stale && context && !revalidating.has(key.url)) {
              revalidating.add(key.url);
              const headers = macHeaders(request, env.MAC_ORIGIN_TOKEN); headers.delete('cookie');
              context.waitUntil((async () => {
                const fresh = await fetcher(new Request(target, { method: 'GET', headers, redirect: 'manual', signal: signalFactory(timeoutMs) }), { redirect: 'manual' });
                if (storableDocument(fresh)) await storeDocument(cache, key, fresh.headers, fresh.body, clock());
                else await fresh.body?.cancel();
              })().catch(() => {}).finally(() => revalidating.delete(key.url)));
            }
            return response;
          }
        } else if (cached) void cached.body?.cancel().catch(() => {});
      }
      const upstream = await fetcher(new Request(target, { method: request.method, headers: macHeaders(request, env.MAC_ORIGIN_TOKEN),
        redirect: 'manual', signal }), { redirect: 'manual', signal });
      if (upstream.status >= 500) {
        void upstream.body?.cancel().catch(() => {});
        return failure(503, 'catalog_temporarily_unavailable');
      }
      if (cache && storableDocument(upstream)) {
        // El visitante recibe el streaming del VPS (con el nonce de ese render); la copia se valida y guarda aparte.
        if (request.method !== 'GET' || !context || !upstream.body) return wrapResponse(upstream, kind, request.method, { render: 'catalog-origin' });
        const [visitor, copy] = upstream.body.tee();
        context.waitUntil(storeDocument(cache, key, upstream.headers, copy, clock()).catch(() => false));
        return wrapResponse(upstream, kind, request.method, { body: visitor, render: 'catalog-origin' });
      }
      return wrapResponse(upstream, kind, request.method);
    } catch { return failure(503, 'catalog_temporarily_unavailable'); }
  } };
}

export default createMacCatalogProxy();
