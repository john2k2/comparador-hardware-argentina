import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ComparativasIndexPage from './page';
import { getLatestEditorialReviewDate } from '@/lib/seo/editorial-dates';
import { COMPARISONS } from '@/lib/seo/comparisons-data';

describe('ComparativasIndexPage', () => {
  it('muestra la blurb y no dumps de keywords', () => {
    const markup = renderToStaticMarkup(createElement(ComparativasIndexPage));

    expect(markup).toContain('Compará precios de RTX 4060 vs RX 7600');
    expect(markup).not.toContain('mejor placa video 1080p');
    expect(markup).not.toContain('4060 vs 7600 argentina');
    expect(markup).toContain(`Actualizado: ${getLatestEditorialReviewDate(COMPARISONS.map((comparison) => comparison.slug))}`);
  });

  it('agrupa las comparativas por tipo, con un h2 por grupo y las filas en h3', () => {
    const markup = renderToStaticMarkup(createElement(ComparativasIndexPage));
    const headings = [...markup.matchAll(/<h2 id="comparativas-[^"]+"[^>]*>\[ ([^<]+) \]<\/h2>/g)].map((match) => match[1]);

    expect(headings).toEqual(['Placas de video', 'Procesadores', 'Memoria RAM']);
    expect(markup).toContain('href="/comparar/placas-de-video"');
    expect(markup).toContain('Ver precios de memoria RAM');
    expect(markup.match(/<h3/g)).toHaveLength(COMPARISONS.length);
    // Placas de video antes que procesadores: la RTX 4060 sale antes que el Ryzen 5 7600X.
    expect(markup.indexOf('/comparativa/rtx-5070-vs-rtx-4070')).toBeLessThan(
      markup.indexOf('/comparativa/ryzen-5-7600x-vs-ryzen-7-5700x'),
    );
  });
});
