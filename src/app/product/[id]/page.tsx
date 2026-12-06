import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { headers } from 'next/headers';
import { ProductDetailClient } from '@/components/product/ProductDetailClient';
import { buildCanonicalProductHref, isComparisonProductOrigin } from '@/lib/product/product-cache-utils';
import {
  readCanonicalProductIdByKey,
  readCanonicalProductIdForProductId,
  readProductDetailByIdFromDatabase,
} from '@/lib/persistence/product-read';
import { getAvailableComparableStorePrices } from '@/lib/price-utils';
import { decideProductPageIndexing } from '@/lib/seo/product-indexing';
import { serializeJsonLd } from '@/lib/seo/serialize-jsonld';
import { SITE_NAME } from '@/lib/site-config';
import type { Product } from '@/lib/types';
import { getProductContent } from '@/lib/product/product-seo-content';
import { buildProductRelatedLinks } from '@/lib/product/product-related-links';
import { isStableRuntimeMode } from '@/lib/server/runtime-flags';
import { getStableFixtureProductById } from '@/lib/server/stable-search-fixtures';
import { ProductPriceHistory } from '@/components/product/ProductPriceHistory';
import { PriceAlertForm } from '@/components/product/PriceAlertForm';
import { readProductPriceHistory } from '@/lib/persistence/product-price-history';
import { summarizePriceHistory } from '@/lib/product/price-history-summary';
import {
  PRODUCT_TITLE_SUFFIX,
  buildCanonicalUrl,
  buildProductDescription,
  buildProductJsonLd,
  buildShortProductTitle,
  getRecentProductOffers,
  resolveProductImage,
} from '@/lib/product/product-page-metadata';

type ProductPageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ from?: string | string[] }>;
};

const getPresentationNow = cache(() => Date.now());

const getProductForPage = cache(async (id: string): Promise<Product | null> => {
  // El detalle E2E debe resolver el mismo catálogo sintético que la búsqueda.
  if (isStableRuntimeMode()) {
    return getStableFixtureProductById(id);
  }
  try {
    return await readProductDetailByIdFromDatabase(id);
  } catch (error) {
    console.warn('[Product Page] DB-first detail unavailable for metadata/render:', error);
    return null;
  }
});

const getCanonicalProductIdForPage = cache((id: string): Promise<string | null> => {
  const read = isStableRuntimeMode()
    ? getProductForPage(id).then((product) => product?.canonicalProductKey
      ? readCanonicalProductIdByKey(product.canonicalProductKey, product)
      : null)
    : readCanonicalProductIdForProductId(id);
  // Se inicia antes de saber si la ficha existe; si termina en notFound nadie la espera.
  read.catch(() => undefined);
  return read;
});

export const revalidate = 3600;
export const dynamicParams = true;

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { id } = await params;
  const canonicalRead = getCanonicalProductIdForPage(id);
  const product = await getProductForPage(id);

  if (!product) {
    return {
      title: 'Producto no encontrado',
      description: 'El producto solicitado no esta disponible en este momento.',
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const title = buildShortProductTitle(product);
  const description = buildProductDescription(product);
  const canonicalProductId = product.canonicalProductKey ? await canonicalRead : null;
  const resolvedCanonicalId = canonicalProductId ?? id;
  const comparableStoreCount = getAvailableComparableStorePrices(product.prices, product).length;
  const indexing = decideProductPageIndexing({
    product,
    resolvedCanonicalId,
    comparableStoreCount,
  });
  const indexableProduct = indexing.status === 'index';
  const url = buildCanonicalUrl(resolvedCanonicalId);
  const image = resolveProductImage(product);

  return {
    title: {
      absolute: `${title}${PRODUCT_TITLE_SUFFIX}`,
    },
    description,
    alternates: indexableProduct
      ? {
          canonical: url,
        }
      : undefined,
    robots: {
      index: indexableProduct,
      follow: true,
    },
    openGraph: {
      type: 'website',
      url,
      title: `${title}${PRODUCT_TITLE_SUFFIX}`,
      description,
      images: [
        {
          url: image,
          alt: title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title}${PRODUCT_TITLE_SUFFIX}`,
      description,
      images: [image],
    },
  };
}

export default async function ProductDetailPage({ params, searchParams }: ProductPageProps) {
  const { id } = await params;
  const canonicalRead = getCanonicalProductIdForPage(id);
  const product = await getProductForPage(id);
  if (!product) {
    notFound();
  }
  const from = (await searchParams)?.from;

  // Una clave heredada puede unir OEM, outlet y modelos con cooler.
  // Redirigir únicamente cuando la variante del agrupado coincide.
  if (product.canonicalProductKey) {
    const canonicalProductId = await canonicalRead;
    // El comparador conserva la publicación elegida. Metadata sigue indicando
    // la variante canónica, sin transferir identidad ni sustituir el lector.
    if (canonicalProductId && canonicalProductId !== id && !isComparisonProductOrigin(from)) {
      permanentRedirect(buildCanonicalProductHref(canonicalProductId, from));
    }
  }
  
  const comparableStoreCount = getAvailableComparableStorePrices(product.prices, product).length;
  const indexing = decideProductPageIndexing({
    product,
    resolvedCanonicalId: id,
    comparableStoreCount,
  });
  const jsonLd = indexing.status === 'index'
    ? buildProductJsonLd(product, id)
    : null;
  const nonce = (await headers()).get('x-content-security-policy-nonce') ?? undefined;
  const history = await getPriceHistoryForPage(product);

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
        />
      )}
      <ProductDetailClient canRequestRefresh={process.env.ENABLE_ON_DEMAND_REFRESH === '1'} id={id} initialProduct={product} initialNow={getPresentationNow()} />
      {/* Rediseño del 06/12/2026: historial y alerta lado a lado en escritorio (una columna si no hay historial). */}
      <div className={history ? 'container mx-auto px-4 pb-6 grid gap-6 lg:grid-cols-2 items-stretch' : 'container mx-auto px-4 pb-6'}>
        {history && <ProductPriceHistory {...history} />}
        <PriceAlertForm productId={id} currentPrice={currentLowFor(product)} />
      </div>
      {product && <ProductSeoSupport product={product} />}
    </>
  );
}

function currentLowFor(product: Product): number | null {
  const today = getRecentProductOffers(product).map((price) => price.price).filter((price) => price > 0);
  return today.length ? Math.min(...today) : null;
}

async function getPriceHistoryForPage(product: Product) {
  if (isStableRuntimeMode()) return null;
  const rows = await readProductPriceHistory(product);
  const nowMs = getPresentationNow();
  const summary = rows ? summarizePriceHistory(rows, nowMs) : null;
  if (!summary) return null;
  const storeNames = Object.fromEntries(product.prices.map((price) => [price.storeId, price.storeName || price.storeId]));
  const today = getRecentProductOffers(product).map((price) => price.price).filter((price) => price > 0);
  return { summary, currentLow: today.length ? Math.min(...today) : null, storeNames, nowMs };
}

function ProductSeoSupport({ product }: { product: Product }) {
  const content = getProductContent(product);
  const related = buildProductRelatedLinks(product);
  const relatedLinks = [related.category, ...related.comparisons, ...related.guides];
  return (
    <section className="container mx-auto px-4 pb-10">
      <details className="bg-card border-[3px] border-border p-4 md:p-6 pixel-shadow">
        <summary className="min-h-11 cursor-pointer font-mono text-base font-bold text-secondary">Antes de comprar: compatibilidad y condiciones</summary>
        <div className="max-w-[75ch] font-body text-base leading-relaxed text-foreground/85 mt-4 space-y-5">
          <p>{content.intro}</p>
          <ul className="list-disc pl-5 space-y-2">{content.tips.map((tip) => <li key={tip}>{tip}</li>)}</ul>
          {content.faqs.map((faq) => <div key={faq.question}><h2 className="font-body! normal-case text-base font-bold text-primary mb-2">{faq.question}</h2><p>{faq.answer}</p></div>)}
        </div>
      </details>
      <nav aria-labelledby="product-related-title" className="mt-5 max-w-[90ch]">
        <h2 id="product-related-title" className="font-body! normal-case text-base font-bold text-primary mb-1">Seguí comparando</h2>
        <ul className="font-body text-sm flex flex-wrap gap-x-5">
          {relatedLinks.map((link) => (
            <li key={link.href}>
              <a href={link.href} className="inline-flex min-h-11 items-center text-secondary underline underline-offset-4">{link.label}</a>
            </li>
          ))}
        </ul>
      </nav>
      <p className="font-body text-sm leading-relaxed text-muted-foreground mt-5 max-w-[90ch]">
        {SITE_NAME} compara publicaciones de tiendas. La compra y sus condiciones se acuerdan con el comercio. Los enlaces patrocinados o afiliados se identifican cuando corresponde. Consultá <a href="/acerca" className="text-secondary underline underline-offset-4">cómo comparamos</a>.
      </p>
    </section>
  );
}
