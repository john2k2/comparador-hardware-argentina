import type { Metadata } from 'next';
import { BUDGET_GUIDES } from '@/lib/seo/budget-guides-data';
import { getLatestEditorialReviewDate } from '@/lib/seo/editorial-dates';
import { formatPriceARS } from '@/lib/price-utils';
import { resolveGuiasHubMetadata } from '@/lib/seo/landing-metadata';
import { EditorialUpdatedStamp } from '@/components/seo/EditorialUpdatedStamp';
import { EditorialLinkCard } from '@/components/seo/EditorialLinkCard';
import Link from 'next/link';

export const metadata: Metadata = resolveGuiasHubMetadata();

export const revalidate = 300;

export default function GuiasIndexPage() {
  return (
    <div className="container mx-auto px-4 py-8">
      <header className="mb-8">
        <h1 className="text-[16px] md:text-[20px] font-pixel text-primary mb-3 leading-tight">
          Guías de PC Gamer
        </h1>
        <p className="text-[12px] md:text-[12px] text-muted-foreground font-mono leading-relaxed">
          Elegí componentes según tu presupuesto y compará los precios registrados de tiendas argentinas.
        </p>
        <div className="mt-3">
          <EditorialUpdatedStamp isoDate={getLatestEditorialReviewDate(BUDGET_GUIDES.map((guide) => guide.slug))} />
        </div>
      </header>

      {/* En celular (< 640 px), filas de una lista como en la portada; desde 640 px, las tarjetas de siempre. */}
      <div className="mb-8 grid gap-6 md:grid-cols-3 max-sm:mb-6 max-sm:gap-[3px] max-sm:border-4 max-sm:border-border max-sm:bg-border max-sm:shadow-[6px_6px_0px_0px_var(--color-primary)]" aria-label="Guías por presupuesto">
        {BUDGET_GUIDES.map((guide) => (
          <EditorialLinkCard
            key={guide.slug}
            href={`/guia/${guide.slug}`}
            title={formatPriceARS(guide.budget)}
            description={guide.description}
            actionLabel="Ver guía"
            headingLevel={2}
            layout="row"
          />
        ))}
      </div>

      <section className="bg-card border-4 border-border p-5 md:p-6 max-sm:p-4 pixel-shadow mb-8 max-sm:mb-6">
        <h2 className="text-[12px] md:text-[14px] uppercase font-bold text-primary mb-4">
          [ CÓMO USAR ESTAS GUÍAS ]
        </h2>
        <div className="space-y-3 text-[12px] md:text-[12px] leading-relaxed normal-case text-foreground/85 font-mono max-sm:font-sans">
          <p>
            Cada guía parte de un presupuesto en pesos argentinos. Las piezas se eligen del catálogo con
            disponibilidad informada. Revisá la fecha de cada oferta: el stock y el precio final se confirman
            en el comercio. El armador permite revisar compatibilidad, piezas faltantes y costo de envío.
          </p>
          <p>
            Las builds incluyen siempre: procesador, motherboard, memoria RAM, tarjeta gráfica, almacenamiento,
            fuente de alimentación y gabinete. No incluyen periféricos ni monitor, pero damos recomendaciones
            opcionales para completar tu setup. Antes de comprar, verificá que todos los componentes sean compatibles
            entre sí. Si tenés dudas, consultá nuestra sección de comparativas o la página de contacto.
          </p>
          <p>
            El rendimiento depende del juego, la resolución, los ajustes y las piezas exactas.
            Un monto en pesos no garantiza una cantidad de FPS. Contrastá las pruebas de la CPU y la GPU
            elegidas y revisá sus fuentes antes de decidir.
          </p>
        </div>
      </section>

      <section className="bg-card border-4 border-border p-5 md:p-6 max-sm:p-4 pixel-shadow mb-8 max-sm:mb-6">
        <h2 className="text-[12px] md:text-[14px] uppercase font-bold text-primary mb-4">
          [ CONSEJOS GENERALES ]
        </h2>
        <ul className="space-y-2 text-[12px] leading-relaxed normal-case text-foreground/85 font-mono max-sm:font-sans">
          <li className="flex items-start gap-2">
            <span className="text-primary font-bold shrink-0">01.</span>
            <span>Priorizá la GPU para gaming. Es el componente que más impacta en FPS.</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="text-primary font-bold shrink-0">02.</span>
            <span>No escatimes en la fuente. Una mala PSU puede dañar todos los componentes.</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="text-primary font-bold shrink-0">03.</span>
            <span>El SSD es obligatorio en 2026. No compres PC con HDD como disco principal.</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="text-primary font-bold shrink-0">04.</span>
            <span>Verificá compatibilidad de socket y chipset antes de comprar CPU + motherboard.</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="text-primary font-bold shrink-0">05.</span>
            <span>16GB RAM es el mínimo; 32GB recomendado para gaming moderno y multitarea.</span>
          </li>
        </ul>
      </section>

      {/* Auditoría visual del 04/12: «Armá con tu presupuesto» y «Compará antes de elegir» eran dos
          cajas seguidas con enlaces; ahora es una sola lista con el armador primero. */}
      <section className="bg-card border-4 border-primary p-5 md:p-6 max-sm:p-4 pixel-shadow mb-8 max-sm:mb-6">
        <h2 className="text-[12px] md:text-[14px] uppercase font-bold text-primary mb-3">
          [ ARMÁ O COMPARÁ ]
        </h2>
        <div className="space-y-3 text-[12px] md:text-[12px] leading-relaxed normal-case text-foreground/85 font-mono max-sm:font-sans mb-4">
          <p>
            Ingresá tu monto, ajustá cada pieza y compará ofertas. Podés compartir el armado o descargar el presupuesto sin crear una cuenta.
          </p>
          <p>
            Si ya tenés dos modelos en mente, compará sus ofertas y diferencias para gaming o productividad.
            También podés explorar procesadores y placas de video con precios de varias tiendas.
          </p>
        </div>
        <ul className="flex flex-wrap gap-3 text-[12px] font-mono font-bold uppercase" aria-label="Armar o comparar">
          <li>
            <Link
              href="/guia/armar"
              className="inline-flex min-h-11 items-center border-4 border-primary bg-primary px-4 text-primary-foreground"
            >
              Armá tu PC →
            </Link>
          </li>
          <li>
            <Link href="/comparativa/comparar" className="inline-flex min-h-11 items-center border-2 border-primary px-3 text-primary hover:bg-primary hover:text-primary-foreground transition-colors">
              Comparar productos →
            </Link>
          </li>
          <li>
            <Link href="/comparar/procesadores" className="inline-flex min-h-11 items-center border-2 border-border px-3 text-foreground hover:border-primary transition-colors">
              Ver procesadores →
            </Link>
          </li>
          <li>
            <Link href="/comparar/placas-de-video" className="inline-flex min-h-11 items-center border-2 border-border px-3 text-foreground hover:border-primary transition-colors">
              Ver placas de video →
            </Link>
          </li>
        </ul>
      </section>

      <section className="mt-8 max-sm:mt-6 bg-card border-4 border-border p-5 md:p-6 max-sm:p-4 pixel-shadow">
        <h2 className="text-[12px] md:text-[14px] uppercase font-bold text-primary mb-4">
          [ PREGUNTAS FRECUENTES ]
        </h2>
        {/* Desplegables nativos como en la búsqueda y la comparativa: el texto sigue en el HTML. */}
        <div className="divide-y-2 divide-border border-y-2 border-border text-[12px] md:text-[12px] leading-relaxed normal-case text-foreground/85 font-mono max-sm:font-sans">
          <details>
            <summary className="min-h-11 cursor-pointer py-3 font-bold text-primary marker:text-secondary">¿Se pueden comprar las partes por separado?</summary>
            <p className="pb-4">Sí. Las partes con ofertas observadas recientemente enlazan a la publicación de la tienda y a la ficha para comparar. Confirmá precio y stock antes de comprar.</p>
          </details>
          <details>
            <summary className="min-h-11 cursor-pointer py-3 font-bold text-primary marker:text-secondary">¿Los precios incluyen envío?</summary>
            <p className="pb-4">No, los precios son del producto solamente. El envío varía según la tienda y tu ubicación. Algunas tiendas ofrecen envío gratis en CABA y GBA.</p>
          </details>
          <details>
            <summary className="min-h-11 cursor-pointer py-3 font-bold text-primary marker:text-secondary">¿Qué pasa si un componente no tiene stock?</summary>
            <p className="pb-4">Buscamos la siguiente oferta disponible que corresponda a la pieza elegida y haya sido observada en las últimas 3 horas. Solo las ofertas que cumplen esos controles aparecen en la lista de compra. Si falta una pieza, el subtotal se identifica como parcial.</p>
          </details>
        </div>
      </section>
    </div>
  );
}
