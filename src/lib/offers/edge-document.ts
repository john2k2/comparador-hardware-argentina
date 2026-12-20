import { decodeDropSnapshot, DROP_KEY } from './drop-snapshot';
import { OFFERS_SLOT, renderOffers } from './offer-html';

export type OffersEnv = {
  SUPABASE_URL?: string;
  SUPABASE_SECRET_KEY?: string;
  ASSETS?: { fetch(request: Request): Promise<Response> };
};

async function readOffers(env: OffersEnv, fetcher: typeof fetch): Promise<{ payload: unknown; expires_at: string } | null> {
  try {
    const key = env.SUPABASE_SECRET_KEY?.trim();
    if (!key || !env.SUPABASE_URL) return null;
    const url = new URL('/rest/v1/api_cache_entries', env.SUPABASE_URL);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1')) return null;
    url.searchParams.set('select', 'payload,expires_at');
    url.searchParams.set('cache_key', 'eq.' + DROP_KEY);
    const response = await fetcher(url, {
      headers: { apikey: key, Authorization: 'Bearer ' + key },
      redirect: 'manual', signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return null;
    const text = await response.text();
    if (text.length > 256_000) return null;
    const rows = JSON.parse(text);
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
    const snapshot = row ? decodeDropSnapshot(row.payload, row.expires_at) : null;
    const content = renderOffers(snapshot?.drops.slice(0, 60) ?? null, nonce);
    // La caché modifica los encabezados de su copia. Nunca compartirlos entre solicitudes.
    return { html: before + content + after, headers: new Headers(headers), validUntil: snapshot?.validUntil ?? 0 };
  };
}
