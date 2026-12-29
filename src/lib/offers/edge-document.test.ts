import { load } from 'cheerio';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPublicDocumentCache } from '../server/public-document-cache';
import { CATALOG_OFFER_FRESH_MS } from '../price-freshness';
import { DROP_TTL } from './drop-snapshot';
import { formatPriceARS } from '../price-utils';
import { prepareOffers, readPreparedOffers } from './prepared-offers';
import { OFFERS_SLOT } from './offer-html';

const now = Date.parse('2026-12-20T01:32:00Z');
const root = 'https://www.comparador-hardware.com.ar/ofertas';
const nonce = 'de'.repeat(16);
const card = {
  product: { id: 'cpu', name: 'AMD Ryzen 9 7900X', category: 'procesadores' },
  storeId: 'noxie', storeName: 'Noxie Store', today: 620000, typical: 684689.67, min30: 620000, days: 30,
  observedAt: now - 3600000, supportingAt: now - 7200000,
  url: 'https://noxiestore.com/procesadores/amd/procesador-amd-ryzen-9-7900x-28595.html',
};
const row = { payload: { generatedAt: now, cards: [card] }, expires_at: new Date(now + DROP_TTL).toISOString() };
const shell = {
  version: 1, route: '/ofertas', html: `<main>${OFFERS_SLOT}</main><script nonce="${nonce}"></script>`,
  headers: { 'Content-Type': 'text/html', 'Content-Security-Policy': `script-src 'nonce-${nonce}'`, 'x-content-security-policy-nonce': nonce },
};

function setup(template = shell) {
  const next = vi.fn(async () => new Response('SSR'));
  const values = new Map<string, Response>();
  const cache = {
    match: vi.fn(async (key: Request) => values.get(key.url)?.clone()),
    put: vi.fn(async (key: Request, value: Response) => { values.set(key.url, value); }),
  };
  const db = vi.fn<typeof fetch>(async () => Response.json([row]));
  const assets = vi.fn(async () => Response.json(shell));
  const env = { CF_VERSION_METADATA: { id: 'v1' }, ASSETS: { fetch: assets },
    SUPABASE_URL: 'https://catalogo.example', SUPABASE_SECRET_KEY: 'clave-privada' };
  const handler = createPublicDocumentCache(next, () => cache as unknown as Cache, db, template);
  const get = (suffix = '', options?: RequestInit) => handler(new Request(root + suffix, options), env, { waitUntil: vi.fn() });
  return { get, next, db, assets, cache, env };
}

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now); });
afterEach(() => vi.useRealTimers());

describe('documento público de Ofertas', () => {
  it('comparte el documento entre UTM, sesión y navegación de Next sin reenviar datos ni reutilizar el nonce', async () => {
    const { get, next, db, assets, cache } = setup();
    const first = await get('?utm_source=privado', { headers: { cookie: 'sb-access-token=tok', authorization: 'Bearer usuario' } });
    const second = await get('?_rsc=abc', { headers: { rsc: '1' } });
    const head = await get('', { method: 'HEAD' });
    expect(head.body).toBeNull();
    expect(next).not.toHaveBeenCalled();
    expect(assets).not.toHaveBeenCalled();
    expect(db).toHaveBeenCalledTimes(1);
    const [url, options] = db.mock.calls[0];
    expect(String(url)).toBe('https://catalogo.example/rest/v1/api_cache_entries?select=payload%2Cexpires_at&cache_key=eq.offers%3Acanonical-v1');
    expect(options?.redirect).toBe('manual');
    expect(JSON.stringify(options)).not.toMatch(/usuario|tok|privado/);
    expect(cache.put.mock.calls[0][1].headers.get('cache-control')).toBe('public, max-age=60');
    expect(second.headers.get('x-comparador-render')).toBe('document-cache');
    const nonces = new Set<string>();
    for (const response of [first, second]) {
      const value = response.headers.get('x-content-security-policy-nonce')!;
      nonces.add(value);
      expect(response.headers.get('content-security-policy')).toContain(value);
      const text = await response.text();
      expect(text).not.toMatch(/clave-privada|usuario|privado|offers-list/);
      expect(text).not.toContain(nonce);
      const $ = load(text);
      expect($('li strong').text()).toBe(formatPriceARS(card.today));
      expect($('script[nonce="' + value + '"]')).toHaveLength(2);
      expect($('a[href^="https://noxiestore.com"]').attr('href')).toContain('utm_source=comparador-hardware');
    }
    expect(nonces.size).toBe(2);
  });

  it('reutiliza sólo la plantilla entre fallos de caché y aísla encabezados y precios', async () => {
    const { get, db, cache, assets } = setup();
    cache.match.mockResolvedValue(undefined);
    const first = await get('?utm_source=campaña');
    const stored = cache.put.mock.calls[0][1];
    const newer = { ...card, today: 610000 };
    db.mockResolvedValueOnce(Response.json([{ ...row, payload: { ...row.payload, cards: [newer] } }]));
    const second = await get();
    expect(assets).not.toHaveBeenCalled();
    expect(db).toHaveBeenCalledTimes(2);
    expect(await first.text()).toContain('620.000');
    const html = await second.text();
    expect(html).toContain('610.000');
    expect(html).not.toContain('620.000');
    expect(stored.headers.get('cache-control')).toBe('public, max-age=60');
    expect(second.headers.get('cache-control')).toBe('private, no-cache');
    expect(first.headers.get('x-content-security-policy-nonce')).not.toBe(second.headers.get('x-content-security-policy-nonce'));
  });

  it('sirve la lista autenticada sin exponer la firma y renueva el nonce del ItemList', async () => {
    const { db, env, get } = setup();
    const payload = prepareOffers(row.payload, row.expires_at, env.SUPABASE_SECRET_KEY);
    if (!('prepared' in payload)) throw new Error('Falta el fragmento');
    expect(readPreparedOffers(payload, row.expires_at, env.SUPABASE_SECRET_KEY, nonce)?.content).toContain('620.000');
    const data = JSON.stringify([{ ...row, payload }]);
    db.mockResolvedValueOnce(new Response(data, { headers: { 'Content-Length': String(new TextEncoder().encode(data).length) } }));
    const first = await get('?utm_source=campaña');
    const second = await get();
    for (const response of [first, second]) {
      const html = await response.text();
      expect(response.headers.get('x-comparador-offers')).toBe('prepared');
      expect(html).not.toContain(payload.prepared.mac);
      expect(html).not.toContain(env.SUPABASE_SECRET_KEY);
      const $ = load(html);
      const script = $('script[type="application/ld+json"]');
      expect(script.attr('nonce')).toBe(response.headers.get('x-content-security-policy-nonce'));
      expect(JSON.parse(script.text()).itemListElement[0].name).toBe(card.product.name);
      expect($('li strong').text()).toBe(formatPriceARS(card.today));
    }
  });

  it('rechaza cambios al fragmento, la firma o la vigencia y conserva las tarjetas validadas', async () => {
    const { db, env, get } = setup();
    const secret = env.SUPABASE_SECRET_KEY;
    const payload = prepareOffers(row.payload, row.expires_at, secret);
    if (!('prepared' in payload)) throw new Error('Falta el fragmento');
    const prepared = payload.prepared;
    for (const patch of [{ html: '<img src=x>' }, { mac: '00'.repeat(32) }, { mac: 'corta' },
      { validUntil: prepared.validUntil - 1 }, { generatedAt: now - 1 }]) {
      const corrupt = { ...payload, prepared: { ...prepared, ...patch } };
      expect(readPreparedOffers(corrupt, row.expires_at, secret, nonce)).toBeNull();
    }
    expect(readPreparedOffers(payload, row.expires_at, 'otra', nonce)).toBeNull();
    expect(readPreparedOffers(payload, new Date(now).toISOString(), secret, nonce)).toBeNull();
    expect(readPreparedOffers(payload, row.expires_at, secret, nonce, now + DROP_TTL)).toBeNull();
    db.mockResolvedValueOnce(Response.json([{ ...row, payload: { ...payload, prepared: { ...prepared, html: '<img src=x>' } } }]));
    const response = await get();
    expect(response.headers.get('x-comparador-offers')).toBe('snapshot');
    const html = await response.text();
    expect(html).not.toContain('<img src=x>');
    expect(html).toContain('620.000');
  });

  it('retira el HTML preparado cuando vence la segunda tienda y recalcula las bajas restantes', async () => {
    const { db, env, get, cache } = setup();
    const cards = [{ ...card, supportingAt: now - CATALOG_OFFER_FRESH_MS + 2000 }];
    const payload = prepareOffers({ generatedAt: now, cards }, row.expires_at, env.SUPABASE_SECRET_KEY);
    db.mockImplementation(async () => Response.json([{ ...row, payload }]));
    cache.match.mockResolvedValue(undefined);
    expect(await (await get()).text()).toContain('620.000');
    expect(cache.put.mock.calls[0][1].headers.get('cache-control')).toBe('public, max-age=2');
    vi.advanceTimersByTime(2001);
    expect(await (await get()).text()).toContain('No encontramos bajas');
  });

  it('omite el fragmento cuando no hay clave, no hay bajas o se excede el tamaño', () => {
    expect(prepareOffers(row.payload, row.expires_at, '')).toBe(row.payload);
    expect(prepareOffers({ generatedAt: now, cards: [] }, row.expires_at, 'clave')).not.toHaveProperty('prepared');
    const product = { ...card.product, name: 'x'.repeat(100000) };
    const large = { ...row.payload, cards: [{ ...card, product }] };
    expect(prepareOffers(large, row.expires_at, 'clave')).toBe(large);
    expect(() => prepareOffers({ ...row.payload, cards: [{ ...card, url: 'javascript:void(0)' }] }, row.expires_at, 'clave')).toThrow('OFFERS_INVALID');
  });

  it('conserva redondeo, miles y hora argentina al cruzar medianoche UTC', async () => {
    const { get, db } = setup();
    const amounts = [0.49, 1.5, 999.5, 1000, 12345.49, 620000, 999999.5, 10000000.51, 1e12];
    const cards = amounts.map((today, i) => ({
      ...card, today, typical: today * 1.2, product: { ...card.product, id: String(i) },
    }));
    db.mockResolvedValueOnce(Response.json([{ ...row, payload: { ...row.payload, cards } }]));
    const $ = load(await (await get('?utm_source=prueba')).text());
    expect($('li strong').toArray().map(el => $(el).text())).toEqual(amounts.map(formatPriceARS));
    expect($('time').first().text().trim()).toBe('Relevado 19/12, 21:32 (AR)');
    expect($('time').first().attr('datetime')).toBe('2026-12-20T00:32:00.000Z');
  });

  it('valida también el segundo destino de una tienda conocida', async () => {
    const { get, db, cache } = setup();
    const cards = [card, { ...card, url: 'https://example.org/otro' }];
    db.mockResolvedValueOnce(Response.json([{ ...row, payload: { ...row.payload, cards } }]));
    expect(await (await get()).text()).toContain('data-offers-unavailable');
    expect(cache.put).not.toHaveBeenCalled();
  });

  it('reconstruye sin SSR si falla la Cache API y limita el listado y el JSON-LD', async () => {
    const { get, cache, db, next } = setup();
    cache.match.mockRejectedValueOnce(new Error('sin caché'));
    cache.put.mockRejectedValueOnce(new Error('sin caché'));
    const cards = Array.from({ length: 62 }, (_, i) => ({
      ...card, product: { ...card.product, id: 'fila-' + i },
      supportingAt: i === 0 ? now - CATALOG_OFFER_FRESH_MS - 1 : now,
    }));
    db.mockResolvedValueOnce(Response.json([{ ...row, payload: { ...row.payload, cards } }]));
    const $ = load(await (await get()).text());
    expect($('li')).toHaveLength(60);
    expect($('li a').first().attr('href')).toBe('/product/fila-1');
    expect($('li').last().find('a').first().attr('href')).toBe('/product/fila-60');
    expect(JSON.parse($('script[type="application/ld+json"]').text()).itemListElement).toHaveLength(30);
    expect(next).not.toHaveBeenCalled();
  });

  it('no retiene errores, muestras vencidas o corruptas y recupera el primer resultado válido', async () => {
    const { get, db, cache, next } = setup();
    db.mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce(Response.json([]))
      .mockResolvedValueOnce(Response.json([{ ...row, expires_at: new Date(now).toISOString() }]))
      .mockResolvedValueOnce(Response.json([{ ...row, payload: { generatedAt: now, cards: [{ ...card, url: 'javascript:alert(1)' }] } }]));
    for (let i = 0; i < 4; i++) expect(await (await get()).text()).toContain('data-offers-unavailable');
    expect(cache.put).not.toHaveBeenCalled();
    expect(await (await get()).text()).toContain('620.000');
    expect(next).not.toHaveBeenCalled();
  });

  it('limita la caché al vencimiento de la muestra y de la segunda tienda', async () => {
    for (const [expires, support, expected] of [[12, 30, 12], [80, 7, 7]]) {
      const { get, db, cache } = setup();
      db.mockResolvedValueOnce(Response.json([{ expires_at: new Date(now + expires * 1000).toISOString(),
        payload: { generatedAt: now, cards: [{ ...card, supportingAt: now - CATALOG_OFFER_FRESH_MS + support * 1000 }] } }]));
      await get();
      expect(cache.put.mock.calls[0][1].headers.get('cache-control')).toBe('public, max-age=' + expected);
    }
  });

  it('distingue cero bajas de una muestra ausente y no usa SSR sin plantilla válida', async () => {
    const invalid = setup({ ...shell, html: 'sin espacio para precios' });
    expect((await invalid.get()).status).toBe(502);
    expect(invalid.next).not.toHaveBeenCalled();
    expect(invalid.db).not.toHaveBeenCalled();
    const { get, db, next } = setup();
    db.mockResolvedValueOnce(Response.json([{ ...row, payload: { ...row.payload, cards: [] } }]));
    expect(await (await get()).text()).toContain('No encontramos bajas');
    expect(next).not.toHaveBeenCalled();
  });

  it('escapa nombres, atributos y JSON-LD sin interpretar patrones de reemplazo', async () => {
    const { get, db } = setup();
    const name = 'CPU $& </script><script>alert(1)</script> "rápido"';
    db.mockResolvedValueOnce(Response.json([{ ...row, payload: { ...row.payload, cards: [{
      ...card, product: { ...card.product, name }, storeName: '<img src=x>', url: card.url + '?x=" onload="abc',
    }] } }]));
    const $ = load(await (await get()).text());
    expect($('li img, [onload]')).toHaveLength(0);
    expect($('script')).toHaveLength(2);
    expect($('li a').first().text().trim()).toBe(name);
    expect(JSON.parse($('script[type="application/ld+json"]').text()).itemListElement[0].name).toBe(name);
  });
});
