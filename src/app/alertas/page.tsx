import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Alertas de precio',
  robots: { index: false, follow: false },
};

const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MESSAGES: Record<string, string> = {
  confirmada: 'Listo: tu alerta quedó confirmada. Te escribimos cuando el precio llegue a tu objetivo.',
  baja: 'Te diste de baja de esa alerta. No te vamos a escribir más por ese producto.',
  invalida: 'Ese enlace ya no es válido. Podés pedir la alerta de nuevo desde la ficha del producto.',
};

export default async function AlertsPage({ searchParams }: { searchParams: Promise<{ estado?: string; baja?: string }> }) {
  const { estado, baja } = await searchParams;
  const unsubscribe = typeof baja === 'string' && TOKEN.test(baja) ? baja : null;
  return (
    <div className="container mx-auto max-w-2xl px-4 py-10">
      <h1 className="font-pixel text-[16px] md:text-[20px] leading-tight text-primary mb-6">Alertas de precio</h1>
      {unsubscribe ? (
        <form method="post" action="/api/alerts/unsubscribe" className="border-2 border-border bg-card p-5 font-mono text-sm space-y-4">
          <p>¿Querés darte de baja de esta alerta de precio?</p>
          <input type="hidden" name="token" value={unsubscribe} />
          <button type="submit" className="pixel-button min-h-11 px-4 font-bold">Darme de baja</button>
        </form>
      ) : (
        <p role="status" className="border-2 border-border bg-card p-5 font-mono text-sm">
          {MESSAGES[estado ?? ''] ?? 'Pedí una alerta desde la ficha de cualquier producto: te avisamos por email o Telegram cuando baje.'}
        </p>
      )}
      <p className="mt-6 font-mono text-sm"><Link href="/ofertas" className="text-secondary underline underline-offset-4">Ver las bajas de precio de hoy</Link></p>
    </div>
  );
}
