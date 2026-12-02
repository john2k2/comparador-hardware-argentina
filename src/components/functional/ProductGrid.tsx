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
}: ProductGridProps) {
  if (isLoading) {
    return <ProductGridSkeleton count={8} />;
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
    // en una columna.
    <div
      className={`grid ${compact ? 'grid-cols-1 md:grid-cols-2 md:auto-rows-fr' : 'grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] sm:auto-rows-fr'} gap-4 sm:gap-5 lg:gap-6 ${className || ''}`}
    >
      {products.map((product, index) => (
        <ProductCard
          key={product.id}
          product={product}
          returnTo={returnTo}
          surface={surface}
          compact={compact}
          position={index + 1}
          imageLoading={index >= priorityCount ? 'lazy' : index === 0 ? 'high' : 'eager'}
        />
      ))}
    </div>
  );
}

export default ProductGrid;
