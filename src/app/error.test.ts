import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ErrorPage from './error';

describe('página de error', () => {
  it('no anida un botón dentro de un enlace y muestra el código del error', () => {
    const error = Object.assign(new Error('falla'), { digest: 'abc123' });
    const markup = renderToStaticMarkup(createElement(ErrorPage, { error, reset: () => {} }));
    expect(markup).not.toMatch(/<a [^>]*>\s*<button/);
    expect(markup).toContain('<h1');
    expect(markup).toContain('Algo salió mal');
    expect(markup).toMatch(/<button type="button"[^>]*>Probar de nuevo<\/button>/);
    expect(markup).toMatch(/<a [^>]*href="\/"[^>]*>Volver al inicio<\/a>/);
    expect(markup).toContain('Código del error: abc123');
    expect(markup).not.toMatch(/text-\[(8|10)px\]/);
  });
});
