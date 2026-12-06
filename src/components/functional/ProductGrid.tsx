// ============================================
// ProductGrid - Grilla de productos
// ============================================

import { ProductCard } from './ProductCard';
import { ProductGridSkeleton } from '@/components/ui/Skeleton';
import type { Product } from '@/lib/types';

export interface ProductGridProps {
  products: Product[];
  isLoading?: boolean;
  emptyMessage?: string;
  className?: string;
  compact?: boolean;
  returnTo?: string | null;
  surface?: 'search_results' | 'home_featured' | 'home_latest_offers' | 'home_recent' | 'home_price_drop' | 'home_popular' | 'related_products';
  /**
   * Tarjetas que cargan su foto sin esperar (la primera con prioridad alta).
   * Medición del 01/12/2026: en la búsqueda móvil el LCP era la foto de la
   * primera tarjeta, cargada en diferido, a 4,9 s.
   */
  priorityCount?: number;
  /** row: lista continua de filas en celular (ver ProductCard); desde 640 px, la grilla de siempre. */
  /** table: como row y, desde 1024 px, filas de tabla en una lista (búsqueda y categorías). */
  layout?: 'card' | 'row' | 'table';
}

export function ProductGrid({
  products,
  isLoading = false,
  emptyMessage = 'No se encontraron productos',
  className,
  compact = false,
  returnTo,
  surface,
  priorityCount = 0,
  layout = 'card',
}: ProductGridProps) {
  const row = layout !== 'card';
  const table = layout === 'table';
  if (isLoading) {
    return <ProductGridSkeleton count={8} layout={table ? 'table' : row ? 'row' : 'card'} />;
  }

  if (products.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 px-4 text-center border-2 border-dashed border-border bg-card/70">
        <p className="text-[12px] uppercase text-muted-foreground leading-relaxed">{emptyMessage}</p>
      </div>
    );
  }

  return (
    // En una sola columna las filas no se igualan (auto-rows-fr estiraba cada tarjeta al
    // alto de la más alta). Debajo de 640 px la tarjeta normal es horizontal y siempre va
    // en una columna. En la lista de filas, el fondo con el color del borde dibuja las líneas
    // de 3 px entre resultados.
    <div
      className={row
        ? `flex flex-col gap-[3px] max-sm:border-[3px] max-sm:border-border max-sm:bg-border max-sm:shadow-[6px_6px_0px_0px_var(--color-primary)] sm:grid ${compact ? 'sm:grid-cols-1 md:grid-cols-2 md:auto-rows-fr' : 'sm:grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] sm:auto-rows-fr'} sm:gap-5 lg:gap-6 ${table ? `${compact ? '' : 'lg:flex lg:flex-col'} lg:gap-[3px] lg:border-[3px] lg:border-border lg:bg-border lg:shadow-[6px_6px_0px_0px_var(--color-primary)]` : ''} ${className || ''}`
        : `grid ${compact ? 'grid-cols-1 md:grid-cols-2 md:auto-rows-fr' : 'grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] sm:auto-rows-fr'} gap-4 sm:gap-5 lg:gap-6 ${className || ''}`}
    >
      {products.map((product, index) => (
        <ProductCard
          key={product.id}
          product={product}
          returnTo={returnTo}
          surface={surface}
          compact={compact}
          layout={layout}
          position={index + 1}
          imageLoading={index >= priorityCount ? 'lazy' : index === 0 ? 'high' : 'eager'}
        />
      ))}
    </div>
  );
}

export default ProductGrid;
