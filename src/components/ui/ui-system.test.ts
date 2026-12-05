import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button, buttonClassName } from './Button';
import { Panel, panelClassName } from './Panel';
import { SectionTitle } from './SectionTitle';

const render = (element: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(element);

describe('Button', () => {
  it('sin href es un button type="button" con 44 px de alto', () => {
    const markup = render(createElement(Button, null, 'Reintentar'));
    expect(markup).toMatch(/^<button type="button"/);
    expect(markup).toContain('pixel-button');
    expect(markup).toContain('min-h-11');
  });

  it('con href interno es un enlace sin prefetch; con href externo, un <a> con sus atributos', () => {
    const internal = render(createElement(Button, { href: '/search', variant: 'outline' }, 'Buscar'));
    expect(internal).toMatch(/^<a [^>]*href="\/search"/);
    expect(internal).not.toContain('<button');
    expect(internal).toContain('border-border');
    const external = render(createElement(Button, { href: 'https://tienda.example/p', target: '_blank', rel: 'nofollow noopener', variant: 'secondary' }, 'Ver en la tienda'));
    expect(external).toContain('target="_blank"');
    expect(external).toContain('rel="nofollow noopener"');
  });

  it('cada variante tiene su forma y el tamaño lg mide 48 px', () => {
    expect(buttonClassName({ variant: 'primary' })).toContain('pixel-button');
    expect(buttonClassName({ variant: 'secondary' })).toContain('border-primary');
    expect(buttonClassName({ variant: 'outline' })).toContain('border-border');
    expect(buttonClassName({ variant: 'link' })).toContain('underline');
    expect(buttonClassName({ size: 'lg' })).toContain('min-h-12');
    expect(buttonClassName({ size: 'lg' })).not.toContain('min-h-11');
    expect(buttonClassName({ fullWidth: true })).toContain('w-full');
    for (const variant of ['primary', 'secondary', 'outline', 'link'] as const) {
      expect(buttonClassName({ variant })).toContain('focus-visible:outline-2');
    }
  });

  it('respeta un type explícito y disabled', () => {
    const markup = render(createElement(Button, { type: 'submit', disabled: true }, 'Enviar'));
    expect(markup).toContain('type="submit"');
    expect(markup).toContain('disabled=""');
  });
});

describe('Panel', () => {
  it('section: borde de 4 px y sombra; inset: borde de 2 px sin sombra', () => {
    expect(panelClassName()).toContain('border-4');
    expect(panelClassName()).toContain('pixel-shadow');
    expect(panelClassName({ variant: 'inset' })).toContain('border-2');
    expect(panelClassName({ variant: 'inset' })).not.toContain('shadow');
    expect(panelClassName({ tone: 'primary' })).toContain('pixel-shadow-primary');
    expect(panelClassName({ density: 'compact' })).toContain('p-4');
  });

  it('dibuja el elemento pedido con sus atributos', () => {
    const markup = render(createElement(Panel, { as: 'aside', 'aria-label': 'Aviso', tone: 'secondary' }, 'Texto'));
    expect(markup).toMatch(/^<aside [^>]*aria-label="Aviso"/);
    expect(markup).toContain('border-secondary');
  });
});

describe('SectionTitle', () => {
  it('rojo, en mayúsculas, con corchetes que el lector de pantalla no lee', () => {
    const markup = render(createElement(SectionTitle, { id: 'faq' }, 'Preguntas frecuentes'));
    expect(markup).toMatch(/^<h2 id="faq"/);
    expect(markup).toContain('text-primary');
    expect(markup).toContain('uppercase');
    expect(markup).toContain('<span aria-hidden="true">[ </span>Preguntas frecuentes<span aria-hidden="true"> ]</span>');
  });

  it('puede ser un h3', () => {
    expect(render(createElement(SectionTitle, { as: 'h3' }, 'Fuentes'))).toMatch(/^<h3/);
  });
});
