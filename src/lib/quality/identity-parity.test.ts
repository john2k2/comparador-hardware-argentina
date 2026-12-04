import { describe, expect, it } from 'vitest';
import { exactOfferAttributes } from './offer-attribute-proof';
import fixture from './identity-parity.fixture.json';

// Fixture compartido con la prueba SQL de catalog_exact_offer_attributes (verify). Un cambio de regla
// en un solo lado rompe uno de los dos: así no vuelve a pasar lo de la memoria implícita de GPU ni lo
// de las ediciones infinity/master (04/12/2026), que ocultaron ofertas sin que fallara ninguna prueba.
type ParityCase = { category: string; title: string; expected: Record<string, string> | null };
const cases = (fixture as { cases: ParityCase[] }).cases;

describe('paridad de identidad TS/SQL (fixture compartido)', () => {
  it('cubre las categorías con prueba de atributos, con casos positivos y nulos', () => {
    for (const category of ['procesadores', 'tarjetas-graficas', 'memoria-ram', 'almacenamiento']) {
      expect(cases.some(item => item.category === category && item.expected !== null), category).toBe(true);
    }
    expect(cases.some(item => item.expected === null)).toBe(true);
    expect(new Set(cases.map(item => `${item.category}|${item.title}`)).size).toBe(cases.length);
  });

  it.each(cases.map(item => [item.category, item.title, item] as const))('%s: %s', (_category, _title, item) => {
    expect(exactOfferAttributes(item.title, item.category)).toEqual(item.expected);
  });
});
