// ============================================
// ProductCard - Version Pixel Art Retro
// ============================================

'use client';

import Link from 'next/link';
import React, { useMemo, useSyncExternalStore } from 'react';
import { trackProductSelection } from '@/lib/analytics';
import { computeComparableStorePriceStats, formatPriceARS, isComparableStoreOffer } from '@/lib/price-utils';
import { normalizeDisplayText } from '@/lib/text-utils';
import { freshnessLabel } from '@/lib/ui/freshness-label';
import { isCatalogOfferFresh } from '@/lib/price-freshness';
import type { Product } from '@/lib/types';
import { cn } from '@/lib/utils';
import { PriceDisplay } from './PriceDisplay';
import { ProductImageWithFallback } from './ProductImageWithFallback';
import { OfferReportLink } from '@/components/commercial/OfferReportLink';
import { getProductImageSource } from '@/lib/product-images';

const PRICE_DROP_MIN_PERCENT = 5;
const PRICE_DROP_MIN_AMOUNT_ARS = 10_000;

export interface ProductCardProps {
  product: Product;
  showStore?: boolean;
  className?: string;
  compact?: boolean;
  returnTo?: string | null;
  surface?: 'search_results' | 'home_featured' | 'home_latest_offers' | 'home_recent' | 'home_price_drop' | 'home_popular' | 'related_products' | 'store_landing';
  position?: number;
  /** high: candidata a LCP; eager: visible al cargar; lazy: debajo del pliegue. */
  imageLoading?: 'high' | 'eager' | 'lazy';
  /**
   * row: en celular (< 640 px) la tarjeta es una fila de una lista continua, sin borde ni sombra
   * propios, y «Reportar precio o enlace» queda en la ficha. Desde 640 px es la tarjeta de siempre.
   */
  /** table: como row en celular y desde 1024 px una fila de tabla (búsqueda y categorías, 06/12/2026). */
  layout?: 'card' | 'row' | 'table';
}

const subscribeNever = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

function compactAge(timestamp: number, nowMs = Date.now()): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return 'SIN FECHA';
  const ageHours = Math.max(0, Math.floor((nowMs - timestamp) / 3_600_000));
  if (ageHours < 1) return 'HACE < 1 H';
  if (ageHours < 24) return `HACE ${ageHours} H`;
  return `HACE ${Math.floor(ageHours / 24)} D`;
}

function getPriceDropBaseline(bestPrice: Product['prices'][number] | undefined): number | null {
  const baseline = bestPrice?.originalPrice;
  if (!bestPrice || typeof baseline !== 'number' || !Number.isFinite(baseline) || baseline <= bestPrice.price) return null;
  return baseline;
}

export const ProductCard = React.memo(function ProductCard({
  product,
  showStore = true,
  className,
  compact = false,
  returnTo = null,
  surface,
  position,
  imageLoading = 'lazy',
  layout = 'card',
}: ProductCardProps) {
  // La fila también sirve para la tarjeta compacta (portada): desde 640 px sigue siendo compacta.
  const row = layout !== 'card';
  // Tabla desde 1024 px: foto de 56 px, nombre en una línea y precio a la derecha (canvas del 06/12/2026).
  const table = layout === 'table';
  const {
    bestPrice,
    comparableStoreCount,
    displayBrand,
    displayName,
    discountPercent,
    freshStoreCount,
    hasDiscount,
    hasPriceDrop,
    hasFreshPrice,
    lowestComparablePrice,
    priceDropAmount,
    priceDropPercent,
  } = useMemo(() => {
    const eligible = product.prices.filter((price) => isComparableStoreOffer(price, product));
    const comparableStats = computeComparableStorePriceStats(eligible.filter((price) => !isCatalogOfferFresh(price.lastUpdated)), product);
    const freshStats = computeComparableStorePriceStats(eligible.filter((price) => isCatalogOfferFresh(price.lastUpdated)), product);
    const freshStoreCount = freshStats.comparablePrices.length;
    const hasFreshPrice = freshStoreCount > 0;
    const comparableStoreCount = new Set((hasFreshPrice ? freshStats : comparableStats).comparablePrices.map((price) => price.storeId)).size;
    const lowestComparablePrice = hasFreshPrice ? freshStats.lowest : comparableStats.lowest;
    const bestPrice = (hasFreshPrice ? freshStats : comparableStats).comparablePrices[0];
    const hasDiscount = Boolean(hasFreshPrice && bestPrice?.originalPrice && bestPrice.originalPrice > bestPrice.price);
    const discountPercent = hasDiscount
      ? Math.round((((bestPrice?.originalPrice ?? 0) - (bestPrice?.price ?? 0)) / (bestPrice?.originalPrice ?? 1)) * 100)
      : 0;
    // Solo se compara contra el precio anterior informado por la misma oferta.
    // Comparar tiendas distintas produciria una supuesta baja inexistente.
    const priceDropBaseline = getPriceDropBaseline(bestPrice);
    const priceDropAmount = priceDropBaseline ? Math.max(0, priceDropBaseline - lowestComparablePrice) : 0;
    const priceDropPercent = priceDropBaseline ? Math.round((priceDropAmount / priceDropBaseline) * 100) : 0;
    const hasPriceDrop = Boolean(
      hasFreshPrice && priceDropBaseline &&
      priceDropAmount > 0 &&
      (priceDropAmount >= PRICE_DROP_MIN_AMOUNT_ARS || priceDropPercent >= PRICE_DROP_MIN_PERCENT),
    );

    return {
      bestPrice,
      comparableStoreCount,
      displayBrand: normalizeDisplayText(product.brand),
      displayName: normalizeDisplayText(product.name),
      discountPercent,
      freshStoreCount,
      hasDiscount,
      hasPriceDrop,
      hasFreshPrice,
      lowestComparablePrice,
      priceDropAmount,
      priceDropPercent,
    };
  }, [product]);

  const productHref = returnTo
    ? `/product/${encodeURIComponent(product.id)}?from=${encodeURIComponent(returnTo)}`
    : `/product/${encodeURIComponent(product.id)}`;
  const hydrated = useSyncExternalStore(subscribeNever, getClientSnapshot, getServerSnapshot);
  const observedMs = bestPrice ? new Date(bestPrice.lastUpdated).getTime() : 0;
  const hasObservedDate = Number.isFinite(observedMs) && observedMs > 0;
  // La antigüedad relativa depende del reloj: se calcula después de hidratar para que servidor y cliente coincidan.
  const freshness = hydrated
    ? freshnessLabel(observedMs)
    : !hasObservedDate ? 'ACTUALIZACIÓN NO DISPONIBLE' : hasFreshPrice ? 'RELEVADO EN LAS ÚLTIMAS 24 H' : 'RELEVADO HACE MÁS DE 24 H';
  const shortFreshness = hydrated ? compactAge(observedMs) : !hasObservedDate ? 'SIN FECHA' : hasFreshPrice ? '< 24 H' : '> 24 H';

  return (
    <div className={cn('flex h-full min-w-0 flex-col', className)}>
    <Link
      href={productHref}
      prefetch={false}
      // En la fila hay 3 px entre resultados: el contorno de foco va hacia adentro para que la
      // fila vecina no lo tape.
      className={cn('block group flex-1 min-w-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-secondary',
        row && 'max-sm:focus-visible:outline-offset-[-4px]', table && 'lg:focus-visible:outline-offset-[-4px]')}
      onClick={() => {
        if (!surface || !position) return;
        trackProductSelection({
          productId: product.id,
          productName: product.name,
          category: product.category,
          brand: product.brand,
          price: lowestComparablePrice,
          position,
          surface,
        });
      }}
    >
      {/* La tarjeta normal es horizontal en celular (< 640 px): vertical medía 560 px y en
          la búsqueda no entraba ni un resultado completo en la primera pantalla (01/12/2026).
          Desde 640 px vuelve a la grilla vertical. Las alturas fijas del título y la etiqueta
          sólo alinean tarjetas vecinas, así que rigen cuando hay más de una columna.
          En la fila (layout «row», 03/12/2026) la lista pone los bordes: cada resultado medía
          273-315 px a 390 de ancho y la búsqueda mostraba uno entero en la primera pantalla.
          Desde 640 px las clases sm: repiten las de la tarjeta normal. */}
      <article className={cn('h-full bg-card p-3 sm:p-3.5 transition-transform',
        row
          // 88 px: el rótulo «COMPARADO» debajo de la foto no entra en menos con el piso de 14 px.
          // La flecha es la tercera columna: nada posicionado tapa el contorno de foco.
          ? cn('grid grid-cols-[88px_minmax(0,1fr)_20px] gap-3 sm:border-[3px] sm:border-border sm:shadow-[6px_6px_0px_0px_var(--color-primary)] sm:motion-safe:group-hover:-translate-y-1 sm:motion-safe:group-hover:translate-x-1',
            compact ? 'sm:grid-cols-[120px_minmax(0,1fr)]' : 'sm:flex sm:flex-col sm:gap-0',
            table && 'lg:grid lg:grid-cols-[56px_minmax(0,1fr)_20px] lg:items-center lg:gap-5 lg:border-0 lg:shadow-none lg:p-3 lg:motion-safe:group-hover:translate-x-0 lg:motion-safe:group-hover:translate-y-0')
          : cn('border-[3px] border-border pixel-shadow-primary motion-safe:group-hover:-translate-y-1 motion-safe:group-hover:translate-x-1',
            compact
              ? 'grid grid-cols-[80px_minmax(0,1fr)] sm:grid-cols-[120px_minmax(0,1fr)] gap-3'
              : 'grid grid-cols-[80px_minmax(0,1fr)] min-[380px]:grid-cols-[96px_minmax(0,1fr)] gap-3 sm:flex sm:flex-col sm:gap-0'))}>
        <div className={cn('relative min-w-0 self-start overflow-hidden', !compact && 'sm:self-stretch sm:mb-3', table && 'lg:self-center lg:mb-0')}>
          {/* w-full: sin ancho explícito, max-h-56 se trasladaba al ancho por la proporción cuadrada. */}
          <div className={cn('relative w-full border-2 border-border bg-background overflow-hidden aspect-square', !compact && 'sm:max-h-56')}>
            <ProductImageWithFallback
              src={getProductImageSource(product)}
              alt={displayName}
              eager={imageLoading !== 'lazy'}
              highPriority={imageLoading === 'high'}
              className="object-contain p-1.5 sm:p-2 w-full h-full transition-transform duration-200 motion-safe:group-hover:scale-[1.03]"
              fallbackClassName="p-4 opacity-50 image-pixelated"
            />
            {/* En la tarjeta horizontal la foto mide 80-96 px: el descuento queda en el
                precio tachado con su porcentaje, sin tapar la foto. */}
            {/* La fila (compacta o no) sigue la regla de la tarjeta horizontal en celular. */}
            {hasPriceDrop && <p className={cn('absolute bottom-0 inset-x-0 bg-primary text-primary-foreground px-2 py-1 text-sm font-bold line-clamp-2', (!compact || row) && 'hidden sm:block')}
              title={`Descuento informado: ${formatPriceARS(priceDropAmount)} (${priceDropPercent}%)`}>
              {`Descuento informado: ${formatPriceARS(priceDropAmount)} (${priceDropPercent}%)`}
            </p>}
          </div>

          {/* Sobre la foto en la grilla; debajo de la foto en la tarjeta horizontal. */}
          {freshStoreCount > 1 && (
            <div className={cn('bg-secondary text-secondary-foreground px-2 py-1 text-[12px] uppercase font-bold border-border left-[2px] border-r-2',
              compact && !row ? 'absolute top-[2px] border-b-2 max-sm:px-1 max-sm:font-mono' : 'max-sm:mt-1.5 max-sm:border-2 max-sm:px-1 max-sm:text-center max-sm:font-mono sm:absolute sm:top-[2px] sm:border-b-2', table && 'lg:hidden')}>
              COMPARADO
            </div>
          )}

          {/* En la tarjeta horizontal el porcentaje ya aparece junto al precio tachado. */}
          {hasDiscount && (
            <div className={cn('bg-primary text-primary-foreground px-2 py-1 text-[12px] uppercase font-bold border-border right-[2px] border-l-2',
              compact && !row ? 'absolute top-[2px] border-b-2' : 'max-sm:hidden sm:absolute sm:top-[2px] sm:border-b-2', table && 'lg:hidden')}>
              -{discountPercent}%
            </div>
          )}
        </div>

        <div className={cn('min-w-0 flex-1 flex flex-col font-mono', table && 'lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-x-8')}>
          <div className={cn('flex items-center justify-between gap-2 mb-1', table && 'lg:col-start-1 lg:row-start-1 lg:justify-start lg:gap-4')}>
            <p className="text-[12px] text-secondary uppercase tracking-normal font-bold truncate">
              {`// ${displayBrand}`}
            </p>
            <span className="text-[12px] uppercase text-foreground/75 tracking-normal sm:tracking-wide shrink-0">
              {comparableStoreCount} {comparableStoreCount === 1 ? 'TIENDA' : 'TIENDAS'}
            </span>
          </div>

          {/* El título identifica la variante (Ti, GB, OC): en la columna angosta del celular
              entra en cuatro líneas en lugar de cortarse en tres. */}
          <h3 className={cn('font-body text-[15px] normal-case tracking-normal leading-snug mb-2 text-foreground font-bold',
            compact ? cn('line-clamp-3 md:h-[4.25rem]', row && 'max-sm:mb-1 max-sm:text-sm max-sm:line-clamp-4')
              : row ? 'max-sm:mb-1 max-sm:text-sm line-clamp-4 sm:line-clamp-3 sm:h-[4.25rem]'
                : 'line-clamp-4 sm:line-clamp-3 sm:h-[4.25rem]',
            table && 'lg:col-start-1 lg:row-start-2 lg:mb-0 lg:h-auto lg:line-clamp-1 lg:text-base')}>
            {displayName}
          </h3>

          <div className={cn('mt-auto sm:pt-3', row ? 'pt-1 sm:border-t-2 sm:border-muted' : 'pt-2 border-t-2 border-muted',
            table && 'lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:mt-0 lg:pt-0 lg:border-t-0 lg:min-w-[220px] lg:text-right lg:[&>div]:items-end')}>
            {bestPrice ? (
              <>
                {/* En la fila el rótulo del precio vigente queda para lectores de pantalla; el de
                    una referencia vieja se sigue viendo porque cambia lo que significa el número. */}
                <p className={cn('text-[12px] uppercase leading-snug text-foreground/80 mb-1', compact ? 'md:min-h-[2lh]' : 'sm:min-h-[2lh]',
                  row && hasFreshPrice && 'max-sm:sr-only', table && 'lg:min-h-0', table && hasFreshPrice && 'lg:sr-only')}>{hasFreshPrice ? 'MEJOR PRECIO REGISTRADO' : 'ÚLTIMO PRECIO RELEVADO · PENDIENTE DE ACTUALIZAR'}</p>
                <PriceDisplay
                  price={lowestComparablePrice}
                  originalPrice={hasDiscount ? bestPrice.originalPrice : undefined}
                  size="md"
                  isReference={!hasFreshPrice}
                  // Desde 640 px, las mismas clases que la tarjeta normal; la fila sólo achica el
                  // precio en celular (con text-xl de base y sm:text-2xl la tarjeta medía 2 px más).
                  className={cn('tabular-nums [&>div:last-child_span]:text-2xl [&>div:last-child_span]:leading-tight',
                    row && 'max-sm:[&>div:last-child_span]:text-xl')}
                />
                <p className={cn('mt-1 flex min-w-0 items-baseline gap-1 text-[12px] uppercase text-foreground/75', table && 'lg:justify-end')} title={freshness}>
                  {showStore && <>
                    <span className="min-w-0 truncate text-accent font-bold">{`@${normalizeDisplayText(bestPrice.storeName)}`}</span>
                    <span aria-hidden="true">·</span>
                  </>}
                  <time className="shrink-0" dateTime={hasObservedDate ? new Date(observedMs).toISOString() : undefined}>
                    <span className="sr-only">{freshness}</span>
                    <span aria-hidden="true">{shortFreshness}</span>
                  </time>
                </p>
              </>
            ) : (
              <p className={cn('text-[12px] uppercase text-accent', compact ? 'md:min-h-[2lh]' : 'sm:min-h-[2lh]')}>Sin oferta disponible para comparar</p>
            )}
          </div>

          {/* En la fila toda la tarjeta es el enlace y la flecha de la derecha lo indica. */}
          <span className={cn('mt-2 self-start max-w-full font-mono text-[12px] uppercase text-secondary font-bold tracking-normal border border-transparent px-1 py-0.5 transition-colors group-hover:border-secondary',
            row && 'max-sm:hidden', table && 'lg:hidden')}>
            {hasFreshPrice ? 'COMPARAR TIENDAS >' : 'VER FICHA Y REFERENCIAS >'}
          </span>
        </div>
        {row && <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}
          className={cn('size-5 self-center text-foreground sm:hidden', table && 'lg:block')}><path d="m9 6 6 6-6 6" /></svg>}
      </article>
    </Link>
    <OfferReportLink className={cn('self-end text-[11px] text-foreground/75 decoration-dotted', row && 'max-sm:hidden', table && 'lg:hidden')} context={{ productId: product.id, productName: displayName,
      storeId: bestPrice?.storeId, storeName: bestPrice?.storeName, offerUrl: bestPrice?.url }} />
    </div>
  );
});

export default ProductCard;
