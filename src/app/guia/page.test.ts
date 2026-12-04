import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import GuiasIndexPage from './page';
import { getLatestEditorialReviewDate } from '@/lib/seo/editorial-dates';
import { BUDGET_GUIDES } from '@/lib/seo/budget-guides-data';

describe('GuiasIndexPage', () => {
  it('no publica chips de keywords ni FPS sin fuente', () => {
    const markup = renderToStaticMarkup(createElement(GuiasIndexPage));

    expect(markup).not.toContain('pc gamer barata argentina');
    expect(markup).not.toContain('pc gamer 1 millon');
    expect(markup).not.toMatch(/benchmarks reales/i);
    expect(markup).toContain('disponibilidad informada');
    expect(markup).toContain('no garantiza una cantidad de FPS');
    expect(markup).toContain('/guia/armar');
    expect(markup).toContain(`Actualizado: ${getLatestEditorialReviewDate(BUDGET_GUIDES.map((guide) => guide.slug))}`);
  });

  it('junta el armador y las comparaciones en una sola lista de enlaces', () => {
    const markup = renderToStaticMarkup(createElement(GuiasIndexPage));
    const list = markup.match(/<ul[^>]*aria-label="Armar o comparar"[^>]*>(.*?)<\/ul>/)?.[1] ?? '';

    expect([...list.matchAll(/href="([^"]+)"/g)].map((match) => match[1])).toEqual([
      '/guia/armar',
      '/comparativa/comparar',
      '/comparar/procesadores',
      '/comparar/placas-de-video',
    ]);
    expect(markup).not.toContain('COMPARA ANTES DE ELEGIR');
    expect(markup).not.toContain('ARMA CON TU PRESUPUESTO');
  });
});
