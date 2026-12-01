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

// La consulta compara cada producto con sus 30 días anteriores: alcanza con regenerar cada 30 min.
export const revalidate = 1800;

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
      <Link href={`/product/${encodeURIComponent(drop.product.id)}`} prefetch={false} className="font-body text-base font-bold leading-snug hover:underline">
        {drop.product.name}
      </Link>
      <p className="font-mono text-sm">
        <strong className="text-primary text-lg">{formatPriceARS(drop.today)}</strong>
        <span className="text-muted-foreground"> en {drop.storeName}</span>
      </p>
      <p className="font-mono text-xs text-muted-foreground">
        Precio típico de 30 días: {formatPriceARS(drop.typical)} · {drop.days} días con datos
      </p>
      <div className="mt-auto flex flex-wrap gap-3 pt-1">
        <Link href={`/product/${encodeURIComponent(drop.product.id)}`} prefetch={false} className="font-mono text-xs text-secondary underline underline-offset-4">Comparar tiendas</Link>
        <a href={withStoreReferral(drop.url)} target="_blank" rel="nofollow noopener" className="font-mono text-xs text-secondary underline underline-offset-4">Ver en {drop.storeName} →</a>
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
      <header className="mb-8 max-w-3xl">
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

      {groups.map((group) => (
        <section key={group.id} className="mb-10" aria-labelledby={`bajas-${group.id}`}>
          <h2 id={`bajas-${group.id}`} className="font-pixel text-xs md:text-sm text-secondary mb-4">{group.label}</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {group.drops.map((drop) => <DropCard key={drop.product.id} drop={drop} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}
