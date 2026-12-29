import { readPreparedOffers } from './prepared-offers';
import { decodeDropSnapshot, DROP_KEY } from './drop-snapshot';
import { OFFERS_SLOT, renderOffers } from './offer-html';

export type OffersEnv = {
  SUPABASE_URL?: string;
  SUPABASE_SECRET_KEY?: string;
  ASSETS?: { fetch(request: Request): Promise<Response> };
};

// La consulta es fija. No reconstruir ni volver a serializar sus parámetros
// en cada fallo de caché, ni mezclar los parámetros del visitante.
const offersPath = '/rest/v1/api_cache_entries?' + new URLSearchParams({
  select: 'payload,expires_at', cache_key: 'eq.' + DROP_KEY,
});

async function readOffers(env: OffersEnv, fetcher: typeof fetch): Promise<{ payload: unknown; expires_at: string } | null> {
  try {
    const key = env.SUPABASE_SECRET_KEY?.trim();
    if (!key || !env.SUPABASE_URL) return null;
    const url = new URL(offersPath, env.SUPABASE_URL);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1')) return null;
    const response = await fetcher(url, {
      headers: { apikey: key, Authorization: 'Bearer ' + key },
      redirect: 'manual', signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return null;
    // Con longitud conocida y sin compresión, dejar que el motor lea el JSON
    // directamente. Con transferencia por bloques conservar el límite al decodificar.
    const length = response.headers.get('content-length');
    let rows: unknown;
    if (length && Number(length) <= 256_000 && !response.headers.has('content-encoding')) {
      rows = await response.json();
    } else {
      const text = await response.text();
      if (text.length > 256_000) return null;
      rows = JSON.parse(text);
    }
    if (!Array.isArray(rows) || rows.length !== 1 || typeof rows[0]?.expires_at !== 'string') return null;
    return rows[0];
  } catch {
    return null;
  }
}

export type OffersTemplate = {
  version: number;
  route: string;
  html: string;
  headers: Record<string, string>;
};

// El build incluye la plantilla en el Worker. Separar una sola vez el HTML
// estático evita una lectura de ASSETS y volver a analizar el JSON por visita.
export function compileOffersTemplate(document: OffersTemplate) {
  const headers = new Headers(document.headers);
  const nonce = headers.get('x-content-security-policy-nonce');
  const parts = document.html.split(OFFERS_SLOT);
  if (document.version !== 1 || document.route !== '/ofertas' || !nonce || headers.has('set-cookie')
    || !headers.get('content-type')?.includes('text/html') || parts.length !== 2
    || !headers.get('content-security-policy')?.includes(`'nonce-${nonce}'`)) return null;
  const [before, after] = parts;

  return async (env: OffersEnv, fetcher: typeof fetch) => {
    const row = await readOffers(env, fetcher);
    const prepared = row && readPreparedOffers(row.payload, row.expires_at, env.SUPABASE_SECRET_KEY?.trim() ?? '', nonce);
    const snapshot = !prepared && row ? decodeDropSnapshot(row.payload, row.expires_at) : null;
    const content = prepared?.content ?? renderOffers(snapshot?.drops.slice(0, 60) ?? null, nonce);
    // La caché modifica los encabezados de su copia. Nunca compartirlos entre solicitudes.
    const responseHeaders = new Headers(headers);
    responseHeaders.set('X-Comparador-Offers', prepared ? 'prepared' : snapshot ? 'snapshot' : 'unavailable');
    return {
      html: before + content + after,
      headers: responseHeaders,
      validUntil: prepared?.validUntil ?? snapshot?.validUntil ?? 0,
    };
  };
}
