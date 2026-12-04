import type { Metadata } from 'next';
import { NewPasswordScreen } from '@/components/auth/NewPasswordScreen';
import { buildNoIndexMetadata } from '@/lib/seo/metadata';

// Destino del enlace de «Olvidé mi contraseña» (04/12/2026). Fuera del índice y del robots ('/auth/').
export const metadata: Metadata = buildNoIndexMetadata({
  path: '/auth/nueva-clave',
  title: 'Contraseña nueva',
  description: 'Elegí una contraseña nueva para tu cuenta del comparador de hardware.',
});

export default function NewPasswordPage() {
  return (
    <>
      <h1 className="sr-only">Elegí una contraseña nueva</h1>
      <NewPasswordScreen />
    </>
  );
}
