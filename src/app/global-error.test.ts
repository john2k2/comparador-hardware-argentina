import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import GlobalError from './global-error';

describe('error global', () => {
  it('trae su propio título, recarga el inicio con un <a> común y muestra el código del error', () => {
    const error = Object.assign(new Error('falla'), { digest: 'xyz789' });
    const markup = renderToStaticMarkup(createElement(GlobalError, { error, reset: () => {} }));
    expect(markup).toMatch(/<title>Algo salió mal · [^<]+<\/title>/);
    expect(markup).toContain('<h1');
    expect(markup).toMatch(/<button type="button"[^>]*>Probar de nuevo<\/button>/);
    expect(markup).toMatch(/<a href="\/"[^>]*>Volver al inicio<\/a>/);
    expect(markup).toContain('Código del error: xyz789');
    expect(markup).not.toMatch(/REINTENTAR|algo salio/);
  });
});
