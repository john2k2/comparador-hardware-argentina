import type { Metadata } from 'next';
import Link from 'next/link';
import { alertEnvFromProcess, enabledChannels } from '@/lib/alerts/channels';

export const metadata: Metadata = {
  title: 'Alertas de precio',
  robots: { index: false, follow: false },
};

const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Textos de Crecimiento (04/12/2026). Se llega desde los enlaces del email: cada estado dice qué pasó y qué
// se puede hacer después. No prometer frecuencia de aviso.
const STATES: Record<string, { title: string; text: string; action?: { label: string; href: string } }> = {
  confirmada: { title: 'Alerta confirmada', text: 'Te escribimos cuando el precio baje a lo que pediste. Cada aviso trae el enlace para darte de baja.',
    action: { label: 'Buscar otro producto', href: '/search' } },
  baja: { title: 'Listo, te diste de baja', text: 'No te vamos a escribir más por ese producto. Si cambiás de idea, pedí la alerta de nuevo desde su ficha.' },
  invalida: { title: 'Este enlace ya no sirve', text: 'Puede que la alerta ya esté confirmada o dada de baja. Si querés recibir avisos, pedila de nuevo desde la ficha del producto.',
    action: { label: 'Buscar el producto', href: '/search' } },
};

const card = 'border-2 border-border bg-card p-5';
const button = 'pixel-button min-h-11 px-4 font-body text-sm font-bold';
const secondaryLink = 'inline-flex min-h-11 items-center font-body text-sm text-secondary underline underline-offset-4 hover:text-primary';

export default async function AlertsPage({ searchParams }: { searchParams: Promise<{ estado?: string; baja?: string }> }) {
  const { estado, baja } = await searchParams;
  const unsubscribe = typeof baja === 'string' && TOKEN.test(baja) ? baja : null;
  const state = STATES[estado ?? ''];
  // Sólo los canales activos, como en la ficha (/api/alerts/config): dos booleanos, sin datos privados.
  const channels = enabledChannels(alertEnvFromProcess());
  const howTo = channels.email && channels.telegram
    ? 'Elegí por dónde: por email (lo confirmás con un enlace) o por Telegram (abrís el bot y tocás «Iniciar»).'
    : channels.email ? 'Recibilo por email: lo confirmás con un enlace.'
      : channels.telegram ? 'Recibilo por Telegram: abrís el bot y tocás «Iniciar».'
        : 'Elegí cómo querés recibir el aviso y confirmalo.';

  return (
    <div className="container mx-auto max-w-2xl px-4 py-10">
      <h1 className="font-pixel text-[16px] md:text-[20px] leading-tight text-primary mb-6">Alertas de precio</h1>

      {unsubscribe ? (
        <form method="post" action="/api/alerts/unsubscribe" className={`${card} space-y-4`}>
          <p className="font-body text-base">¿Querés dejar de recibir avisos de este producto? Las demás alertas siguen activas.</p>
          <input type="hidden" name="token" value={unsubscribe} />
          <button type="submit" className={button}>Darme de baja</button>
        </form>
      ) : state ? (
        <section role="status" className={`${card} space-y-3`}>
          <h2 className="text-base normal-case tracking-normal text-foreground">{state.title}</h2>
          <p className="font-body text-base">{state.text}</p>
          {state.action ? <Link href={state.action.href} className={button}>{state.action.label}</Link> : null}
        </section>
      ) : (
        <div className="space-y-6">
          <p className="font-body text-base">Elegí un producto y te avisamos cuando baje. Es gratis y no necesitás cuenta.</p>
          <section aria-labelledby="alertas-como" className={card}>
            <h2 id="alertas-como" className="text-sm normal-case tracking-normal text-secondary mb-4">Cómo funciona</h2>
            <ol className="space-y-3 font-body text-base">
              {[
                'Entrá a la ficha del producto que querés y buscá «Avisame cuando baje».',
                'Si querés, poné un precio objetivo. Si lo dejás vacío, te avisamos cuando baje al menos un 5 % del precio de hoy.',
                howTo,
              ].map((step, index) => (
                <li key={step} className="flex gap-3">
                  <span aria-hidden="true" className="font-mono font-bold text-primary">{index + 1}.</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </section>
          <section aria-labelledby="alertas-llega" className={`${card} space-y-3`}>
            <h2 id="alertas-llega" className="text-sm normal-case tracking-normal text-secondary">Qué te llega</h2>
            <p className="font-body text-base">El mejor precio entre las tiendas que comparamos y el enlace para comparar. Antes de comprar, confirmá precio y stock en la tienda.</p>
            <h2 className="text-sm normal-case tracking-normal text-secondary pt-2">Cómo darte de baja</h2>
            <p className="font-body text-base">
              Cada email de aviso trae el enlace «Darme de baja de esta alerta».
              {channels.telegram ? ' En Telegram, escribí /alertas para ver tus alertas o /baja para borrarlas todas.' : ''}
            </p>
          </section>
          <Link href="/search" className={button}>Buscar un producto</Link>
        </div>
      )}

      <p className="mt-6"><Link href="/ofertas" className={secondaryLink}>Ver las bajas de precio de hoy</Link></p>
    </div>
  );
}
