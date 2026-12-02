import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { SearchExperience } from '@/components/search/SearchExperience';
import { BuilderCta } from '@/components/seo/BuilderCta';
import { buildCategoryLandingState } from '@/lib/search/category-landing-state';
import {
  listCategoryLandingSlugs,
  resolveCategoryFromLandingSlug,
} from '@/lib/seo/category-landing-routes';
import { resolveCategoryLandingPageMetadata } from '@/lib/seo/landing-metadata';
import type { HardwareCategory } from '@/lib/types';

type CategoryLandingProps = {
  params: Promise<{ categoria: string }>;
};

type ComparisonIntroCopy = { label: string; title: string; text: string; cta: string };

// Search Console (28/11/2026): estas landings aparecen por "comparar procesadores" y
// "comparar placas de video"; quien llega busca comparar dos modelos.
const COMPARISON_INTROS: Partial<Record<HardwareCategory, ComparisonIntroCopy>> = {
  procesadores: {
    label: 'Comparación de procesadores por modelo y precio',
    title: '¿Qué cambia entre dos procesadores?',
    text: 'Elegí dos modelos AMD o Intel y revisá sus datos técnicos, socket y ofertas para tu uso. Para decidir una compra, sumá el costo de motherboard, RAM y refrigeración; el precio del procesador es sólo una parte. La comparación no sustituye pruebas de rendimiento.',
    cta: 'Comparar dos procesadores →',
  },
  'tarjetas-graficas': {
    label: 'Comparación de placas de video por modelo y precio',
    title: '¿Qué cambia entre dos placas de video?',
    text: 'Elegí dos modelos NVIDIA o AMD y revisá sus especificaciones, VRAM y ofertas para tu uso. Mismo chip no significa misma placa: compará memoria, refrigeración, tamaño y la fuente que piden. La comparación no sustituye pruebas de rendimiento.',
    cta: 'Comparar dos placas de video →',
  },
};

export const revalidate = 120;

export function generateStaticParams() {
  return listCategoryLandingSlugs().map((categoria) => ({ categoria }));
}

export async function generateMetadata({ params }: CategoryLandingProps): Promise<Metadata> {
  return resolveCategoryLandingPageMetadata((await params).categoria);
}

// Va después del h1 y su introducción (antes quedaba un h2 por encima del h1) y antes del
// buscador, así el acceso al comparador sigue en la primera pantalla del celular.
function ComparisonIntro({ copy }: { copy: ComparisonIntroCopy }) {
  return (
    <section className="mb-5 min-w-0" aria-label={copy.label}>
      <div className="border-2 border-border bg-card p-3 sm:p-4 md:p-6">
        <h2 className="font-pixel text-xs leading-relaxed text-primary">{copy.title}</h2>
        <p className="font-body text-sm mt-3 mb-4 max-w-[75ch]">{copy.text}</p>
        <Link href="/comparativa/comparar" prefetch={false} className="pixel-button inline-flex min-h-11 items-center text-xs">{copy.cta}</Link>
        {/* En celular el buscador y los precios siguen inmediatamente debajo. */}
        <p className="hidden sm:block font-body text-xs text-muted-foreground mt-3 max-w-[75ch]">Más abajo podés buscar precios por modelo y entrar a cada tienda para confirmar stock y condiciones de pago.</p>
      </div>
    </section>
  );
}

export default async function CategoryLandingPage({ params }: CategoryLandingProps) {
  const category = resolveCategoryFromLandingSlug((await params).categoria);

  if (!category) {
    notFound();
  }

  const comparisonIntro = COMPARISON_INTROS[category];

  return <>
    <SearchExperience
      state={buildCategoryLandingState(category)}
      landingIntro={comparisonIntro ? <ComparisonIntro copy={comparisonIntro} /> : undefined}
    />
    <div className="container mx-auto px-4"><BuilderCta /></div>
  </>;
}
