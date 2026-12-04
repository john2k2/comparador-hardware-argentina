import { describe, expect, it } from 'vitest';
import { PUBLIC_REDIRECTS, handlePublicRedirectEdge, resolvePublicRedirect } from './public-redirects';

describe('public redirects', () => {
  it('manda /about a /acerca de forma permanente', () => {
    expect(PUBLIC_REDIRECTS).toEqual([
      { source: '/about', destination: '/acerca', permanent: true },
      { source: '/comparar/tarjetas-graficas', destination: '/comparar/placas-de-video', permanent: true },
      { source: '/tiendas', destination: '/comparativa/comparar', permanent: true },
      { source: '/tiendas/:slug', destination: '/comparativa/comparar', permanent: true },
      { source: '/guia/pc-gamer-4-millones', destination: '/guia/armar?pesos=4000000', permanent: true },
    ]);
  });
});

describe('resolvePublicRedirect', () => {
  it('lleva al destino en un solo salto, con o sin barra final', () => {
    expect(resolvePublicRedirect('/about')).toBe('/acerca');
    expect(resolvePublicRedirect('/about/')).toBe('/acerca');
    expect(resolvePublicRedirect('/tiendas/')).toBe('/comparativa/comparar');
    expect(resolvePublicRedirect('/tiendas/compragamer/')).toBe('/comparativa/comparar');
    expect(resolvePublicRedirect('/comparar/tarjetas-graficas/')).toBe('/comparar/placas-de-video');
  });

  it('conserva la consulta como Next: primero la de origen y después la del destino', () => {
    expect(resolvePublicRedirect('/about/', '?x=1')).toBe('/acerca?x=1');
    expect(resolvePublicRedirect('/guia/pc-gamer-4-millones/', '?utm_source=x')).toBe(
      '/guia/armar?utm_source=x&pesos=4000000',
    );
    expect(resolvePublicRedirect('/guia/pc-gamer-4-millones', '?pesos=1')).toBe('/guia/armar?pesos=4000000');
  });

  it('no toca otras rutas', () => {
    for (const path of ['/', '/acerca', '/about-us', '/aboutx/', '/tiendas/a/b', '/comparar/procesadores/', '/guia/']) {
      expect(resolvePublicRedirect(path)).toBeNull();
    }
  });
});

describe('handlePublicRedirectEdge', () => {
  it('responde 308 con Location relativa a GET y HEAD', () => {
    for (const method of ['GET', 'HEAD']) {
      const response = handlePublicRedirectEdge(new Request('https://comparador-hardware.com.ar/about/?x=1', { method }));
      expect(response?.status).toBe(308);
      expect(response?.headers.get('Location')).toBe('/acerca?x=1');
    }
  });

  it('deja pasar otros métodos y otras rutas', () => {
    expect(handlePublicRedirectEdge(new Request('https://comparador-hardware.com.ar/about/', { method: 'POST' }))).toBeNull();
    expect(handlePublicRedirectEdge(new Request('https://comparador-hardware.com.ar/acerca'))).toBeNull();
  });
});
