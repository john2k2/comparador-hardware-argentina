import type { Metadata } from 'next';
import { COMPARISONS } from '@/lib/seo/comparisons-data';
import { groupComparisonsByCategory } from '@/lib/seo/comparison-groups';
import { getLatestEditorialReviewDate } from '@/lib/seo/editorial-dates';
import { resolveComparativasHubMetadata } from '@/lib/seo/landing-metadata';
import { EditorialUpdatedStamp } from '@/components/seo/EditorialUpdatedStamp';
import { EditorialLinkCard } from '@/components/seo/EditorialLinkCard';
import Link from 'next/link';

export const metadata: Metadata = resolveComparativasHubMetadata();

export const revalidate = 300;

export default function ComparativasIndexPage() {
  return (
    <div className="container mx-auto px-4 py-8">
      <header className="mb-8">
        <h1 className="text-[16px] md:text-[20px] font-pixel text-primary mb-3 leading-tight">
          Comparaciones de Hardware
        </h1>
        <p className="text-[12px] md:text-[12px] text-muted-foreground font-mono leading-relaxed">
          Contrastá costos y rendimiento de los componentes más buscados en Argentina.
          Encontrá la mejor opción para tu presupuesto.
        </p>
        <div className="mt-3">
          <EditorialUpdatedStamp isoDate={getLatestEditorialReviewDate(COMPARISONS.map((comparison) => comparison.slug))} />
        </div>
      </header>

      <section className="mb-8 border-4 border-primary bg-primary/10 p-5 pixel-shadow md:p-6 max-sm:mb-6 max-sm:p-4">
        <p className="text-[12px] font-bold text-muted-foreground">NUEVO COMPARADOR ABIERTO</p>
        <h2 className="mt-2 text-[13px] font-bold text-primary">Elegí cualquier producto del catálogo</h2>
        <p className="mt-3 text-[12px] font-mono leading-relaxed">
          Compará dos componentes del mismo tipo por precio actual, ofertas, especificaciones y compatibilidad informada.
        </p>
        <Link href="/comparativa/comparar" className="mt-4 inline-flex min-h-11 items-center border-2 border-primary bg-primary px-4 text-[12px] font-bold text-primary-foreground hover:bg-primary/90">
          ARMAR COMPARACIÓN →
        </Link>
      </section>

      {/* Auditoría visual del 04/12: agrupadas por tipo, como en el canvas aprobado. Cada grupo
          enlaza a la landing de su categoría. En celular (< 640 px), filas de una lista como en la
          portada; desde 640 px, las tarjetas de siempre. Desde 1024 px, tres columnas: cada grupo
          trae tres comparativas y con dos quedaba un hueco en la segunda fila. */}
      <div className="space-y-8 max-sm:space-y-6">
        {groupComparisonsByCategory(COMPARISONS).map((group) => (
          <section key={group.category} aria-labelledby={`comparativas-${group.category}`}>
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 max-sm:mb-3">
              <h2 id={`comparativas-${group.category}`} className="text-[12px] md:text-[14px] uppercase font-bold text-primary">
                [ {group.label} ]
              </h2>
              <Link href={group.landingPath} className="inline-flex min-h-11 items-center text-[12px] font-mono font-bold text-foreground hover:text-primary transition-colors">
                Ver precios de {group.label.charAt(0).toLowerCase() + group.label.slice(1)} →
              </Link>
            </div>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6 max-sm:gap-[3px] max-sm:border-4 max-sm:border-border max-sm:bg-border">
              {group.comparisons.map((comparison) => (
                <EditorialLinkCard
                  key={comparison.slug}
                  href={`/comparativa/${comparison.slug}`}
                  title={`${comparison.product1.name} vs ${comparison.product2.name}`}
                  description={comparison.description}
                  actionLabel="Ver comparativa"
                  headingLevel={3}
                  layout="row"
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
