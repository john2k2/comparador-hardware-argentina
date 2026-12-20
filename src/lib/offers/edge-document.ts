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

// La plantilla y la consulta son públicas en contenido y no dependen de la
// sesión ni de los parámetros. Nunca reenviar al catálogo la petición entrante.
export async function offersDocument(env: OffersEnv, fetcher: typeof fetch) {
  if (!env.ASSETS) throw new Error('OFFERS_TEMPLATE_MISSING');
  const [asset, row] = await Promise.all([
    env.ASSETS.fetch(new Request('https://assets.local/__public-documents/ofertas.json')),
    readOffers(env, fetcher),
  ]);
  if (!asset.ok || asset.headers.has('set-cookie')) throw new Error('OFFERS_TEMPLATE_MISSING');
  const document = await asset.json() as { version: number; route: string; html: string; headers: Record<string, string> };
  const headers = new Headers(document.headers);
  const nonce = headers.get('x-content-security-policy-nonce');
  if (document.version !== 1 || document.route !== '/ofertas' || !nonce || headers.has('set-cookie')
    || !headers.get('content-type')?.includes('text/html') || document.html.split(OFFERS_SLOT).length !== 2) {
    throw new Error('OFFERS_TEMPLATE_INVALID');
  }
  // Validar una vez recibidos ambos recursos para no prolongar la vigencia
  // de una muestra que haya vencido esperando la plantilla.
  const snapshot = row ? decodeDropSnapshot(row.payload, row.expires_at) : null;
  const content = renderOffers(snapshot?.drops.slice(0, 60) ?? null, nonce);
  // Un nombre puede contener patrones de sustitución como $&.
  const html = document.html.replace(OFFERS_SLOT, () => content);
  return { html, headers, validUntil: snapshot?.validUntil ?? 0 };
}
