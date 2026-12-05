'use client';

import { useEffect } from 'react';
import { Button } from '@/components/ui/Button';

// Misma estructura que la 404 (NotFoundState). Textos de Crecimiento (05/12/2026), sin mayúsculas
// forzadas. Antes «Volver al inicio» era un <button> dentro de un enlace (HTML inválido: dos controles
// anidados para el teclado y el lector de pantalla) y la letra medía 8 y 10 px.
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log the error to an error reporting service
    console.error('[Global Error]', error);
  }, [error]);

  return (
    <section className="container mx-auto px-4 py-12 md:py-20 text-center">
      <div className="bg-card border-[3px] border-primary p-5 md:p-8 max-w-2xl mx-auto pixel-shadow-primary">
        <p className="font-mono text-sm font-bold text-primary mb-4">ERROR</p>
        <h1 className="font-mono! text-xl md:text-2xl font-bold mb-4">Algo salió mal</h1>
        <p className="font-body text-base text-muted-foreground leading-relaxed mb-6">
          No pudimos cargar esta página. Probá de nuevo y, si sigue fallando, volvé al inicio.
        </p>
        {error.digest && (
          <p className="font-mono text-xs text-muted-foreground mb-6 break-words">
            Código del error: {error.digest}. Si nos escribís desde Contacto, incluilo.
          </p>
        )}
        <div className="flex flex-col sm:flex-row flex-wrap justify-center gap-4">
          <Button onClick={reset}>Probar de nuevo</Button>
          <Button href="/" variant="outline">Volver al inicio</Button>
        </div>
      </div>
    </section>
  );
}
