import type { DropCardData } from './drop-snapshot';
import { COMPARABLE_CATEGORIES } from '../comparison/categories';
import { withStoreReferral } from '../commercial';
import { serializeJsonLd } from '../seo/serialize-jsonld';
import { SITE_URL } from '../site-config';
import { sectionTitleClassName } from '../../components/ui/section-title-style';

// Sólo las plantillas internas producen marcado. Escapar siempre el catálogo,
// incluso cuando un nombre o un enlace contiene comillas o etiquetas.
class Markup {
  constructor(readonly value: string) {}
}
type Slot = string | number | Markup | Markup[] | false | undefined;
function escapeSlot(value: Slot): string {
  if (value instanceof Markup) return value.value;
  if (Array.isArray(value)) return value.map(escapeSlot).join('');
  if (value === false || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  if (!/[&<>"']/.test(value)) return value;
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}
function html(strings: TemplateStringsArray, ...values: Slot[]) {
  let result = strings[0];
  for (let i = 0; i < values.length; i++) result += escapeSlot(values[i]) + strings[i + 1];
  return new Markup(result);
}

export const OFFERS_SLOT = '<!--offers-list-->';
// Bajas visibles por categoría; el resto queda en un desplegable. Las bajas llegan ordenadas de
// mayor a menor, así que se ven primero las más grandes. Una sola categoría (motherboards, 35 de
// 60 el 02/12/2026) llevaba la página a 16.000 px en celular.
const VISIBLE_PER_CATEGORY = 6;

// Lista de filas: el fondo con el color del borde dibuja las líneas entre bajas.
const dropsGridClass = 'flex flex-col gap-[3px] border-[3px] border-border bg-border shadow-[6px_6px_0px_0px_var(--color-primary)]';
// Cada enlace mide 44 px de alto en celular, como el resto de los enlaces táctiles del sitio, y 24 px desde 768 px.
const cardLinkClass = 'inline-flex min-h-11 items-center font-mono text-xs text-secondary underline underline-offset-4 md:min-h-6';

// Rediseño del 06/12/2026 (canvas aprobado): cada baja es una fila de una lista, como en la búsqueda. En
// celular: porcentaje arriba y nombre, precio, típico y acciones apilados a todo el ancho (con la columna del
// porcentaje a la izquierda el nombre cortaba en más líneas); desde 1024 px, una fila de
// tabla (baja, producto, precio de hoy, típico de 30 días y acciones). Las acciones van en el último div.
// Mantener este módulo fuera del grafo de identidad y del catálogo preparado.
// Las bajas sólo admiten importes positivos. Para precios habituales evitar
// inicializar ICU al primer pedido, conservando el formato de price-utils.
function formatPriceARS(value: number) {
  if (value >= 1e12 || value < 0) {
    return value.toLocaleString('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
  }
  const digits = String(Math.round(value));
  let amount = '';
  for (let end = digits.length; end > 3; end -= 3) amount = '.' + digits.slice(end - 3, end) + amount;
  return '$\u00a0' + digits.slice(0, (digits.length - 1) % 3 + 1) + amount;
}

// Las observaciones son de las últimas 24 h. Argentina usa UTC−3 sin
// cambio estacional. Desplazar la fecha completa también cubre el cambio de día.
function observationTime(date: Date) {
  const local = new Date(date.getTime() - 3 * 3600_000).toISOString();
  return local.slice(8, 10) + '/' + local.slice(5, 7) + ', ' + local.slice(11, 16);
}

function card(drop: DropCardData) {
  const observed = drop.observedAt;
  const percent = Math.round(drop.dropPercent * 100);
  return html`
    <li class="flex flex-col gap-1 bg-card p-3 sm:p-4 lg:grid lg:grid-cols-[64px_minmax(0,1fr)_150px_190px_auto] lg:items-center lg:gap-x-5 lg:py-3">
      <div class="flex flex-wrap items-center gap-2 lg:block">
        <span class="grid h-8 place-items-center bg-primary px-2 font-mono text-sm font-bold text-primary-foreground lg:h-9 lg:px-0">-${percent}%</span>
        ${drop.lowest30 && html`<span class="font-mono text-xs font-bold text-secondary lg:hidden">Mínimo de 30 días</span>`}
      </div>
      <div class="min-w-0 flex flex-col gap-1">
        <a href="/product/${encodeURIComponent(drop.product.id)}" class="-my-3 py-3 font-body text-base font-bold leading-snug hover:underline lg:line-clamp-1">
          ${drop.product.name}
        </a>
      </div>
      <p class="font-mono text-sm lg:text-right">
        <strong class="text-primary text-lg">${formatPriceARS(drop.today)}</strong>
        <span class="text-muted-foreground"> en ${drop.storeName}</span>
        ${observed && Number.isFinite(observed.getTime()) && html`
          <time class="block text-xs text-muted-foreground" datetime="${observed.toISOString()}">
            Relevado ${observationTime(observed)} (AR)
          </time>
        `}
        ${drop.lowest30 && html`<span class="hidden font-bold text-secondary lg:block">Mínimo de 30 días</span>`}
      </p>
      <p class="font-mono text-xs text-muted-foreground lg:text-right" title="${drop.days} días con datos">
        Típico (${drop.days} días): ${formatPriceARS(drop.typical)}
      </p>
      <div class="-mb-2 flex flex-wrap gap-x-4 lg:mb-0 lg:justify-end lg:gap-x-3">
        <a href="/product/${encodeURIComponent(drop.product.id)}" class="${cardLinkClass}">Comparar tiendas</a>
        <a href="${withStoreReferral(drop.url)}" target="_blank" rel="nofollow noopener" class="${cardLinkClass}">Ver en ${drop.storeName} →</a>
      </div>
    </li>
  `;
}

export function renderOffers(drops: DropCardData[] | null, nonce: string): string {
  if (!drops) return '<p role="status" data-offers-unavailable="true" class="border-2 border-border bg-card p-4 font-mono text-sm">No pudimos leer las bajas de precio en este momento. Volvé en unos minutos.</p>';
  if (!drops.length) return '<p role="status" class="border-2 border-border bg-card p-4 font-mono text-sm">No encontramos bajas de al menos el 5 % frente al precio típico de 30 días. Probá el <a href="/search" class="underline">comparador de precios</a>.</p>';
  const groups = COMPARABLE_CATEGORIES
    .map((category) => ({ ...category, drops: drops.filter((drop) => drop.product.category === category.id) }))
    .filter((group) => group.drops.length > 0);
  const jsonLd = {
    '@context': 'https://schema.org', '@type': 'ItemList', name: 'Bajas de precio de hardware',
    itemListElement: drops.slice(0, 30).map((drop, index) => ({
      '@type': 'ListItem', position: index + 1, url: `${SITE_URL}/product/${encodeURIComponent(drop.product.id)}`, name: drop.product.name,
    })),
  };


  const nav = groups.length > 1 && html`<nav aria-label="Bajas por categoría" class="mb-8 flex flex-wrap gap-2">
    ${groups.map(({id, label, drops}) => html`<a href="#bajas-${id}" class="inline-flex min-h-11 items-center gap-2 border-2 border-border bg-card px-3 font-mono text-xs font-bold hover:border-primary hover:text-primary">
      ${label}<span class="text-muted-foreground">${drops.length}<span class="sr-only"> ${drops.length === 1 ? 'baja' : 'bajas'}</span></span>
    </a>`)}
  </nav>`;
  const sections = groups.map(({id, label, drops}, index) => {
    const rest = drops.slice(VISIBLE_PER_CATEGORY);
    return html`<section id="bajas-${id}" class="mb-4" aria-labelledby="bajas-${id}-titulo">
      <details ${index === 0 && 'open'} class="group/cat border-[3px] border-border bg-card">
        <summary class="flex min-h-14 cursor-pointer items-center justify-between gap-3 px-4 py-3 marker:content-none [&::-webkit-details-marker]:hidden">
          <h2 id="bajas-${id}-titulo" class="${sectionTitleClassName}"><span aria-hidden="true">[ </span>${label}<span aria-hidden="true"> ]</span></h2>
          <span class="font-mono text-sm font-bold">${drops.length} ${drops.length === 1 ? 'baja' : 'bajas'} <span aria-hidden="true" class="inline-block transition-transform group-open/cat:rotate-180">▾</span></span>
        </summary>
        <div class="border-t-[3px] border-border p-3 sm:p-4">
          <ul class="${dropsGridClass}">${drops.slice(0, VISIBLE_PER_CATEGORY).map(card)}</ul>
          ${rest.length > 0 && html`<details class="mt-4">
            <summary class="min-h-11 cursor-pointer py-3 font-mono text-sm font-bold text-secondary marker:text-secondary">
              Ver ${rest.length} ${rest.length === 1 ? 'baja' : 'bajas'} más de ${label}
            </summary>
            <ul class="mt-2 ${dropsGridClass}">${rest.map(card)}</ul>
          </details>`}
        </div>
      </details>
    </section>`;
  });
  return html`<script type="application/ld+json" nonce="${nonce}">${new Markup(serializeJsonLd(jsonLd))}</script>${nav}${sections}`.value;
}
