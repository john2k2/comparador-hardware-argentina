import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { load } from 'cheerio';
import { describe, expect, it } from 'vitest';
import { ANALYTICS_CONSENT_KEY, ANALYTICS_CONSENT_MAX_AGE_MS, parseAnalyticsChoice } from '@/lib/analytics/consent';
import { AnalyticsPreferences, PRIVACY_CHOICE_ATTRIBUTE, privacyGateScript } from './AnalyticsPreferences';

const NOW = Date.parse('2026-12-01T12:00:00.000Z');

/** Ejecuta el script inline con un localStorage y un <html> simulados. */
function runGate(stored: string | null | Error): boolean {
  const attributes = new Map<string, string>();
  const documentStub = { documentElement: { setAttribute: (name: string, value: string) => attributes.set(name, value) } };
  const storageStub = { getItem: (key: string) => {
    if (stored instanceof Error) throw stored;
    return key === ANALYTICS_CONSENT_KEY ? stored : null;
  } };
  const dateStub = { now: () => NOW };
  new Function('localStorage', 'document', 'Date', privacyGateScript)(storageStub, documentStub, dateStub);
  return attributes.get(PRIVACY_CHOICE_ATTRIBUTE) === 'needed';
}

describe('aviso de privacidad antes de hidratar', () => {
  it.each([
    ['sin elección guardada', null],
    ['elección vencida', JSON.stringify({ allowed: true, savedAt: NOW - ANALYTICS_CONSENT_MAX_AGE_MS })],
    ['fecha futura', JSON.stringify({ allowed: false, savedAt: NOW + 1 })],
    ['JSON roto', '{allowed'],
    ['forma inválida', JSON.stringify({ allowed: 'yes', savedAt: NOW })],
  ])('pide elección con %s, igual que parseAnalyticsChoice', (_label, stored) => {
    expect(parseAnalyticsChoice(stored, NOW)).toBeNull();
    expect(runGate(stored)).toBe(true);
  });

  it.each([true, false])('no muestra el aviso con una elección vigente (allowed=%s)', (allowed) => {
    const stored = JSON.stringify({ allowed, savedAt: NOW - 1000 });
    expect(parseAnalyticsChoice(stored, NOW)).not.toBeNull();
    expect(runGate(stored)).toBe(false);
  });

  it('pide elección si el navegador bloquea localStorage', () => {
    expect(runGate(new Error('SecurityError'))).toBe(true);
  });

  it('el HTML del servidor trae el aviso y el script, sin marcarlo visible', () => {
    const $ = load(renderToStaticMarkup(createElement(AnalyticsPreferences, { nonce: 'n0nce' })));
    expect($('script#privacy-gate').attr('nonce')).toBe('n0nce');
    const banner = $('aside.privacy-banner');
    expect(banner.attr('aria-label')).toBe('Preferencias de privacidad');
    // La visibilidad la decide el atributo que pone el script, no el servidor.
    expect(banner.attr('data-visible')).toBeUndefined();
    expect(banner.find('button').map((_, el) => $(el).text()).get()).toEqual(['Rechazar analítica', 'Aceptar analítica']);
  });
});
