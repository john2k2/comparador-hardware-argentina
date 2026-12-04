import type { Metadata } from 'next';
import Link from 'next/link';
import { CommercialDisclosure } from '@/components/functional/CommercialDisclosure';
import { RetroPageShell } from '@/components/layout/RetroPageShell';
import { buildPublicPageMetadata } from '@/lib/seo/metadata';
import { SITE_NAME } from '@/lib/site-config';
import { SCRAPER_USER_AGENT } from '@/lib/scrapers/scraper-user-agent';

export const metadata: Metadata = buildPublicPageMetadata({
  path: '/acerca',
  title: 'Acerca de',
  description: `${SITE_NAME} compara precios de hardware entre múltiples tiendas de Argentina para ayudarte a decidir mejor antes de comprar.`,
});

export default function AcercaPage() {
  return (
    <RetroPageShell
      title="ACERCA DEL PROYECTO"
      subtitle={`${SITE_NAME} centraliza resultados de múltiples tiendas para facilitar la comparación de precios antes de salir a comprar.`}
    >
      <div className="space-y-6 text-[12px] uppercase text-foreground">
        <div className="border-2 border-border p-4 max-sm:p-3 bg-muted/30">
          <p className="leading-relaxed normal-case text-[12px] md:text-[12px] tracking-normal font-mono max-sm:font-sans">
            {SITE_NAME} no vende hardware ni procesa pagos. Su trabajo es ordenar resultados, comparar precios y mostrarte enlaces claros a tiendas argentinas para que puedas decidir con más contexto y menos ruido.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          <div className="border-2 border-border p-4 max-sm:p-3 bg-muted/30">
            <h2 className="text-secondary font-bold mb-2">[ MISIÓN ]</h2>
            <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
              Ahorrarte tiempo al concentrar precios, stock y enlaces de compra en un solo lugar.
            </p>
          </div>
          <div className="border-2 border-border p-4 max-sm:p-3 bg-muted/30">
            <h2 className="text-secondary font-bold mb-2">[ FOCO ]</h2>
            <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
              Priorizar una comparación útil: mismo producto, múltiples tiendas, mejor contexto antes del clic final.
            </p>
          </div>
          <div className="border-2 border-border p-4 max-sm:p-3 bg-muted/30">
            <h2 className="text-secondary font-bold mb-2">[ ESTADO ]</h2>
            <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
              Proyecto activo, todavía en mejora de scrapers, cobertura de tiendas y consistencia de datos.
            </p>
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-4">
          <div className="border-2 border-border p-4 max-sm:p-3 bg-muted/30">
            <h2 className="text-secondary font-bold mb-2">[ CÓMO FUNCIONA ]</h2>
            <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
              Indexamos productos, agrupamos coincidencias, ordenamos mejores precios por tienda y te redirigimos al comercio elegido para completar la compra.
            </p>
          </div>
          <div className="border-2 border-border p-4 max-sm:p-3 bg-muted/30">
            <h2 className="text-secondary font-bold mb-2">[ LÍMITES ]</h2>
            <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
              Los precios, cuotas y stock pueden cambiar entre la última captura y tu visita final a la tienda. Siempre vale el dato del comercio de destino.
            </p>
          </div>
        </div>

        {/* Desplegables nativos (texto en el HTML). «Para tiendas» queda abierto: lo enlaza el User-Agent. */}
        <details className="border-2 border-border p-4 max-sm:p-3 bg-muted/30 space-y-3">
          <summary className="min-h-11 cursor-pointer py-2 marker:text-secondary"><h2 className="inline text-secondary font-bold">[ CRITERIO EDITORIAL ]</h2></summary>
          <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
            El objetivo del proyecto no es listar cualquier resultado sin contexto, sino priorizar coincidencias útiles entre tiendas para que la comparación sea defendible. Cuando una ficha parece duplicada, ambigua o mezcla variantes incompatibles, preferimos marcarla como trabajo en curso antes que mostrar una falsa equivalencia.
          </p>
          <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
            También buscamos que cada página pública tenga una función clara: la home como puerta de entrada, las categorías como landings útiles, y las páginas de producto como comparativas concretas. Ese enfoque guía tanto la indexación como las mejoras de SEO, accesibilidad y rendimiento.
          </p>
        </details>

        <details className="border-2 border-border p-4 max-sm:p-3 bg-muted/30 space-y-3">
          <summary className="min-h-11 cursor-pointer py-2 marker:text-secondary"><h2 className="inline text-secondary font-bold">[ QUÉ ESPERAR DEL SITIO ]</h2></summary>
          <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
            Vas a encontrar enlaces a tiendas, referencias de precio, señales de stock y, cuando aplica, diferencias entre ofertas comparables. Aun así, la decisión final siempre debe validarse dentro de la tienda de destino porque disponibilidad, cuotas, costos de envío y condiciones comerciales pueden cambiar sin previo aviso.
          </p>
          <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
            Si notás errores de agrupación, fichas débiles o precios evidentemente rotos, ese feedback es útil para mejorar la calidad del catálogo. La meta es que el comparador sea cada vez más confiable y menos ruidoso para compras reales en Argentina.
          </p>
        </details>

        <div id="tiendas" className="border-2 border-border p-4 max-sm:p-3 bg-muted/30 space-y-3 scroll-mt-24">
          <h2 className="text-secondary font-bold">[ PARA TIENDAS ]</h2>
          <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
            Leemos precios y stock de fichas públicas de producto. Nos identificamos con el User-Agent <code className="break-all">{SCRAPER_USER_AGENT}</code>, respetamos el Crawl-delay de robots.txt y espaciamos los pedidos a cada tienda.
          </p>
          <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
            Cada salida hacia una tienda lleva <code>utm_source=comparador-hardware</code>, así pueden medir las visitas que les mandamos. Si querés que te leamos de otra forma (un feed, otra frecuencia) o que dejemos de hacerlo, escribinos desde <Link href="/contacto" className="underline">contacto</Link>.
          </p>
        </div>

        <CommercialDisclosure />

        <div className="pt-2">
          <Link href="/search" className="pixel-button inline-flex min-h-11 items-center">
            {'< IR A BUSCAR >'}
          </Link>
        </div>
      </div>
    </RetroPageShell>
  );
}
