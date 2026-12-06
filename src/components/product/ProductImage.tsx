'use client';

import { ProductImageWithFallback } from '@/components/functional/ProductImageWithFallback';
import { normalizeDisplayText } from '@/lib/text-utils';

type ProductImageProps = { image: string | null | undefined; productName: string; priority?: boolean };

export function ProductImage({ image, productName, priority = false }: ProductImageProps) {
  return (
    // Rediseño del 06/12/2026: miniatura cuadrada al lado del título (96 px en celular, 160 px desde
    // 640 y 280 px en escritorio). Así el precio y el botón de compra entran en la primera pantalla.
    <figure className="relative shrink-0 aspect-square w-24 sm:w-40 lg:w-[280px] overflow-hidden bg-card border-[3px] border-border p-1.5 sm:p-3 flex items-center justify-center">
      <ProductImageWithFallback src={image} alt={normalizeDisplayText(productName)} eager={priority}
        className="object-contain w-full h-full" fallbackClassName="image-pixelated p-2 sm:p-8 opacity-50" />
      {!image && <figcaption className="max-sm:sr-only absolute bottom-2 left-2 right-2 text-center font-body text-sm text-muted-foreground">Imagen sin verificar</figcaption>}
    </figure>
  );
}
