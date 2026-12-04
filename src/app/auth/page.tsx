import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { buildNoIndexMetadata } from '@/lib/seo/metadata';

export const metadata: Metadata = buildNoIndexMetadata({
  path: '/auth',
  title: 'Cuenta de usuario',
  description: 'Ingresá o creá tu cuenta en el comparador de hardware.',
});

export default function AuthPage() {
  return (
    <>
      <h1 className="sr-only">Ingresá o creá tu cuenta</h1>
      <Suspense fallback={null}>
        <AuthScreen />
      </Suspense>
    </>
  );
}
