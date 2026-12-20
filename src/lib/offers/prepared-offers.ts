import { createHmac, timingSafeEqual } from 'node:crypto';
import { decodeDropSnapshot, DROP_TTL } from './drop-snapshot';
import { renderOffersFragment, withOffersNonce } from './offer-html';

type Fragment = { generatedAt: number; validUntil: number; html: string };

// Nunca confiar en HTML por el solo hecho de venir de la tabla. Derivar una
// clave exclusiva para esta versión a partir del secreto privado del catálogo.
function authenticate(fragment: Fragment, secret: string) {
  const key = createHmac('sha256', secret).update('comparador/ofertas/html/v1').digest();
  return createHmac('sha256', key)
    .update(fragment.generatedAt + '/' + fragment.validUntil + '/')
    .update(fragment.html).digest();
}

// La misma escritura conserva las tarjetas para lectores anteriores, rotación
// de claves y bajas individuales que venzan antes del siguiente corte.
export function prepareOffers<T extends { generatedAt: number; cards: unknown[] }>(
  payload: T, expiresAt: string, secret: string,
) {
  const now = payload.generatedAt;
  const snapshot = decodeDropSnapshot(payload, expiresAt, now);
  if (!snapshot || snapshot.drops.length !== payload.cards.length) throw new Error('OFFERS_INVALID');
  if (!secret || !snapshot.drops.length) return payload;
  const fragment = {
    generatedAt: now, validUntil: snapshot.validUntil,
    html: renderOffersFragment(snapshot.drops.slice(0, 60)),
  };
  const prepared = { ...fragment, mac: authenticate(fragment, secret).toString('hex') };
  const result = { ...payload, prepared };
  // Margen para el envoltorio y espacios de PostgREST bajo el límite de 256 k.
  return JSON.stringify(result).length <= 220_000 ? result : payload;
}

export function readPreparedOffers(input: unknown, expiresAt: string, secret: string, nonce: string, now = Date.now()) {
  const payload = input as { generatedAt?: number; prepared?: Fragment & { mac: string } } | null;
  const part = payload?.prepared;
  const expires = Date.parse(expiresAt);
  if (!part || !secret || !Number.isSafeInteger(part.generatedAt) || part.generatedAt !== payload?.generatedAt
    || part.generatedAt > now + 60_000 || !Number.isSafeInteger(part.validUntil)
    || part.validUntil > part.generatedAt + DROP_TTL || part.validUntil <= now
    || !(expires > now) || typeof part.html !== 'string'
    || typeof part.mac !== 'string' || !/^[a-f0-9]{64}$/.test(part.mac)
    || !timingSafeEqual(authenticate(part, secret), Buffer.from(part.mac, 'hex'))) return null;
  return {
    content: withOffersNonce(part.html, nonce),
    validUntil: Math.min(part.validUntil, expires),
  };
}
