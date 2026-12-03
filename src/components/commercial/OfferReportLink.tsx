import Link from 'next/link';
import { buildOfferReportHref, type OfferReportContext } from '@/lib/contact/offer-report';
import { cn } from '@/lib/utils';

/**
 * Acción independiente: no envía mensajes ni registra un clic de compra.
 * nofollow: cada oferta genera una URL única de /contacto (unas 25–33 por ficha) que no aporta nada
 * al índice y gasta el rastreo de Google; robots.ts además bloquea /contacto?.
 */
export function OfferReportLink({ context, className, compactLabel = false }: {
  context: OfferReportContext;
  className?: string;
  /** En celular muestra sólo «Reportar»; el nombre accesible empieza con ese texto (WCAG 2.5.3). */
  compactLabel?: boolean;
}) {
  return <Link href={buildOfferReportHref(context)} prefetch={false} rel="nofollow"
    aria-label={`Reportar precio o enlace de ${context.productName}${context.storeName ? ` en ${context.storeName}` : ''}`}
    className={cn('inline-flex min-h-11 items-center font-mono text-xs normal-case leading-5 text-muted-foreground underline underline-offset-4 hover:text-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary', className)}>
    {compactLabel
      ? <><span className="sm:hidden">Reportar</span><span className="max-sm:hidden">Reportar precio o enlace</span></>
      : 'Reportar precio o enlace'}
  </Link>;
}
