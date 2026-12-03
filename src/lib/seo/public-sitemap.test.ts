import { describe, expect, it } from 'vitest';
import { buildPublicSitemapEntries } from './public-sitemap';
import { getEditorialReviewDate } from './editorial-dates';

describe('public sitemap surface', () => {
  it('publica el comparador abierto y no promociona páginas de tiendas', () => {
    const urls = buildPublicSitemapEntries().map((entry) => entry.url);
    expect(urls).toContain('https://www.comparador-hardware.com.ar/comparativa/comparar');
    expect(urls.some((url) => url.includes('/tiendas'))).toBe(false);
  });
  it('only includes public static pages and category landings', () => {
    const entries = buildPublicSitemapEntries();
    const urls = entries.map((entry) => entry.url);

    expect(urls).toContain('https://www.comparador-hardware.com.ar/');
    expect(urls).toContain('https://www.comparador-hardware.com.ar/acerca');
    expect(urls).not.toContain('https://www.comparador-hardware.com.ar/indice-precios-hardware');
    expect(urls).toContain('https://www.comparador-hardware.com.ar/guia');
    expect(urls).toContain('https://www.comparador-hardware.com.ar/guia/armar');
    expect(urls).not.toContain('https://www.comparador-hardware.com.ar/about');
    expect(urls).toContain('https://www.comparador-hardware.com.ar/comparar/procesadores');
    expect(urls.some((url) => url.includes('/admin'))).toBe(false);
    expect(urls.some((url) => url.includes('/auth'))).toBe(false);
    expect(urls.some((url) => url.includes('/api/'))).toBe(false);
  });

  it('incluye una fecha de modificación verificable en las landings editoriales', () => {
    const entries = buildPublicSitemapEntries();
    const comparison = entries.find((entry) => entry.url.endsWith('/comparativa/rtx-4060-vs-rx-7600'));
    const guide = entries.find((entry) => entry.url.endsWith('/guia/pc-gamer-1-millon'));

    expect(comparison?.lastModified).toEqual(new Date(`${getEditorialReviewDate('rtx-4060-vs-rx-7600')}T00:00:00.000Z`));
    expect(guide?.lastModified).toEqual(new Date(`${getEditorialReviewDate('pc-gamer-1-millon')}T00:00:00.000Z`));
  });

  it('no declara lastmod en páginas sin fecha de revisión editorial propia', () => {
    // Medido el 03/12/2026: las 10 categorías y el armador publicaban 2026-09-02 aunque sus ofertas cambian cada hora.
    const entries = buildPublicSitemapEntries();
    const undated = entries.filter((entry) => entry.url.includes('/comparar/') || entry.url.endsWith('/guia/armar'));
    expect(undated.length).toBeGreaterThanOrEqual(11);
    for (const entry of undated) expect(entry.lastModified, entry.url).toBeUndefined();
  });

  it('toda guía y comparativa conserva su fecha de revisión editorial', () => {
    const editorial = buildPublicSitemapEntries().filter((entry) => /\/(?:guia\/pc-gamer-|comparativa\/(?!comparar))/.test(entry.url));
    expect(editorial.length).toBe(10);
    for (const entry of editorial) {
      const slug = entry.url.split('/').pop()!;
      expect(entry.lastModified, entry.url).toEqual(new Date(`${getEditorialReviewDate(slug)}T00:00:00.000Z`));
    }
  });
});
