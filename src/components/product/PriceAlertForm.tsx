'use client';

import { useEffect, useState } from 'react';
import { formatPriceARS } from '@/lib/price-utils';
import { SectionTitle } from '@/components/ui/SectionTitle';

type Channels = { email: boolean; telegram: boolean };

/** "Avisame cuando baje": email (con confirmación) o Telegram. No aparece si no hay canales activos. */
export function PriceAlertForm({ productId, currentPrice }: { productId: string; currentPrice: number | null }) {
  const [channels, setChannels] = useState<Channels | null>(null);
  const [target, setTarget] = useState(currentPrice ? String(Math.floor((currentPrice * 0.95) / 1000) * 1000) : '');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [telegramUrl, setTelegramUrl] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/alerts/config', { signal: controller.signal, cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => { if (data && typeof data.email === 'boolean') setChannels({ email: data.email, telegram: data.telegram === true }); })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  if (!channels || (!channels.email && !channels.telegram)) return null;

  const submit = async (channel: 'email' | 'telegram') => {
    setBusy(true); setMessage(null); setTelegramUrl(null);
    try {
      const response = await fetch('/api/alerts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId, channel, email: channel === 'email' ? email : undefined, targetPrice: target ? Number(target) : null }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(typeof data.error === 'string' ? data.error : 'No pudimos crear la alerta.'); return; }
      if (channel === 'email') setMessage('Te mandamos un email: confirmá la alerta desde el enlace.');
      else { setTelegramUrl(data.telegramUrl); setMessage('Abrí el bot y tocá "Iniciar" para activar la alerta.'); }
    } catch {
      setMessage('No pudimos crear la alerta. Probá de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="container mx-auto px-4 pb-6" aria-labelledby="alerta-precio">
      <div className="bg-card border-[3px] border-border p-4 md:p-6 pixel-shadow">
        <SectionTitle id="alerta-precio">Avisame cuando baje</SectionTitle>
        <p className="font-body text-sm mt-2 text-muted-foreground">
          {currentPrice ? <>Hoy el mejor precio es {formatPriceARS(currentPrice)}. </> : null}
          Te avisamos cuando el mejor precio entre las tiendas llegue a tu objetivo. Sin cuenta y te das de baja cuando quieras.
        </p>
        <label className="mt-4 block font-mono text-xs" htmlFor="alerta-objetivo">Precio objetivo (ARS)</label>
        <input id="alerta-objetivo" inputMode="numeric" value={target} onChange={(event) => setTarget(event.target.value.replace(/[^\d]/g, ''))}
          className="mt-1 w-full max-w-xs border-2 border-border bg-background px-3 py-2 font-mono text-base" placeholder="Opcional" />
        <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-end">
          {channels.email && (
            <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(event) => { event.preventDefault(); void submit('email'); }}>
              <label className="sr-only" htmlFor="alerta-email">Email</label>
              <input id="alerta-email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email"
                className="border-2 border-border bg-background px-3 py-2 font-mono text-base" placeholder="tu@email.com" />
              <button type="submit" disabled={busy} className="pixel-button min-h-11 px-4 font-mono text-sm font-bold disabled:opacity-60">Avisarme por email</button>
            </form>
          )}
          {channels.telegram && (
            <button type="button" disabled={busy} onClick={() => void submit('telegram')} className="pixel-button min-h-11 px-4 font-mono text-sm font-bold disabled:opacity-60">
              Avisarme por Telegram
            </button>
          )}
        </div>
        {message && <p role="status" className="mt-3 font-mono text-sm">{message}</p>}
        {telegramUrl && (
          <a href={telegramUrl} target="_blank" rel="noopener" className="mt-2 inline-flex min-h-11 items-center font-mono text-sm font-bold text-secondary underline underline-offset-4">
            Abrir el bot en Telegram →
          </a>
        )}
      </div>
    </section>
  );
}
