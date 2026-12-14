'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { isEnebaOfferFresh, readEnebaSnapshot, type EnebaSnapshot } from '@/lib/eneba/pilot';
import { CHIVALRY_COUPON_END, showChivalryCoupon } from '@/lib/eneba/chivalry-coupon';
import { trackEnebaClick, trackEnebaPilotView } from '@/lib/eneba/analytics';
import { ANALYTICS_READY_EVENT } from '@/lib/analytics/consent';
import { OfferReportLink } from '@/components/commercial/OfferReportLink';
import { EnebaBlackFridayBanner } from './EnebaBlackFridayBanner';

const formatDate = (value: string) => new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires',
}).format(new Date(value));
const formatPrice = (price: number) => new Intl.NumberFormat('es-AR', {
  style: 'currency', currency: 'ARS', currencyDisplay: 'code',
}).format(price);
const bar = 'animate-pulse bg-muted';

/** Misma estructura y relleno que la tarjeta de un juego, sin datos (sólo el estado de carga). */
function GameCardSkeleton() {
  return (
    <div className="flex min-w-0 flex-col border-4 border-border bg-card p-4 md:p-5">
      <div className="flex items-start gap-4 md:block">
        <div className={`aspect-[2/3] w-24 shrink-0 border-2 border-border sm:w-32 md:mb-4 md:aspect-video md:w-full ${bar}`} />
        <div className="min-w-0 flex-1 space-y-3 pt-1 md:pt-0">
          <div className={`h-4 w-3/5 ${bar}`} />
          <div className={`h-6 w-4/5 ${bar}`} />
          <div className={`h-4 w-2/5 ${bar}`} />
        </div>
      </div>
      <div className={`mt-2 h-11 w-2/5 ${bar}`} />
      <div className="mt-4 border-t-2 border-border pt-3 md:mt-5 md:pt-4"><div className={`h-7 w-1/2 ${bar}`} /></div>
      <div className={`mt-4 min-h-11 md:mt-5 ${bar}`} />
      <div className={`mx-auto mt-2 h-4 w-2/3 ${bar}`} />
      <div className={`mt-2 h-11 w-1/2 ${bar}`} />
    </div>
  );
}

/** Devuelve la fecha si todas las ofertas la comparten; si no, cada tarjeta muestra la suya. */
const sharedDate = (values: string[]) => values.length > 0 && values.every((value) => value === values[0]) ? values[0] : null;

export function DigitalGames({ testData = false }: { testData?: boolean } = {}) {
  const [snapshot, setSnapshot] = useState<EnebaSnapshot | null>(null);
  const [now, setNow] = useState(0);
  // Filtro por plataforma (canvas del 06/12/2026): todas visibles por defecto.
  const [platform, setPlatform] = useState<string>('all');
  useEffect(() => {
    const controller = new AbortController();
    const updateClock = () => setNow(Date.now());
    updateClock();
    const interval = window.setInterval(updateClock, 30_000);
    // Retirar el cupón al corte incluso entre dos actualizaciones o al volver a una pestaña suspendida.
    const remaining = CHIVALRY_COUPON_END - Date.now();
    const cutoff = remaining > 0 && remaining <= 2_147_483_647 ? window.setTimeout(updateClock, remaining) : undefined;
    window.addEventListener('focus', updateClock);
    window.addEventListener('pageshow', updateClock);
    document.addEventListener('visibilitychange', updateClock);
    void fetch('/api/juegos-digitales', { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('unavailable');
        const data = readEnebaSnapshot(await response.json());
        if (!data || data.status === 'disabled') throw new Error('invalid-response');
        if (!controller.signal.aborted) { setSnapshot(data); updateClock(); }
      })
      .catch(() => {
        if (!controller.signal.aborted) setSnapshot({ status: 'error', offers: [], fetchedAt: null, feedUpdatedAt: null });
      });
    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.clearTimeout(cutoff);
      window.removeEventListener('focus', updateClock);
      window.removeEventListener('pageshow', updateClock);
      document.removeEventListener('visibilitychange', updateClock);
    };
  }, []);

  const offers = snapshot?.offers.filter((offer) => isEnebaOfferFresh(offer, now)) ?? [];
  // El feed es una sola lectura (readEnebaSnapshot exige observedAt === feedUpdatedAt) y hoy todas las
  // fichas comparten la revisión de activación: se dicen una vez arriba de la lista, no en cada tarjeta.
  const sharedObservedAt = sharedDate(offers.map((offer) => offer.observedAt));
  const sharedReviewedAt = sharedDate(offers.map((offer) => offer.reviewedAt));
  const platforms = [...new Set(offers.map((offer) => offer.platform))];
  const visibleOffers = platform === 'all' ? offers : offers.filter((offer) => offer.platform === platform);
  useEffect(() => {
    if (!snapshot || snapshot.status === 'disabled') return;
    const recordView = () => trackEnebaPilotView(snapshot.status as 'ready' | 'empty' | 'error',
      snapshot.offers.filter((offer) => isEnebaOfferFresh(offer)).length);
    recordView();
    window.addEventListener(ANALYTICS_READY_EVENT, recordView);
    return () => window.removeEventListener(ANALYTICS_READY_EVENT, recordView);
  }, [snapshot]);
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 md:px-8 md:py-14">
      <header>
        <h1 className="font-pixel text-xl leading-loose md:text-3xl">Juegos digitales para Argentina</h1>
        {testData && <p className="mt-4 border-2 border-border bg-card p-3 font-body text-sm font-bold">Muestra sintética para pruebas · no son precios reales</p>}
        <p className="mt-4 font-mono text-sm normal-case text-secondary">Juegos para PC · selección revisada</p>
        <p className="mt-4 max-w-3xl font-mono text-sm normal-case leading-7 text-muted-foreground">
          Claves digitales de Eneba con plataforma y región revisadas. Esta selección tiene sus propias condiciones de activación.
        </p>
        <Link href="/search" className="mt-4 inline-flex min-h-11 items-center font-mono text-sm text-secondary underline underline-offset-4">Buscar componentes de hardware</Link>
      </header>

      <div className="mt-8"><EnebaBlackFridayBanner surface="digital_games" /></div>

      <aside aria-label="Aviso de afiliación" className="mt-2 border-2 border-secondary bg-card p-5 font-mono text-sm normal-case leading-7">
        <p className="font-bold text-secondary">ENLACES AFILIADOS</p>
        <p>Si comprás desde estos enlaces, Comparador Hardware Argentina puede recibir una comisión de Eneba. El precio final puede incluir cargos según el medio de pago: confirmalo en la tienda.</p>
      </aside>

      <section aria-label="Selección de juegos" aria-live="polite" className="mt-8">
        {!snapshot ? (
          // Mientras llega la muestra, tarjetas vacías con la forma y el alto de las reales: antes había una
          // sola línea y al llegar los juegos empujaban la nota final y el pie (CLS de 0,20 a 1024 px).
          <>
            <p role="status" className="sr-only">Consultando la muestra de precios…</p>
            <div aria-hidden="true" className="grid gap-6 md:grid-cols-2 lg:grid-cols-3" data-testid="juegos-esqueleto">
              {Array.from({ length: 6 }, (_, index) => <GameCardSkeleton key={index} />)}
            </div>
          </>
        ) : offers.length === 0 ? (
          <div role="status" className="border-4 border-border bg-card p-6 font-mono text-sm normal-case leading-7">
            <p className="font-bold">Precios sin verificar</p>
            <p>La muestra no tiene precios recientes con todas las condiciones verificadas. Esto no significa que los juegos estén agotados. Volvé más tarde.</p>
          </div>
        ) : (
          <>
            <p className="mb-4 font-mono text-xs normal-case leading-6 text-muted-foreground">
              Precios «desde» según el feed de Eneba{sharedObservedAt
                ? <>, actualizado el <time dateTime={sharedObservedAt}>{formatDate(sharedObservedAt)} (hora argentina)</time>.</> : '.'}
              {sharedReviewedAt && <> Activación en Argentina revisada el <time dateTime={sharedReviewedAt}>{formatDate(sharedReviewedAt)} (hora argentina)</time> en todas las fichas.</>}
            </p>
            {platforms.length > 1 && (
              <div role="group" aria-label="Plataforma" className="mb-4 flex flex-wrap gap-2">
                {[{ id: 'all', label: `Todos (${offers.length})` }, ...platforms.map((name) => ({ id: name, label: `${name} (${offers.filter((offer) => offer.platform === name).length})` }))].map((option) => (
                  <button key={option.id} type="button" aria-pressed={platform === option.id} onClick={() => setPlatform(option.id)}
                    className={`min-h-11 border-2 border-border px-4 font-mono text-sm font-bold ${platform === option.id ? 'bg-foreground text-background' : 'bg-card text-foreground hover:border-primary'}`}>
                    {option.label}
                  </button>
                ))}
              </div>
            )}
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {visibleOffers.map((offer) => { const index = offers.indexOf(offer); return (
                <article key={offer.id} className="flex min-w-0 flex-col border-4 border-border bg-card p-4 font-mono text-sm normal-case leading-7 md:p-5">
                  {/* En celular la portada va al costado del título, con su proporción de carátula:
                      cuadrada y a todo el ancho sumaba unos 330 px por juego. */}
                  <div className="flex items-start gap-4 md:block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={offer.coverUrl} alt={`Portada de ${offer.name}`} width={300} height={300} loading="lazy" decoding="async"
                      referrerPolicy="no-referrer" className="aspect-[2/3] w-24 shrink-0 border-2 border-border object-cover sm:w-32 md:mb-4 md:aspect-video md:w-full" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold uppercase text-secondary">{offer.platform} · Argentina</p>
                      <h2 className="mt-2 font-pixel text-sm leading-7 md:mt-3">{offer.name}</h2>
                      <p className="mt-2 md:mt-3">{offer.edition}</p>
                    </div>
                  </div>
                  {/* Condiciones de activación en un desplegable: el texto sigue en el HTML (cada juego medía ~460 px). */}
                  <details className="mt-2">
                    <summary className="min-h-11 cursor-pointer py-2 text-xs font-bold text-muted-foreground marker:text-secondary">Antes de comprar</summary>
                    <p className="text-muted-foreground">{offer.restrictions}</p>
                    {!sharedReviewedAt && <p className="mt-2 text-xs text-muted-foreground">Activación en Argentina revisada el <time dateTime={offer.reviewedAt}>{formatDate(offer.reviewedAt)} (hora argentina)</time>.</p>}
                  </details>
                  <div className="mt-2 border-t-2 border-border pt-3 md:mt-3">
                    <p><span className="text-xs text-muted-foreground">Desde </span><span className="text-xl font-bold text-primary">{formatPrice(offer.price)}</span></p>
                    {!sharedObservedAt && <p className="mt-2 text-xs text-muted-foreground">Feed actualizado: <time dateTime={offer.observedAt}>{formatDate(offer.observedAt)} (hora argentina)</time>.</p>}
                  </div>
                  {showChivalryCoupon(offer, now) && (
                    <p className="mt-3 border-l-4 border-secondary bg-muted px-3 py-2 text-xs leading-5">
                      <strong>12% de descuento con <code>HOHOHO12</code></strong> en Eneba.
                      {' '}Probalo en el carrito y revisá el total con cargos antes de pagar.
                    </p>
                  )}
                  {/* Evento propio del piloto; los clics genéricos de GA4 no se suman a éste. */}
                  <a id={`eneba-game-${offer.id}`} href={offer.url} target="_blank" rel="sponsored nofollow noopener noreferrer"
                    onClick={(event) => {
                      if (!isEnebaOfferFresh(offer)) { event.preventDefault(); event.stopPropagation(); setNow(Date.now()); return; }
                      trackEnebaClick(offer, index + 1);
                    }}
                    className="mt-4 flex min-h-11 items-center justify-center border-2 border-border bg-primary px-3 py-3 text-center font-bold text-primary-foreground hover:bg-primary/90 focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-ring md:mt-4">
                    Ver {offer.name} en Eneba ↗
                  </a>
                  <p className="mt-2 text-center text-xs font-bold text-secondary">ENLACE AFILIADO · abre otra pestaña</p>
                  <OfferReportLink className="mt-1 self-start" context={{ productName: `${offer.name} · ${offer.edition}`,
                    storeName: 'Eneba', offerUrl: offer.url }} />
                </article>
              ); })}
            </div>
          </>
        )}
      </section>
      <p className="mt-8 font-mono text-xs normal-case leading-6 text-muted-foreground">
        Los precios son una observación del feed, pueden cambiar y se ocultan después de seis horas. Confirmá vendedor, precio final, plataforma, edición y región en Eneba antes de comprar. Mostramos únicamente fichas con una revisión de activación de hasta siete días.
      </p>
    </main>
  );
}
