'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { resolveSafeNextPath } from '@/lib/client/auth';
import { syncServerSession } from '@/lib/client/session-sync';
import { AUTH_UNAVAILABLE } from '@/lib/auth/auth-messages';

// Textos de Crecimiento (04/12/2026). Los errores de Supabase no se muestran crudos.
const CONFIRM_FAILED = 'No pudimos confirmar tu ingreso. Probá de nuevo.';

export function AuthCallbackScreen() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const code = useMemo(() => searchParams.get('code'), [searchParams]);
  const nextPath = useMemo(
    () => resolveSafeNextPath(searchParams.get('next'), '/'),
    [searchParams],
  );
  const [statusText, setStatusText] = useState(() => (supabase ? 'Confirmando tu ingreso…' : ''));
  const [errorText, setErrorText] = useState(() => (supabase ? '' : AUTH_UNAVAILABLE));

  useEffect(() => {
    let active = true;
    const supabaseClient = supabase;
    if (!supabaseClient) return () => { active = false; };

    const finishSuccess = () => {
      if (!active) return;
      router.replace(nextPath);
      router.refresh();
    };

    const validateSession = async () => {
      try {
        if (code) {
          const { error: exchangeError } = await supabaseClient.auth.exchangeCodeForSession(code);
          if (exchangeError) {
            setErrorText(CONFIRM_FAILED);
            setStatusText('');
            return;
          }
        }

        const { data, error } = await supabaseClient.auth.getSession();
        if (error) {
          setErrorText(CONFIRM_FAILED);
          setStatusText('');
          return;
        }

        if (data.session) {
          await syncServerSession(data.session);
          finishSuccess();
          return;
        }

        setStatusText('Confirmando tu ingreso…');
      } catch {
        setErrorText(CONFIRM_FAILED);
        setStatusText('');
      }
    };

    validateSession();

    const { data: authListener } = supabaseClient.auth.onAuthStateChange(async (_event, session) => {
      if (session) {
        await syncServerSession(session);
        finishSuccess();
      }
    });

    const timeoutId = window.setTimeout(() => {
      if (!active) return;
      setErrorText('No pudimos confirmar tu ingreso. Volvé a intentarlo.');
      setStatusText('');
    }, 6000);

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
      window.clearTimeout(timeoutId);
    };
  }, [router, nextPath, code]);

  return (
    <section className="w-full max-w-xl mx-auto py-12 px-4">
      <div className="border-4 border-border bg-card p-6 pixel-shadow text-center">
        {statusText ? (
          <p role="status" className="font-body text-sm text-muted-foreground">{statusText}</p>
        ) : null}
        {errorText ? (
          <>
            <p role="alert" className="font-body text-sm text-primary mb-5">{errorText}</p>
            <Link href={`/auth?next=${encodeURIComponent(nextPath)}`} className="pixel-button min-h-11 font-body text-sm font-bold">
              Volver a ingresar
            </Link>
          </>
        ) : null}
      </div>
    </section>
  );
}
