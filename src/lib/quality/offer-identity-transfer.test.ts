import { describe, expect, it } from 'vitest';
import { needsIdentityReview } from './offer-identity';
import { proveOfferAttributes } from './offer-attribute-proof';
import { normalizeIdentityText } from '@/lib/product-identity';
import { listingReference } from '@/lib/scrapers/listing-reference';

const url = 'https://maxtecno.com.ar/producto/cpu-14600k/';
const source = (title: string) => ({ title, listingRef: listingReference('maxtecno', url)! });
function exactReview(subjectName: string, title: string) {
  const proof = proveOfferAttributes(subjectName, 'procesadores', title)!;
  return { version: 1 as const, status: 'consistent' as const, reason: 'exact-attributes' as const, reviewedAt: '2026-12-06T10:00:00.000Z',
    model: null, confidence: null, proof, sourceIdentity: source(title),
    subject: { name: normalizeIdentityText(subjectName), category: 'procesadores', url } };
}

describe('prueba de atributos exactos atada al nombre de otra fila', () => {
  const title = 'Procesador Intel Core i5 14600K 5.3GHz Turbo Socket 1700 Raptor Lake';
  const offer = (reviewTitle = title, subject = title) => ({ storeId: 'maxtecno', url, sourceIdentity: source(reviewTitle), identityReview: exactReview(subject, reviewTitle) });
  it('vale en otra ficha o tarjeta si, recalculada contra su nombre, da los mismos atributos', () => {
    expect(needsIdentityReview(offer(), { name: 'Microprocesador Intel Core I5 14600K', category: 'procesadores' })).toBe(false);
  });
  it('no vale si contra el nombre nuevo da otros atributos', () => {
    expect(needsIdentityReview(offer(), { name: 'Microprocesador Intel Core I5 14600KF', category: 'procesadores' })).toBe(true);
    expect(needsIdentityReview(offer(), { name: 'Microprocesador Intel Core I5 14600K Tray', category: 'procesadores' })).toBe(true);
  });
  it('no traslada combos ni dictámenes de texto, ni cambia de categoría', () => {
    const combo = 'Procesador Intel Core i5 14600K 5.3GHz Turbo + Corsair NAUTILUS 240 RS LCD Water Cooler';
    expect(needsIdentityReview(offer(combo, combo), { name: 'Microprocesador Intel Core I5 14600K', category: 'procesadores' })).toBe(true);
    const text = { ...offer(), identityReview: { ...exactReview(title, title), reason: 'consistent-text' as const, proof: undefined, model: 'jev-x', confidence: 0.95 } };
    expect(needsIdentityReview(text, { name: 'Microprocesador Intel Core I5 14600K', category: 'procesadores' })).toBe(true);
    expect(needsIdentityReview(offer(), { name: 'Microprocesador Intel Core I5 14600K', category: 'motherboards' })).toBe(true);
  });
});
