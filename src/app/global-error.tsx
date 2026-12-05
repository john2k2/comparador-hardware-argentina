'use client';

import { useEffect } from 'react';
import type { CSSProperties } from 'react';
import { SITE_NAME } from '@/lib/site-config';

// Reemplaza el layout entero cuando se rompe la raíz: no hay garantía de que carguen globals.css ni
// las fuentes, así que los estilos van en línea y copian el aspecto de la 404 y de error.tsx (caja
// blanca, borde y sombra rojos, botón primario y uno con contorno, 44 px de alto). Textos de
// Crecimiento (05/12/2026). «Volver al inicio» es un <a> común: después de romperse la raíz, lo más
// seguro es una recarga completa.
const primary = '#d90048';
const button: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: 44, padding: '0 16px',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 14, fontWeight: 700,
  textDecoration: 'none', cursor: 'pointer',
};

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[Global Error]', error);
  }, [error]);

  return (
    <html lang="es">
      <head>
        <title>{`Algo salió mal · ${SITE_NAME}`}</title>
      </head>
      <body style={{ margin: 0, minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, boxSizing: 'border-box', background: '#e8eefc', color: '#1a1a1a', fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif' }}>
        <main style={{ background: '#fff', border: `3px solid ${primary}`, boxShadow: `6px 6px 0 0 ${primary}`, padding: 24, maxWidth: 640, width: '100%', boxSizing: 'border-box', textAlign: 'center' }}>
          <p style={{ margin: '0 0 16px', fontFamily: button.fontFamily, fontSize: 14, fontWeight: 700, color: primary }}>ERROR</p>
          <h1 style={{ margin: '0 0 16px', fontFamily: button.fontFamily, fontSize: 24, fontWeight: 700 }}>Algo salió mal</h1>
          <p style={{ margin: '0 0 24px', fontSize: 16, lineHeight: 1.6, color: '#4a4a4a' }}>
            El sitio no pudo cargar. Probá de nuevo en unos segundos y, si sigue fallando, volvé al inicio.
          </p>
          {error.digest && (
            <p style={{ margin: '0 0 24px', fontFamily: button.fontFamily, fontSize: 12, color: '#4a4a4a', overflowWrap: 'anywhere' }}>
              Código del error: {error.digest}. Si nos escribís desde Contacto, incluilo.
            </p>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 16 }}>
            <button type="button" onClick={reset} style={{ ...button, border: 0, background: primary, color: '#fff', boxShadow: '4px 4px 0 0 #000' }}>
              Probar de nuevo
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- recarga completa a propósito (ver arriba). */}
            <a href="/" style={{ ...button, border: '2px solid #1a1a1a', background: '#fff', color: '#1a1a1a' }}>
              Volver al inicio
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
