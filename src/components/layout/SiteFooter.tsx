import Link from 'next/link';
import { CommercialDisclosure } from '@/components/functional/CommercialDisclosure';
import { SITE_BRAND_SHORT } from '@/lib/site-config';
import { AnalyticsPreferencesButton } from '@/components/functional/AnalyticsPreferences';

const columnTitleClass = 'font-semibold text-card-foreground mb-2 md:mb-4 text-[12px] uppercase';
// Cada enlace mide 44 px de alto en celular y 24 px desde 768 px (WCAG 2.5.8): no necesita separación extra.
// El botón «Preferencias de privacidad» usa la misma clase: se ve y mide como sus vecinos.
const footerLinkClass = 'min-h-11 md:min-h-6 flex items-center hover:text-primary transition-colors';
const listClass = 'md:space-y-1 text-[12px] md:text-sm text-muted-foreground';

export function SiteFooter() {
  return (
    <footer className="border-t border-border py-8 md:py-12 mt-16 bg-card relative z-10">
      <div className="w-full max-w-[1440px] mx-auto px-4 xl:px-8">
        {/* En celular la marca e «Información» ocupan las dos columnas; «Categorías» y «Comparar» van lado a lado. */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-4 md:gap-8 mb-6 md:mb-8">
          <div className="col-span-2 md:col-span-1">
            <p className={columnTitleClass}>{SITE_BRAND_SHORT}</p>
            <p className="text-[12px] md:text-sm text-muted-foreground leading-relaxed">
              Compará precios de hardware entre tiendas argentinas y comprobá las condiciones antes de comprar.
            </p>
          </div>
          <div>
            <p className={columnTitleClass}>Categorías</p>
            <ul className={listClass}>
              <li><Link prefetch={false} href="/comparar/procesadores" className={footerLinkClass}>Procesadores</Link></li>
              <li><Link prefetch={false} href="/comparar/placas-de-video" className={footerLinkClass}>Placas de video</Link></li>
              <li><Link prefetch={false} href="/comparar/motherboards" className={footerLinkClass}>Motherboards</Link></li>
              <li><Link prefetch={false} href="/comparar/memoria-ram" className={footerLinkClass}>Memoria RAM</Link></li>
              <li><Link prefetch={false} href="/comparar/perifericos" className={footerLinkClass}>Periféricos</Link></li>
            </ul>
          </div>
          <div>
            <p className={columnTitleClass}>Comparar</p>
            <ul className={listClass}>
              <li><Link prefetch={false} href="/comparativa/comparar" className={footerLinkClass}>Comparar dos productos</Link></li>
              <li><Link prefetch={false} href="/search" className={footerLinkClass}>Buscar precios</Link></li>
              <li><Link prefetch={false} href="/comparativa" className={footerLinkClass}>Comparativas verificadas</Link></li>
              <li><Link prefetch={false} href="/guia/armar" className={footerLinkClass}>Armar una PC</Link></li>
            </ul>
          </div>
          <div className="col-span-2 md:col-span-1">
            <p className={columnTitleClass}>Información</p>
            <ul className={`grid grid-cols-2 gap-x-4 md:block ${listClass}`}>
              <li><Link prefetch={false} href="/acerca" className={footerLinkClass}>Acerca de y cómo funciona</Link></li>
              <li><Link prefetch={false} href="/privacidad" className={footerLinkClass}>Política de privacidad</Link></li>
              <li><AnalyticsPreferencesButton enabled={Boolean(process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID)} className={`${footerLinkClass} text-left`} /></li>
              <li><Link prefetch={false} href="/terminos" className={footerLinkClass}>Términos de uso</Link></li>
              <li><Link prefetch={false} href="/contacto" className={footerLinkClass}>Contacto</Link></li>
              {process.env.ENEBA_AFFILIATE_PILOT_ENABLED === '1' && (
                <li><Link prefetch={false} href="/juegos-digitales" className={footerLinkClass}>Juegos digitales · enlaces afiliados</Link></li>
              )}
            </ul>
          </div>
        </div>
        <div className="border-t border-border pt-6 md:pt-8 text-center text-[12px] md:text-sm text-muted-foreground leading-relaxed">
          <p>&copy; Comparador Hardware Argentina. Todos los derechos reservados.</p>
          <p className="mt-2">Precios aproximados sujetos a cambios según disponibilidad y actualizaciones de cada tienda.</p>
          <CommercialDisclosure className="mt-4 md:mt-6 text-left" compact />
        </div>
      </div>
    </footer>
  );
}
