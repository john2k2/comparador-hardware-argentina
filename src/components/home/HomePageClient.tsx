'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ProductGrid, SearchBar } from '@/components/functional';
import { resolveSponsoredStores } from '@/lib/commercial';
import { HOME_BUDGET_GUIDE_LINKS } from '@/lib/seo/home-copy';
import { EditorialLinkCard } from '@/components/seo/EditorialLinkCard';
import { categories, stores as defaultStores } from '@/lib/scrapers/static-data';
import { readRecentlyViewedProducts } from '@/lib/client/recently-viewed';
import type { Product } from '@/lib/types';
import { buildCategoryLandingPath } from '@/lib/seo/category-landing-routes';
import { SponsoredStoresSection } from './SponsoredStoresSection';
import { hydrateProducts } from '@/lib/product-serialization';
import { SectionTitle } from './SectionTitle';
import { EnebaPromotion } from './EnebaPromotion';
import { EnebaBlackFridayBanner } from '@/components/digital-games/EnebaBlackFridayBanner';
import { SectionTitle as BlockTitle } from '@/components/ui/SectionTitle';
import { Button } from '@/components/ui/Button';

const PRIMARY_CATEGORIES = ['procesadores', 'tarjetas-graficas', 'memoria-ram', 'motherboards'];
const RECENT_PRODUCTS_LIMIT = 4;

type HomePageClientProps = {
  latestOffersSection: ReactNode;
  priceDropSection: ReactNode;
  showGamesPromotion?: boolean;
};

export function HomePageClient({ latestOffersSection, priceDropSection, showGamesPromotion = false }: HomePageClientProps) {
  const router = useRouter();
  const sponsoredStores = useMemo(() => resolveSponsoredStores(defaultStores), []);
  const hasSponsoredStores = sponsoredStores.length > 0;
  const [recentProducts, setRecentProducts] = useState<Product[]>([]);

  useEffect(() => {
    const loadRecent = () => {
      setRecentProducts(hydrateProducts(readRecentlyViewedProducts(RECENT_PRODUCTS_LIMIT)));
    };
    loadRecent();
    window.addEventListener('focus', loadRecent);
    return () => window.removeEventListener('focus', loadRecent);
  }, []);

  const handleSearch = (query: string) => {
    const nextQuery = query.trim();
    router.push(nextQuery ? `/search?q=${encodeURIComponent(nextQuery)}` : '/search');
  };

  const categoryLink = (category: (typeof categories)[number]) => (
    <Link key={category.id} href={buildCategoryLandingPath(category.id)} prefetch={false}
      className="flex min-h-14 items-center justify-center border-2 border-border bg-background px-3 py-3 text-center font-mono text-sm font-bold text-foreground transition-colors hover:border-secondary hover:text-secondary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-secondary">
      {category.name}
    </Link>
  );

  return (
    <>
      {/* Escritorio (canvas del 06/12/2026): buscador y «Por qué confiar» en la misma franja. */}
      <div className="mb-8 lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-stretch lg:gap-10">
      <section aria-labelledby="home-search-title" className="mb-6 min-w-0 max-w-full lg:mb-0 lg:flex lg:flex-col lg:justify-center">
        <h1 id="home-search-title" className="mb-2 font-mono! text-lg font-bold text-foreground md:text-xl lg:mb-3 lg:text-3xl lg:leading-tight">
          Compará precios de hardware en más de 30 tiendas argentinas
        </h1>
        <p className="mb-4 max-w-3xl font-body text-sm leading-relaxed text-muted-foreground md:text-base lg:mb-5 lg:text-lg">
          Buscá un componente y mirá en un solo lugar quién lo tiene más barato, con stock y fecha de cada precio. Gratis y sin registrarte.
        </p>
        <SearchBar onSearch={handleSearch} placeholder="[ BUSCAR PRODUCTO... ]" />
        <nav aria-label="Comparar y armar hardware" className="mt-4 flex flex-wrap gap-3">
          <Button href="/comparativa/comparar">Comparar dos modelos</Button>
          <Button href="/guia/armar" variant="outline">Armar una PC</Button>
        </nav>
      </section>

      <section aria-labelledby="home-method-title" className="min-w-0 border-2 border-border bg-card p-4 md:p-5 font-body text-sm leading-relaxed lg:border-[3px] lg:p-6 lg:text-base lg:shadow-[6px_6px_0px_0px_var(--color-primary)]">
        <BlockTitle id="home-method-title">Por qué confiar en nuestras comparaciones</BlockTitle>
        {/* Textos cortos (03/12/2026): el recuadro medía 390 px a 390 de ancho. */}
        <ul className="mt-3 grid gap-4 max-sm:gap-3 md:grid-cols-3 lg:grid-cols-1">
          <li><strong>Mismo modelo.</strong> No mezclamos una RTX 5060 con una 5060 Ti ni 16 GB con 32 GB.</li>
          <li><strong>Cada precio con su fecha.</strong> Las guías y el armador usan precios de las últimas tres horas.</li>
          <li><strong>Costo final.</strong> Sumá el envío de cada tienda y compará totales.</li>
        </ul>
        <p className="mt-3 text-muted-foreground">No vendemos hardware: comprás directo en la tienda. <Link href="/acerca" prefetch={false} className="text-secondary underline underline-offset-4">Cómo comparamos</Link> · <Link href="/contacto" prefetch={false} className="text-secondary underline underline-offset-4">Reportar un precio incorrecto</Link></p>
      </section>
      </div>

      {showGamesPromotion && <EnebaBlackFridayBanner surface="home" />}

      <div className={hasSponsoredStores ? 'grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_320px]' : ''}>
        <div className="min-w-0">
          <nav aria-label="Categorías de hardware" className="mb-8">
            <h2 className="mb-3 text-[12px] font-bold uppercase text-primary">[ Elegí un componente ]</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {categories.filter((category) => PRIMARY_CATEGORIES.includes(category.id)).map(categoryLink)}
            </div>
            <details className="mt-3">
              <summary className="min-h-11 cursor-pointer py-3 font-mono text-sm font-bold text-secondary marker:text-secondary">
                Más categorías: SSD, fuentes, gabinetes y periféricos
              </summary>
              <div className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-3">
                {categories.filter((category) => !PRIMARY_CATEGORIES.includes(category.id)).map(categoryLink)}
              </div>
            </details>
          </nav>

          {recentProducts.length > 0 && (
            <>
              <SectionTitle title="VISTOS RECIENTEMENTE" subtitle="ÚLTIMOS PRODUCTOS QUE ABRISTE" />
              <ProductGrid products={recentProducts} surface="home_recent" />
            </>
          )}

          {latestOffersSection}

          {/* Guías y comparativas en filas de una lista en todos los anchos (el fondo con el color del
              borde dibuja las líneas) y, desde 1024 px, lado a lado (canvas del 06/12/2026). */}
          <div className="lg:grid lg:grid-cols-2 lg:gap-10">
          <div className="min-w-0">
          <SectionTitle title="GUÍAS PC GAMER" subtitle="Elegí una configuración por presupuesto." actionHref="/guia" actionLabel="VER TODAS" />
          <section className="mb-8 grid gap-[3px] border-4 border-border bg-border">
            {HOME_BUDGET_GUIDE_LINKS.map((guide) => (
              <EditorialLinkCard
                key={guide.slug}
                href={`/guia/${guide.slug}`}
                title={guide.title}
                description={guide.target}
                actionLabel="Ver guía"
                layout="list"
              />
            ))}
          </section>
          </div>

          <div className="min-w-0">
          <SectionTitle title="COMPARATIVAS" subtitle="Conocé las diferencias antes de elegir." actionHref="/comparativa" actionLabel="VER TODAS" />
          <section className="mb-8 grid gap-[3px] border-4 border-border bg-border">
            {[
              { slug: 'rtx-4060-vs-rx-7600', title: 'RTX 4060 vs RX 7600', category: 'GPUs' },
              { slug: 'ryzen-5-7600x-vs-ryzen-7-5700x', title: 'Ryzen 5 7600X vs 7 5700X', category: 'CPUs' },
              { slug: 'ddr5-vs-ddr4', title: 'DDR5 vs DDR4', category: 'RAM' },
            ].map((comparison) => (
              <EditorialLinkCard
                key={comparison.slug}
                href={`/comparativa/${comparison.slug}`}
                title={comparison.title}
                description={comparison.category}
                actionLabel="Ver comparativa"
                layout="list"
              />
            ))}
          </section>
          </div>
          </div>

          {priceDropSection}

          {showGamesPromotion && <EnebaPromotion />}
        </div>
        {hasSponsoredStores && (
          <div className="min-w-0 xl:sticky xl:top-28 xl:self-start">
            <SponsoredStoresSection stores={sponsoredStores} compact />
          </div>
        )}
      </div>

    </>
  );
}
