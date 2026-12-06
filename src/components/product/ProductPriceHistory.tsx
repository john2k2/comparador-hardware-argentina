import { formatPriceARS } from '@/lib/price-utils';
import { percentAboveLow, type PriceHistoryLow, type PriceHistorySummary } from '@/lib/product/price-history-summary';
import { SectionTitle } from '@/components/ui/SectionTitle';

const DATE = new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit', timeZone: 'America/Argentina/Buenos_Aires' });

type Props = {
  summary: PriceHistorySummary;
  /** Mejor precio con stock observado en 24 h; null si hoy no hay oferta vigente. */
  currentLow: number | null;
  storeNames: Record<string, string>;
  nowMs: number;
};

function LowLine({ label, low, storeNames }: { label: string; low: PriceHistoryLow; storeNames: Record<string, string> }) {
  return (
    <li>
      <span className="text-muted-foreground">{label}: </span>
      <strong className="text-primary">{formatPriceARS(low.price)}</strong>
      <span className="text-muted-foreground"> en {storeNames[low.storeId] ?? low.storeId} ({DATE.format(new Date(low.recordedAt))})</span>
    </li>
  );
}

/** Mínimos con stock de 30 y 90 días. Se renderiza en el servidor: el texto queda indexable. */
export function ProductPriceHistory({ summary, currentLow, storeNames, nowMs }: Props) {
  const low90 = summary.low90!;
  const above = currentLow ? percentAboveLow(currentLow, low90.price) : null;
  const shortWindow = nowMs - Date.parse(summary.oldest) < 85 * 24 * 60 * 60 * 1000;
  return (
    <section className="container mx-auto px-4 pb-6" aria-labelledby="historial-precio">
      <div className="bg-card border-[3px] border-border p-4 md:p-6 pixel-shadow">
        <SectionTitle id="historial-precio">Historial de precio</SectionTitle>
        <ul className="font-body text-base leading-relaxed mt-3 space-y-1">
          {summary.low30 && <LowLine label="Más bajo en 30 días" low={summary.low30} storeNames={storeNames} />}
          <LowLine label={shortWindow ? `Más bajo desde el ${DATE.format(new Date(summary.oldest))}` : 'Más bajo en 90 días'} low={low90} storeNames={storeNames} />
        </ul>
        {above !== null && (
          <p className="font-body text-base mt-3">
            {above === 0
              ? <>El mejor precio de hoy ({formatPriceARS(currentLow!)}) es el más bajo de este período.</>
              : <>El mejor precio de hoy ({formatPriceARS(currentLow!)}) está {above} % arriba de ese mínimo.</>}
          </p>
        )}
        <p className="font-body text-sm text-muted-foreground mt-3">
          Sólo precios con stock de publicaciones de esta misma pieza: {summary.observations} observaciones en {summary.stores} {summary.stores === 1 ? 'tienda' : 'tiendas'}. Un mínimo cuenta si la tienda lo mostró al menos dos veces.
        </p>
      </div>
    </section>
  );
}
