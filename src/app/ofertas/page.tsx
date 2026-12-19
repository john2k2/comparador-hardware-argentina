import type { Metadata } from 'next';
import Link from 'next/link';
import { headers } from 'next/headers';
import { buildPublicPageMetadata } from '@/lib/seo/metadata';
import { serializeJsonLd } from '@/lib/seo/serialize-jsonld';
import { readPriceDrops } from '@/lib/offers/price-drops-reader';
import type { PriceDrop } from '@/lib/offers/price-drops';
import { COMPARABLE_CATEGORIES } from '@/lib/comparison/dynamic-comparison';
import { formatPriceARS } from '@/lib/price-utils';
import { withStoreReferral } from '@/lib/commercial';
import { SITE_URL } from '@/lib/site-config';
import { SectionTitle } from '@/components/ui/SectionTitle';

// La consulta compara cada producto con sus 30 días anteriores: alcanza con regenerar cada 30 min.
export const revalidate = 1800;

// Bajas visibles por categoría; el resto queda en un desplegable. Las bajas llegan ordenadas de
// mayor a menor, así que se ven primero las más grandes. Una sola categoría (motherboards, 35 de
// 60 el 02/12/2026) llevaba la página a 16.000 px en celular.
const VISIBLE_PER_CATEGORY = 6;

// Lista de filas: el fondo con el color del borde dibuja las líneas entre bajas.
const dropsGridClass = 'flex flex-col gap-[3px] border-[3px] border-border bg-border shadow-[6px_6px_0px_0px_var(--color-primary)]';
// Cada enlace mide 44 px de alto en celular, como el resto de los enlaces táctiles del sitio, y 24 px desde 768 px.
const cardLinkClass = 'inline-flex min-h-11 items-center font-mono text-xs text-secondary underline underline-offset-4 md:min-h-6';

// Abre el desplegable de la categoría al llegar por el índice (#bajas-…) o con un enlace directo.
const OPEN_CATEGORY_SCRIPT = `(()=>{const o=()=>{const s=location.hash&&document.getElementById(location.hash.slice(1));const d=s&&s.querySelector('details');if(d)d.open=true};addEventListener('hashchange',o);document.addEventListener('DOMContentLoaded',o);o()})()`;

export const metadata: Metadata = buildPublicPageMetadata({
  path: '/ofertas',
  title: 'Bajas de precio de hardware en Argentina',
  description: 'Precios observados en tiendas argentinas frente al historial de cada publicación. Compará otras tiendas y sumá el envío antes de comprar.',
});

// Rediseño del 06/12/2026 (canvas aprobado): cada baja es una fila de una lista, como en la búsqueda. En
// celular: porcentaje arriba y nombre, precio, típico y acciones apilados a todo el ancho (con la columna del
// porcentaje a la izquierda el nombre cortaba en más líneas); desde 1024 px, una fila de
// tabla (baja, producto, precio de hoy, típico de 30 días y acciones). Las acciones van en el último div.
const argentinaTime = new Intl.DateTimeFormat('es-AR', {
  timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function DropCard({ drop }: { drop: PriceDrop }) {
  const observed = drop.product.prices.find((p) =>
    p.url === drop.url && p.price === drop.today && (p.storeName || p.storeId) === drop.storeName
  )?.lastUpdated;
  const percent = Math.round(drop.dropPercent * 100);
  return (
    <li className="flex flex-col gap-1 bg-card p-3 sm:p-4 lg:grid lg:grid-cols-[64px_minmax(0,1fr)_150px_190px_auto] lg:items-center lg:gap-x-5 lg:py-3">
      {/* En celular «Mínimo de esta publicación en 30 días» va al lado del porcentaje; en escritorio, debajo del precio. */}
      <div className="flex flex-wrap items-center gap-2 lg:block">
        <span className="grid h-8 place-items-center bg-primary px-2 font-mono text-sm font-bold text-primary-foreground lg:h-9 lg:px-0">-{percent}%</span>
        {drop.lowest30 && <span className="font-mono text-xs font-bold text-secondary lg:hidden">Mínimo de esta publicación en 30 días</span>}
      </div>
      <div className="min-w-0 flex flex-col gap-1">
        {/* Relleno y margen negativo iguales: la zona táctil pasa de 22 a 46 px sin mover la fila. */}
        <Link href={`/product/${encodeURIComponent(drop.product.id)}`} prefetch={false} className="-my-3 py-3 font-body text-base font-bold leading-snug hover:underline lg:line-clamp-1">
          {drop.product.name}
        </Link>
      </div>
      <p className="font-mono text-sm lg:text-right">
        <strong className="text-primary text-lg">{formatPriceARS(drop.today)}</strong>
        <span className="text-muted-foreground"> en {drop.storeName}</span>
        {observed && Number.isFinite(observed.getTime()) && (
          <time className="block text-xs text-muted-foreground" dateTime={observed.toISOString()}>
            Relevado {argentinaTime.format(observed)} (AR)
          </time>
        )}
        {drop.lowest30 && <span className="hidden font-bold text-secondary lg:block">Mínimo de esta publicación en 30 días</span>}
      </p>
      <p className="font-mono text-xs text-muted-foreground lg:text-right" title={`${drop.days} días con datos`}>
        Típico de 30 días: {formatPriceARS(drop.typical)}
        <span className="block">{drop.days} días con datos</span>
      </p>
      <div className="-mb-2 flex flex-wrap gap-x-4 lg:mb-0 lg:justify-end lg:gap-x-3">
        <Link href={`/product/${encodeURIComponent(drop.product.id)}`} prefetch={false} className={cardLinkClass}>Comparar tiendas</Link>
        <a href={withStoreReferral(drop.url)} target="_blank" rel="nofollow noopener" className={cardLinkClass}>Ver en {drop.storeName} →</a>
      </div>
    </li>
  );
}

export default async function OffersPage() {
  const drops = await readPriceDrops(60);
  const nonce = (await headers()).get('x-content-security-policy-nonce') ?? undefined;
  const groups = COMPARABLE_CATEGORIES
    .map((category) => ({ ...category, drops: (drops ?? []).filter((drop) => drop.product.category === category.id) }))
    .filter((group) => group.drops.length > 0);
  const jsonLd = drops?.length ? {
    '@context': 'https://schema.org', '@type': 'ItemList', name: 'Bajas de precio de hardware',
    itemListElement: drops.slice(0, 30).map((drop, index) => ({
      '@type': 'ListItem', position: index + 1, url: `${SITE_URL}/product/${encodeURIComponent(drop.product.id)}`, name: drop.product.name,
    })),
  } : null;

  return (
    <div className="container mx-auto px-4 py-8">
      {jsonLd && <script type="application/ld+json" nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />}
      <header className="mb-6 max-w-3xl">
        <h1 className="font-pixel text-[16px] md:text-[20px] leading-tight text-primary mb-3">Bajas de precio por publicación</h1>
        <p className="font-body text-base leading-relaxed">
          Cada precio está al menos un 5 % por debajo del valor típico de esa publicación. La ficha puede reunir más tiendas y mostrar un precio menor.
        </p>
        <details className="mt-3 border-y-2 border-border">
          <summary className="min-h-11 cursor-pointer py-3 font-mono text-sm font-bold text-secondary marker:text-secondary">Cómo calculamos el precio típico</summary>
          <p className="pb-3 font-mono text-xs leading-relaxed text-muted-foreground">
            Para cada publicación tomamos el menor precio con stock de cada día y calculamos la mediana de los 30 días anteriores. Exigimos al menos 5 días con datos.
            Usamos observaciones de las últimas 24 horas. Abrí «Comparar tiendas», sumá el envío y confirmá stock y forma de pago en el comercio.
          </p>
        </details>
      </header>

      {drops === null && (
        <p role="status" className="border-2 border-border bg-card p-4 font-mono text-sm">No pudimos leer las bajas de precio en este momento. Volvé en unos minutos.</p>
      )}
      {drops !== null && drops.length === 0 && (
        <p role="status" className="border-2 border-border bg-card p-4 font-mono text-sm">No encontramos bajas de al menos el 5 % frente al precio típico de 30 días. Probá el <Link href="/search" className="underline">comparador de precios</Link>.</p>
      )}

      {groups.length > 1 && <script nonce={nonce} dangerouslySetInnerHTML={{ __html: OPEN_CATEGORY_SCRIPT }} />}
      {groups.length > 1 && (
        <nav aria-label="Bajas por categoría" className="mb-8 flex flex-wrap gap-2">
          {groups.map((group) => (
            <a key={group.id} href={`#bajas-${group.id}`} className="inline-flex min-h-11 items-center gap-2 border-2 border-border bg-card px-3 font-mono text-xs font-bold hover:border-primary hover:text-primary">
              {group.label}
              <span className="text-muted-foreground">{group.drops.length}<span className="sr-only"> {group.drops.length === 1 ? 'baja' : 'bajas'}</span></span>
            </a>
          ))}
        </nav>
      )}

      {/* Cada categoría es un desplegable con su cantidad de bajas; la primera queda abierta (canvas del
          06/12/2026: la página medía 10.600 px a 390). El índice abre la categoría que se toca. */}
      {groups.map((group, index) => {
        const rest = group.drops.slice(VISIBLE_PER_CATEGORY);
        return (
          <section key={group.id} id={`bajas-${group.id}`} className="mb-4" aria-labelledby={`bajas-${group.id}-titulo`}>
            <details open={index === 0} className="group/cat border-[3px] border-border bg-card">
            <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-3 px-4 py-3 marker:content-none [&::-webkit-details-marker]:hidden">
              <SectionTitle id={`bajas-${group.id}-titulo`}>{group.label}</SectionTitle>
              <span className="font-mono text-sm font-bold">{group.drops.length} {group.drops.length === 1 ? 'baja' : 'bajas'} <span aria-hidden="true" className="inline-block transition-transform group-open/cat:rotate-180">▾</span></span>
            </summary>
            <div className="border-t-[3px] border-border p-3 sm:p-4">
            <ul className={dropsGridClass}>
              {group.drops.slice(0, VISIBLE_PER_CATEGORY).map((drop) => <DropCard key={drop.product.id} drop={drop} />)}
            </ul>
            {rest.length > 0 && (
              <details className="mt-4">
                <summary className="min-h-11 cursor-pointer py-3 font-mono text-sm font-bold text-secondary marker:text-secondary">
                  Ver {rest.length} {rest.length === 1 ? 'baja' : 'bajas'} más de {group.label}
                </summary>
                <ul className={`mt-2 ${dropsGridClass}`}>
                  {rest.map((drop) => <DropCard key={drop.product.id} drop={drop} />)}
                </ul>
              </details>
            )}
            </div>
            </details>
          </section>
        );
      })}
    </div>
  );
}
