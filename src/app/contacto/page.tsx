import type { Metadata } from 'next';
import { Mail, MessageSquare, Shield, Wrench } from 'lucide-react';
import { RetroPageShell } from '@/components/layout/RetroPageShell';
import { ContactEmailLink } from '@/components/commercial/ContactEmailLink';
import { buildPublicPageMetadata } from '@/lib/seo/metadata';
import { buildMailtoHref, SITE_NAME, SITE_URL, SUPPORT_EMAIL } from '@/lib/site-config';
import { buildOfferReportBody, parseOfferReport, type ReportSearchParams } from '@/lib/contact/offer-report';

export const metadata: Metadata = buildPublicPageMetadata({
  path: '/contacto',
  title: 'Contacto',
  description: `Contactá a ${SITE_NAME} para reportar precios incorrectos, productos mal agrupados, enlaces rotos, tiendas nuevas o consultas del comparador.`,
});

export default async function ContactoPage({ searchParams }: { searchParams: Promise<ReportSearchParams> }) {
  const report = parseOfferReport(await searchParams);
  const reportMailto = report ? buildMailtoHref(`${SITE_NAME} - Reporte de oferta`, buildOfferReportBody(report, SITE_URL)) : null;
  const supportMailto = buildMailtoHref(`${SITE_NAME} - Consulta`);
  const commercialMailto = buildMailtoHref(`${SITE_NAME} - Propuesta comercial`);
  const advisoryMailto = buildMailtoHref(`${SITE_NAME} - Asesoría y presupuesto de PC`);

  return (
    <RetroPageShell
      title="CONTACTO"
      subtitle="Consultas generales, reportes de precios o errores de agrupación. Esta página busca dejar claro qué información sirve y qué esperar."
    >
      <div className="space-y-4 text-[12px] uppercase text-foreground">
        <div id="reportar-oferta" className="border-2 border-border bg-card p-4 scroll-mt-24 font-mono text-sm normal-case leading-6">
          <h2 className="text-xs text-secondary mb-3">[ REPORTAR PRECIO O ENLACE ]</h2>
          {report ? <>
            <dl className="space-y-2 break-words">
              <div><dt className="text-muted-foreground">Producto</dt><dd>{report.productName}</dd></div>
              {(report.storeName || report.storeId) && <div><dt className="text-muted-foreground">Tienda</dt><dd>{report.storeName || report.storeId}</dd></div>}
              {report.offerUrl && <div><dt className="text-muted-foreground">Publicación a revisar</dt><dd className="break-all">{report.offerUrl}</dd></div>}
            </dl>
            <p className="my-3">Agregá qué falla y el precio o stock que viste en la tienda. Estos datos identifican tu reporte; no confirman la oferta actual.</p>
            {SUPPORT_EMAIL && reportMailto ? <>
              <ContactEmailLink href={reportMailto} email={SUPPORT_EMAIL} label="Preparar correo de reporte →" purpose="support" ctaId="contact_offer_report_email" />
              <p className="mt-2 text-xs text-muted-foreground">Se abrirá tu correo con el producto y la tienda. Revisá el mensaje y envialo para hacernos llegar el reporte.</p>
            </> : <p>El correo de reportes todavía no está habilitado. Conservá la ficha y el enlace para compartirlos cuando el canal esté disponible.</p>}
          </> : <p>Usá «Reportar precio o enlace» junto a una oferta para incluir el producto y la tienda en tu consulta.</p>}
        </div>
        <div className="border-2 border-border p-4 max-sm:p-3 bg-muted/30">
          <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
            Si detectás un precio roto, una URL incorrecta, un producto mal agrupado o querés sumar una tienda, este es el punto de referencia para contacto operativo del proyecto.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-4">
        <div id="asesoria-pc" className="border-4 border-secondary p-4 bg-secondary/10 scroll-mt-24">
          <Wrench className="w-5 h-5 text-secondary mb-3" />
          <h2 className="text-secondary font-bold mb-2">[ ASESORÍA DE PC ]</h2>
          <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans mb-3">
            Contanos para qué vas a usar la PC, tu presupuesto y si ya tenés componentes. Revisamos compatibilidad y prioridades antes de que compres. El primer contacto sirve para definir alcance, plazo y costo de la asesoría.
          </p>
          {SUPPORT_EMAIL && advisoryMailto ? (
            <ContactEmailLink href={advisoryMailto} email={SUPPORT_EMAIL} purpose="pc_advisory" ctaId="contact_pc_advisory_email" />
          ) : (
            <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
              El canal de asesoría se habilitará cuando el correo operativo esté configurado.
            </p>
          )}
        </div>

        <div className="border-2 border-border p-4 max-sm:p-3 bg-muted/30">
          <Mail className="w-5 h-5 text-primary mb-3" />
          <h2 className="text-secondary font-bold mb-2">[ EMAIL ]</h2>
          {SUPPORT_EMAIL && supportMailto ? (
            <ContactEmailLink href={supportMailto} email={SUPPORT_EMAIL} purpose="support" />
          ) : (
            <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
              Canal de correo pendiente de configuración pública. Antes de monetizar conviene definir un email operativo real.
            </p>
          )}
        </div>

        <div className="border-2 border-border p-4 max-sm:p-3 bg-muted/30 space-y-3">
          <h2 className="text-secondary font-bold">[ TIENDAS Y PUBLICIDAD ]</h2>
          <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
            Las tiendas pueden consultar por espacios identificados como patrocinados. El orden orgánico sigue criterios independientes y no vendemos posiciones en resultados, backlinks ni ventas garantizadas.
          </p>
          <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
            La propuesta inicial es un piloto de alcance acotado, con ubicación, periodo y métricas de derivación definidas antes de empezar. Se informa de forma clara cuándo un enlace forma parte de un acuerdo comercial.
          </p>
          {SUPPORT_EMAIL && commercialMailto ? (
            <ContactEmailLink href={commercialMailto} email={SUPPORT_EMAIL} purpose="commercial" />
          ) : (
            <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
              El canal comercial se habilitará cuando el correo operativo esté configurado y probado.
            </p>
          )}
        </div>

        <div className="border-2 border-border p-4 max-sm:p-3 bg-muted/30">
          <MessageSquare className="w-5 h-5 text-primary mb-3" />
          <h2 className="text-secondary font-bold mb-2">[ QUÉ ENVIAR ]</h2>
          <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
            Incluí la URL, el nombre del producto, la tienda involucrada y una descripción breve del problema para acelerar la revisión.
          </p>
        </div>

        <div className="border-2 border-border p-4 max-sm:p-3 bg-muted/30">
          <Shield className="w-5 h-5 text-primary mb-3" />
          <h2 className="text-secondary font-bold mb-2">[ REPORTES ]</h2>
          <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
            Si un precio parece absurdo o una ficha no corresponde al mismo producto, lo tratamos como prioridad porque afecta la confianza y la comparación.
          </p>
        </div>
        </div>

        {/* Desplegables nativos: el texto sigue en el HTML. Margen en los párrafos (no space-y): cerrado, el summary no es el último hijo y space-y le dejaba 12 px debajo. */}
        <details className="border-2 border-border p-4 max-sm:p-3 bg-muted/30 [&>p]:mt-3">
          <summary className="min-h-11 cursor-pointer py-2 marker:text-secondary"><h2 className="inline text-secondary font-bold">[ TIEMPOS ]</h2></summary>
          <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
            No hay SLA formal todavía. Mientras el proyecto siga en etapa de mejora, las respuestas y correcciones dependen de disponibilidad operativa.
          </p>
        </details>

        <details className="border-2 border-border p-4 max-sm:p-3 bg-muted/30 [&>p]:mt-3">
          <summary className="min-h-11 cursor-pointer py-2 marker:text-secondary"><h2 className="inline text-secondary font-bold">[ REPORTES ÚTILES ]</h2></summary>
          <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
            Los reportes más valiosos son los que ayudan a verificar problemas concretos: producto mal agrupado, enlace roto, precio imposible, stock inconsistente o una categoría que no refleja bien la intención de búsqueda. Si enviás capturas o ejemplos específicos, el análisis suele ser mucho más rápido.
          </p>
          <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
            También es útil indicar si el error aparece en desktop o mobile, si se repite en varias páginas y si el problema impacta comparación, confianza o navegación. Eso permite priorizar mejor entre correcciones editoriales, técnicas o de scraping.
          </p>
        </details>

        <details className="border-2 border-border p-4 max-sm:p-3 bg-muted/30 [&>p]:mt-3">
          <summary className="min-h-11 cursor-pointer py-2 marker:text-secondary"><h2 className="inline text-secondary font-bold">[ ALCANCE DEL CONTACTO ]</h2></summary>
          <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
            Este canal está pensado para consultas relacionadas con el comparador. No gestionamos ventas, cobros, garantías, devoluciones ni soporte post compra de las tiendas enlazadas. Para cualquier operación comercial concreta, la referencia válida siempre es el comercio de destino.
          </p>
          <p className="leading-relaxed normal-case text-[12px] tracking-normal font-mono max-sm:font-sans">
            Si el proyecto suma formularios, newsletters o integraciones comerciales más complejas, esta página se ampliará con canales y tiempos de respuesta más formales para mantener expectativas claras.
          </p>
        </details>
      </div>
    </RetroPageShell>
  );
}
