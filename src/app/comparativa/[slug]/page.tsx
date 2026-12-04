import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { readProductsFromDatabase } from '@/lib/persistence/product-read';
import { resolveCanonicalProductIds } from '@/lib/seo/canonical-product-links';
import { formatPriceARS } from '@/lib/price-utils';
import { resolveComparisonPricing } from '@/lib/seo/comparison-pricing';
import { resolveComparisonPageMetadata } from '@/lib/seo/landing-metadata';
import { 
  getComparisonBySlug, 
  findProductInComparison,
  type ComparisonDefinition 
} from '@/lib/seo/comparisons-data';
import { serializeJsonLd } from '@/lib/seo/serialize-jsonld';
import { getEditorialReviewDate } from '@/lib/seo/editorial-dates';
import { SITE_NAME, SITE_URL } from '@/lib/site-config';
import { ComparisonBenchSources } from '@/components/seo/ComparisonBenchSources';
import { BuilderCta } from '@/components/seo/BuilderCta';
import { EditorialUpdatedStamp } from '@/components/seo/EditorialUpdatedStamp';
import Link from 'next/link';
import type { Product } from '@/lib/types';
import { buildCategoryLandingPath } from '@/lib/seo/category-landing-routes';
import { buildBreadcrumbListNode, buildComparisonBreadcrumbs } from '@/lib/seo/page-breadcrumbs';
import { Fragment } from 'react';
import { DEFAULT_OG_IMAGE } from '@/lib/seo/metadata';
import { getEditorialMethodology } from '@/lib/seo/editorial-methodology';
import { EditorialMethodology } from '@/components/seo/EditorialMethodology';
import { EditorialAdPreview } from '@/components/adsense/EditorialAdPreview';
import { StoreOutboundLink } from '@/components/functional/StoreOutboundLink';
import { OfferReportLink } from '@/components/commercial/OfferReportLink';
import { cn } from '@/lib/utils';

type Props = {
  params: Promise<{ slug: string }>;
};

export async function generateStaticParams() {
  const { getAllComparisonSlugs } = await import('@/lib/seo/comparisons-data');
  return getAllComparisonSlugs().map(slug => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return resolveComparisonPageMetadata(slug);
}

export const dynamic = 'force-dynamic';

export default async function ComparisonPage({ params }: Props) {
  const { slug } = await params;
  const comparison = getComparisonBySlug(slug);
  
  if (!comparison) {
    notFound();
  }

  // Filtrar por modelo en la base: no transformar mil filas dentro del Worker
  // para encontrar solo dos productos. Los aliases se contrastan después.
  const definitions = [comparison.product1, comparison.product2];
  const allProducts = (
    await Promise.all(
      definitions.map((definition) =>
        readProductsFromDatabase({ limit: 32, category: definition.category, query: definition.searchTerms[0] }).catch(() => []),
      ),
    )
  ).flat();
  const nonce = (await headers()).get('x-content-security-policy-nonce') ?? undefined;

  const { product1, product2 } = findProductInComparison(comparison, allProducts);
  // «VER DETALLES» va a la ficha agrupada a la que redirigiría el producto encontrado (sin 308 ni noindex).
  const canonicalProductIds = await resolveCanonicalProductIds([product1?.id, product2?.id]);
  const pricing = resolveComparisonPricing({
    product1Name: comparison.product1.name,
    product2Name: comparison.product2.name,
    product1Prices: product1?.prices,
    product2Prices: product2?.prices,
    product1: product1 ?? undefined,
    product2: product2 ?? undefined,
  });
  const p1Prices = pricing.side1.prices;
  const p2Prices = pricing.side2.prices;
  const p1BestPrice = pricing.side1.bestPrice ?? 0;
  const p2BestPrice = pricing.side2.bestPrice ?? 0;
  const methodology = getEditorialMethodology(slug);
  const editorialDate = getEditorialReviewDate(slug);
  const breadcrumbs = buildComparisonBreadcrumbs(comparison);

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Breadcrumb */}
      <nav aria-label="Ruta de navegación" className="text-[12px] md:text-[12px] text-muted-foreground mb-6 font-mono flex flex-wrap gap-x-1 break-words">
        {breadcrumbs.map((crumb, index) => index < breadcrumbs.length - 1 ? (
          <Fragment key={crumb.path}>
            <Link href={crumb.path} className="inline-flex min-h-11 items-center hover:text-primary transition-colors">{crumb.name}</Link>
            <span className="mx-2">/</span>
          </Fragment>
        ) : (
          <span key={crumb.path} className="text-foreground">{crumb.name}</span>
        ))}
      </nav>

      {/* Header */}
      <header className="mb-8">
        <h1 className="font-mono! text-base md:text-[20px] md:font-pixel! text-primary mb-3 leading-snug tracking-normal break-words max-w-full">
          {comparison.product1.name} vs {comparison.product2.name}
        </h1>
        <p className="text-[12px] md:text-[12px] text-muted-foreground font-mono leading-relaxed">
          {comparison.description}
        </p>
        <div className="mt-3">
          <EditorialUpdatedStamp isoDate={editorialDate} />
        </div>
      </header>

      {/* Introducción. En celular (< 640 px) las secciones usan menos relleno y el texto corrido va en
          letra de lectura: en monoespaciada a 14 px una columna de 340 px parte cada frase en muchas líneas. */}
      <section className={SECTION}>
        <h2 className="text-[12px] md:text-[14px] uppercase font-bold text-primary mb-4">
          [ INTRODUCCION ]
        </h2>
        <div className="space-y-3 text-[12px] md:text-[12px] leading-relaxed normal-case text-foreground/85 font-mono max-sm:font-sans">
          <p>
            <strong>{comparison.product1.name}</strong> prioriza {comparison.product1.pros[0].toLowerCase()}, mientras que{' '}
            <strong>{comparison.product2.name}</strong> se destaca por {comparison.product2.pros[0].toLowerCase()}.
            La mejor elección depende del uso, la compatibilidad y las ofertas comparables disponibles hoy.
          </p>
          <p>
            {pricing.storeCoverageCopy} El rendimiento, el consumo y las temperaturas los tomamos de
            reviews de TechPowerUp (resumen, no copia). Acá el dato propio es el precio en tiendas
            argentinas que informaron stock al observar la publicación.
          </p>
          <p>
            Compará la variante exacta, VRAM o socket, consumo, garantía y condiciones de envío. Si no hay una oferta
            comparable observada en las últimas tres horas para ambos modelos, no mostramos un ganador de precio.
            Las referencias de hasta 24 horas se conservan por separado. Confirmá ambos valores en las tiendas antes de decidir.
          </p>
        </div>
      </section>

      {/* Quick Comparison */}
      <section className={SECTION}>
        <h2 className="text-[12px] md:text-[14px] uppercase font-bold text-primary mb-4">
          [ RESUMEN RÁPIDO ]
        </h2>

        {/* En celular los dos modelos van lado a lado; de 640 a 767 px siguen apilados como antes. */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-1 sm:gap-6 md:grid-cols-2">
          {/* Product 1 */}
          <ProductCard 
            product={comparison.product1}
            realProduct={product1}
            canonicalProductIds={canonicalProductIds}
            prices={p1Prices}
            bestPrice={p1BestPrice}
          />

          {/* Product 2 */}
          <ProductCard 
            product={comparison.product2}
            realProduct={product2}
            canonicalProductIds={canonicalProductIds}
            prices={p2Prices}
            bestPrice={p2BestPrice}
          />
        </div>

        {pricing.canDeclareWinner && pricing.cheaperName && pricing.priceDiff != null && (
          <div className="mt-4 p-3 bg-primary/10 border-2 border-primary text-[12px] font-mono max-sm:font-sans">
            Según las últimas observaciones, <strong>{pricing.cheaperName}</strong> figuró ${formatPriceARS(pricing.priceDiff).replace('$', '')} más barato. La diferencia puede haber cambiado.
          </div>
        )}
      </section>

      {/* Specs Comparison */}
      <section className={SECTION}>
        <h2 className="text-[12px] md:text-[14px] uppercase font-bold text-primary mb-4">
          [ ESPECIFICACIONES ]
        </h2>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-1 sm:gap-6 md:grid-cols-2">
          <ProductSpecs product={comparison.product1} />
          <ProductSpecs product={comparison.product2} />
        </div>
      </section>

      {/* Price Table */}
      {(p1Prices.length > 0 || p2Prices.length > 0) && (
        <section className={SECTION}>
          <h2 className="text-[12px] md:text-[14px] uppercase font-bold text-primary mb-4">
            [ COMPARATIVA DE PRECIOS POR TIENDA ]
          </h2>
          <p className="mb-4 text-[12px] md:text-[12px] font-mono max-sm:font-sans text-muted-foreground">Precios observados en las últimas 24 horas, no garantizados. Abrí cada publicación para comprobar precio, stock y variante antes de comprar.</p>
          
          <div className="overflow-x-auto">
            <table className="w-full text-[12px] md:text-[12px] font-mono [&_td]:max-sm:px-1.5 [&_th]:max-sm:px-1.5">
              <thead>
                <tr className="border-b-2 border-border">
                  <th className="text-left py-2 px-3">Tienda</th>
                  <th className="text-right py-2 px-3">{comparison.product1.name}</th>
                  <th className="text-right py-2 px-3">{comparison.product2.name}</th>
                  {/* En celular la columna de la diferencia no entra: se lee comparando las dos anteriores. */}
                  <th className="text-right py-2 px-3 max-sm:hidden">Diferencia observada</th>
                </tr>
              </thead>
              <tbody>
                {Array.from(new Set([...p1Prices, ...p2Prices].map(p => p.storeId))).map((storeId, index) => {
                  const p1Offer = p1Prices.find(p => p.storeId === storeId);
                  const p2Offer = p2Prices.find(p => p.storeId === storeId);
                  const p1Price = p1Offer?.price ?? 0;
                  const p2Price = p2Offer?.price ?? 0;
                  const store = p1Offer?.storeName || p2Offer?.storeName || storeId;
                  const diff = p1Price && p2Price ? p1Price - p2Price : 0;
                  
                  return (
                    <tr key={storeId} className="border-b border-border/50">
                      <td className="py-2 px-3">{store}</td>
                      <td className="text-right py-2 px-3">
                        {p1Offer ? <ObservedStorePrice offer={p1Offer} store={store} product={product1} definition={comparison.product1} position={index + 1} /> : '-'}
                      </td>
                      <td className="text-right py-2 px-3">
                        {p2Offer ? <ObservedStorePrice offer={p2Offer} store={store} product={product2} definition={comparison.product2} position={index + 1} /> : '-'}
                      </td>
                      <td className={`text-right py-2 px-3 max-sm:hidden ${diff > 0 ? 'text-secondary' : diff < 0 ? 'text-destructive' : ''}`}>
                        {diff !== 0 ? formatPriceARS(Math.abs(diff)) : '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <ComparisonBenchSources sources={comparison.sources} />
      {methodology && <EditorialMethodology content={methodology} collapsible />}
      <EditorialAdPreview pathname={`/comparativa/${slug}`} contentReady={Boolean(methodology)} />
      <BuilderCta />

      {/* Conclusion */}
      <section className={SECTION}>
        <h2 className="text-[12px] md:text-[14px] uppercase font-bold text-primary mb-4">
          [ CONCLUSION ]
        </h2>

        <p className="text-[12px] md:text-[12px] leading-relaxed normal-case tracking-normal text-foreground/85 font-mono max-sm:font-sans">
          {comparison.conclusion}
        </p>
      </section>

      {comparison.faqs.length > 0 && (
        <section className={SECTION}>
          <h2 className="text-[12px] md:text-[14px] uppercase font-bold text-primary mb-4">
            [ PREGUNTAS FRECUENTES ]
          </h2>
          {/* Desplegables como en la búsqueda (#89): la respuesta sigue en el HTML y en el FAQPage. */}
          <div className="divide-y-2 divide-border border-y-2 border-border">
            {comparison.faqs.map((faq) => (
              <details key={faq.question}>
                <summary className="min-h-11 cursor-pointer py-3 font-mono text-sm leading-5 text-secondary marker:text-secondary">
                  <h3 className="inline text-[12px] md:text-[12px] font-bold normal-case tracking-normal text-foreground font-mono">
                    {faq.question}
                  </h3>
                </summary>
                <p className="pb-4 text-[12px] md:text-[12px] leading-relaxed normal-case tracking-normal text-foreground/85 font-mono max-sm:font-sans">
                  {faq.answer}
                </p>
              </details>
            ))}
          </div>
          <p className="mt-2">
            <Link
              href={buildCategoryLandingPath(comparison.product1.category)}
              className="inline-flex min-h-11 items-center text-[12px] md:text-[12px] font-bold uppercase text-primary hover:underline"
            >
              {comparison.product1.category === 'procesadores' ? 'Comparar procesadores →' : 'Ver precios de la categoría →'}
            </Link>
          </p>
        </section>
      )}

      {/* FAQ Schema */}
      <script
        type="application/ld+json"
        nonce={nonce}
        suppressHydrationWarning
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd({
            '@context': 'https://schema.org',
            '@graph': [
              {
                '@type': 'Article',
                headline: comparison.title,
                description: comparison.description,
                url: `${SITE_URL}/comparativa/${comparison.slug}`,
                inLanguage: 'es-AR',
                dateModified: `${editorialDate}T00:00:00.000Z`,
                author: { '@type': 'Organization', '@id': `${SITE_URL}#organization`, name: SITE_NAME },
                publisher: { '@id': `${SITE_URL}#organization` },
                image: DEFAULT_OG_IMAGE,
              },
              buildBreadcrumbListNode(breadcrumbs),
              {
                '@type': 'FAQPage',
                mainEntity: comparison.faqs.map(faq => ({
                  '@type': 'Question',
                  name: faq.question,
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: faq.answer,
                  },
                })),
              },
            ],
          }),
        }}
      />
    </div>
  );
}

function ProductCard({ 
  product, 
  realProduct, 
  prices, 
  bestPrice,
  canonicalProductIds = {},
}: { 
  product: ComparisonDefinition['product1'];
  realProduct?: Product;
  prices: Product['prices'];
  bestPrice: number;
  canonicalProductIds?: Readonly<Record<string, string>>;
}) {
  const bestOffer = prices[0];
  const bestStoreUrl = bestOffer ? safeStoreUrl(bestOffer.url) : null;
  const storeCount = prices.length === 0
    ? 'Sin observaciones recientes de precio y stock'
    : prices.length === 1
      ? '1 tienda informó stock en las últimas 24 h'
      : `${prices.length} tiendas informaron stock en las últimas 24 h`;
  // En celular la tarjeta mide unos 170 px de ancho: las especificaciones quedan en su sección, el
  // reporte en la tabla de precios (si la hay) y la tienda con la fecha en una línea corta. Es flex
  // sólo en celular (para bajar «VER DETALLES»): desde 640 px un flex en columna estiraría los enlaces.
  return (
    <div className="min-w-0 border-2 border-border p-4 max-sm:flex max-sm:flex-col max-sm:p-3">
      <h3 className="text-[12px] font-bold text-foreground mb-2">{product.name}</h3>
      <div className="text-[12px] text-muted-foreground mb-2 font-mono max-sm:hidden">{product.specs}</div>
      <div className="text-[16px] sm:text-[24px] md:text-[28px] font-pixel text-primary mb-1 break-words max-sm:font-mono max-sm:text-lg max-sm:font-bold max-sm:leading-snug">
        {bestPrice > 0 ? formatPriceARS(bestPrice) : 'Sin precio reciente'}
      </div>
      <p className="text-[12px] text-muted-foreground font-mono max-sm:hidden">{storeCount}</p>
      {bestOffer && <p className="mt-1 text-[12px] text-muted-foreground font-mono max-sm:hidden">Menor precio observado en {bestOffer.storeName || bestOffer.storeId} el {formatObservationDate(bestOffer.lastUpdated)}. Puede haber cambiado.</p>}
      <p className="text-[12px] text-muted-foreground font-sans sm:hidden">
        {bestOffer
          ? <>Menor en <strong className="text-foreground">{bestOffer.storeName || bestOffer.storeId}</strong>,{' '}
            obs. {formatShortObservationDate(bestOffer.lastUpdated)}.{' '}
            {prices.length === 1 ? '1 tienda con stock' : `${prices.length} tiendas con stock`} en 24 h.</>
          : storeCount}
      </p>
      {bestStoreUrl && bestOffer && <StoreOutboundLink className="inline-flex min-h-11 items-center text-[12px] text-secondary hover:underline"
        tracking={{ productId: realProduct?.id, productName: realProduct?.name ?? product.name, category: product.category,
          storeId: bestOffer.storeId, storeName: bestOffer.storeName || bestOffer.storeId, price: bestOffer.price,
          position: 1, ctaId: 'comparison_best_offer', destinationUrl: bestStoreUrl, surface: 'comparison', linkType: 'organic' }}>
        Comprobar en tienda →</StoreOutboundLink>}
      {/* Con precios, su oferta está en la tabla con su propio reporte; sin precios no hay tabla y queda acá. */}
      <OfferReportLink className={cn('block mt-2', prices.length > 0 && 'max-sm:hidden')} context={{ productId: realProduct?.id,
        productName: realProduct?.name ?? product.name, storeId: bestOffer?.storeId,
        storeName: bestOffer?.storeName, offerUrl: bestStoreUrl ?? undefined }} />
      {realProduct && (
        <Link
          href={`/product/${canonicalProductIds[realProduct.id] ?? realProduct.id}`}
          className="inline-flex min-h-11 items-center mt-3 text-[12px] bg-primary text-primary-foreground px-3 py-2 hover:bg-primary/90 transition-colors max-sm:mt-auto max-sm:justify-center"
        >
          {/* La flecha es decorativa; en celular no entra en el botón de 126 px y lo partía en dos líneas. */}
          {/* Espacio duro: dentro del inline-flex el span es un ítem y un espacio común al principio se pierde. */}
          VER DETALLES<span aria-hidden="true" className="max-sm:hidden">{' '}→</span>
        </Link>
      )}
    </div>
  );
}

/** Especificaciones, ventajas y desventajas de un modelo; en celular, una columna de dos. */
function ProductSpecs({ product }: { product: ComparisonDefinition['product1'] }) {
  const list = 'text-[12px] font-mono space-y-1 max-sm:font-sans';
  return (
    <div className="min-w-0 border-2 border-border p-4 max-sm:p-3">
      <h3 className="text-[12px] font-bold text-primary mb-3">{product.name}</h3>
      {/* Desde 640 px, la línea de siempre; en celular, un dato por renglón para que no se corte a mitad. */}
      <p className="text-[12px] font-mono mb-3 max-sm:hidden">{product.specs}</p>
      <ul className="mb-3 space-y-1 font-mono text-[12px] sm:hidden">
        {product.specs.split('|').map((spec) => <li key={spec}>{spec.trim()}</li>)}
      </ul>

      <div className="mb-3">
        <div className="text-[12px] text-secondary font-bold mb-1">✓ VENTAJAS</div>
        <ul className={list}>
          {product.pros.map((pro, i) => (
            <li key={i}>• {pro}</li>
          ))}
        </ul>
      </div>

      <div>
        <div className="text-[12px] text-destructive font-bold mb-1">✗ DESVENTAJAS</div>
        <ul className={list}>
          {product.cons.map((con, i) => (
            <li key={i}>• {con}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Secciones de la comparativa: en celular, menos relleno (16 px en lugar de 20). */
const SECTION = 'bg-card border-4 border-border p-5 md:p-6 max-sm:p-4 pixel-shadow mb-8 max-sm:mb-6';

/** «3/12 14:05»: día, mes y hora de 24 h en Argentina (sin «p. m.», que es-AR agrega con hour: 'numeric'). */
function formatShortObservationDate(value: Date | string | number): string {
  const parts = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' }).formatToParts(new Date(value));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? '';
  return `${part('day')}/${part('month')} ${part('hour')}:${part('minute')}`;
}

function formatObservationDate(value: Date | string | number): string {
  return new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(value)) + ' (Argentina)';
}

function safeStoreUrl(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    return url.protocol === 'https:' && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

function ObservedStorePrice({ offer, store, product, definition, position }: {
  offer: Product['prices'][number]; store: string; product?: Product;
  definition: ComparisonDefinition['product1']; position: number;
}) {
  const url = safeStoreUrl(offer.url);
  // En celular, fecha corta («obs. 3/12 22:43») y «Reportar»: con la fecha larga cada fila medía unos 200 px.
  return (
    <div>
      {url ? <StoreOutboundLink className="text-secondary hover:underline max-sm:whitespace-nowrap" ariaLabel={`Comprobar precio de ${store} en la tienda`}
        tracking={{ productId: product?.id, productName: product?.name ?? definition.name, category: definition.category,
          storeId: offer.storeId, storeName: store, price: offer.price, position, ctaId: 'comparison_store_price',
          destinationUrl: url, surface: 'comparison', linkType: 'organic' }}>{formatPriceARS(offer.price)} ↗</StoreOutboundLink> : formatPriceARS(offer.price)}
      <span className="block text-[12px] text-muted-foreground max-sm:hidden">Obs. {formatObservationDate(offer.lastUpdated)}</span>
      <span className="block text-[12px] text-muted-foreground sm:hidden">obs. {formatShortObservationDate(offer.lastUpdated)}</span>
      <OfferReportLink compactLabel context={{ productId: product?.id, productName: product?.name ?? definition.name,
        storeId: offer.storeId, storeName: store, offerUrl: url ?? undefined }} />
    </div>
  );
}
