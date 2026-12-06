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

const dropsGridClass = 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3';
// Cada enlace mide 44 px de alto en celular, como el resto de los enlaces táctiles del sitio, y 24 px desde 768 px.
const cardLinkClass = 'inline-flex min-h-11 items-center font-mono text-xs text-secondary underline underline-offset-4 md:min-h-6';

export const metadata: Metadata = buildPublicPageMetadata({
  path: '/ofertas',
  title: 'Bajas de precio de hardware hoy en Argentina',
  description: 'Componentes de PC con el mejor precio de hoy por debajo de su precio típico de 30 días en tiendas de Argentina. Sin descuentos inflados.',
});

function DropCard({ drop }: { drop: PriceDrop }) {
  const percent = Math.round(drop.dropPercent * 100);
  return (
    <li className="border-2 border-border bg-card p-4 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="border-2 border-primary bg-primary px-2 py-0.5 font-mono text-sm font-bold text-primary-foreground">-{percent}%</span>
        {drop.lowest30 && <span className="border-2 border-secondary px-2 py-0.5 font-mono text-xs font-bold text-secondary">Mínimo de 30 días</span>}
      </div>
      {/* Relleno y margen negativo iguales: la zona táctil pasa de 22 a 46 px sin mover la tarjeta (arriba y abajo no hay otros enlaces). */}
      <Link href={`/product/${encodeURIComponent(drop.product.id)}`} prefetch={false} className="-my-3 py-3 font-body text-base font-bold leading-snug hover:underline">
        {drop.product.name}
      </Link>
      <p className="font-mono text-sm">
        <strong className="text-primary text-lg">{formatPriceARS(drop.today)}</strong>
        <span className="text-muted-foreground"> en {drop.storeName}</span>
      </p>
      <p className="font-mono text-xs text-muted-foreground">
        Precio típico de 30 días: {formatPriceARS(drop.typical)} · {drop.days} días con datos
      </p>
      {/* En celular los enlaces de 44 px ya traen aire arriba y abajo: el margen negativo lo descuenta del espacio y del relleno de la tarjeta. */}
      <div className="-mt-1 -mb-3 flex flex-wrap gap-x-4 sm:mt-auto md:mb-0 md:gap-3 md:pt-1">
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
    '@context': 'https://schema.org', '@type': 'ItemList', name: 'Bajas de precio de hardware hoy',
    itemListElement: drops.slice(0, 30).map((drop, index) => ({
      '@type': 'ListItem', position: index + 1, url: `${SITE_URL}/product/${encodeURIComponent(drop.product.id)}`, name: drop.product.name,
    })),
  } : null;

  return (
    <div className="container mx-auto px-4 py-8">
      {jsonLd && <script type="application/ld+json" nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />}
      <header className="mb-6 max-w-3xl">
        <h1 className="font-pixel text-[16px] md:text-[20px] leading-tight text-primary mb-3">Bajas de precio de hoy</h1>
        <p className="font-body text-base leading-relaxed">
          Componentes cuyo mejor precio de hoy está al menos 5 % por debajo de su precio típico de los últimos 30 días.
        </p>
        <p className="mt-2 font-mono text-xs leading-relaxed text-muted-foreground">
          El precio típico es la mediana de los precios mínimos con stock de cada día: un aumento previo para &quot;bajar&quot; el precio no cuenta como baja.
          Sólo mostramos ofertas actuales de la misma pieza y productos con al menos 5 días de historial. Confirmá precio y stock en la tienda.
        </p>
      </header>

      {drops === null && (
        <p role="status" className="border-2 border-border bg-card p-4 font-mono text-sm">No pudimos leer las bajas de precio en este momento. Volvé en unos minutos.</p>
      )}
      {drops !== null && drops.length === 0 && (
        <p role="status" className="border-2 border-border bg-card p-4 font-mono text-sm">Hoy no hay bajas de más de 5 % frente al precio típico de 30 días. Probá el <Link href="/search" className="underline">comparador de precios</Link>.</p>
      )}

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

      {groups.map((group) => {
        const rest = group.drops.slice(VISIBLE_PER_CATEGORY);
        return (
          <section key={group.id} id={`bajas-${group.id}`} className="mb-10 scroll-mt-24" aria-labelledby={`bajas-${group.id}-titulo`}>
            <SectionTitle id={`bajas-${group.id}-titulo`} className="mb-4">{group.label}</SectionTitle>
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
          </section>
        );
      })}
    </div>
  );
}
