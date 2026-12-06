// ============================================
// Skeleton - Componente de carga
// ============================================

import { HTMLAttributes, forwardRef } from 'react';
import { cn } from '@/lib/utils';

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  variant?: 'text' | 'circular' | 'rectangular';
  animation?: 'pulse' | 'wave' | 'none';
  width?: string | number;
  height?: string | number;
}

const Skeleton = forwardRef<HTMLDivElement, SkeletonProps>(
  ({ className, variant = 'rectangular', animation = 'pulse', width, height, style, ...props }, ref) => {
    const variants = {
      text: 'rounded-none',
      circular: 'rounded-none',
      rectangular: 'rounded-none',
    };

    const animations = {
      pulse: 'animate-pulse',
      wave: 'animate-shimmer',
      none: '',
    };

    return (
      <div
        ref={ref}
        className={cn(
          'bg-muted',
          variants[variant],
          animations[animation],
          className
        )}
        style={{
          width: width,
          height: height,
          ...style,
        }}
        {...props}
      />
    );
  }
);

Skeleton.displayName = 'Skeleton';

// Skeleton para ProductGrid: en celular imita la tarjeta horizontal (foto de 80-96 px a la
// izquierda) para que el alto no salte al llegar los resultados.
export function ProductGridSkeleton({ count = 8, layout = 'card' }: { count?: number; layout?: 'card' | 'row' | 'table' }) {
  if (layout === 'row' || layout === 'table') {
    // table: desde 1024 px las mismas filas de 76 px que los resultados, para que no salte el alto.
    const table = layout === 'table';
    // Lista de filas en celular, como ProductGrid en modo «row»; desde 640 px, las mismas tarjetas
    // que el esqueleto normal (pixel-shadow mide 8 px desde 640 px).
    return (
      <div className={cn('flex flex-col gap-[3px] max-sm:border-[3px] max-sm:border-border max-sm:bg-border max-sm:shadow-[6px_6px_0px_0px_var(--color-primary)] sm:grid sm:grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] sm:gap-5 lg:gap-6',
        table && 'lg:flex lg:gap-[3px] lg:border-[3px] lg:border-border lg:bg-border lg:shadow-[6px_6px_0px_0px_var(--color-primary)]')}>
        {Array.from({ length: count }).map((_, i) => (
          <div key={i} className={cn('bg-card p-3 grid grid-cols-[88px_minmax(0,1fr)] gap-3 sm:p-4 sm:flex sm:flex-col sm:border-4 sm:border-border sm:shadow-[8px_8px_0px_0px_rgba(0,0,0,0.8)]',
            table && 'lg:grid lg:grid-cols-[56px_minmax(0,1fr)] lg:items-center lg:gap-5 lg:p-3 lg:min-h-[76px] lg:border-0 lg:shadow-none')}>
            <Skeleton variant="rectangular" className={cn('aspect-square sm:aspect-auto sm:h-40', table && 'lg:aspect-square lg:h-14')} />
            <div className="min-w-0 space-y-3">
              <Skeleton variant="text" width="80%" height={20} />
              <Skeleton variant="text" width="60%" height={16} />
              <div className="flex justify-between pt-2">
                <Skeleton variant="text" width="40%" height={24} />
                <Skeleton variant="circular" width={32} height={32} />
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-4 sm:gap-5 lg:gap-6">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-none border-4 border-border bg-card p-3 sm:p-4 grid grid-cols-[80px_minmax(0,1fr)] min-[380px]:grid-cols-[96px_minmax(0,1fr)] gap-3 sm:flex sm:flex-col pixel-shadow">
          <Skeleton variant="rectangular" className="aspect-square sm:aspect-auto sm:h-40" />
          <div className="min-w-0 space-y-3">
            <Skeleton variant="text" width="80%" height={20} />
            <Skeleton variant="text" width="60%" height={16} />
            <div className="flex justify-between pt-2">
              <Skeleton variant="text" width="40%" height={24} />
              <Skeleton variant="circular" width={32} height={32} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export { Skeleton };
