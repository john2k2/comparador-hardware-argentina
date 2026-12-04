'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { KeyRound } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { syncServerSession } from '@/lib/client/session-sync';
import { AUTH_UNAVAILABLE, translateAuthError } from '@/lib/auth/auth-messages';

type Stage = 'checking' | 'ready' | 'invalid' | 'done';

const label = 'block font-body text-sm font-bold text-foreground';
const field = 'mt-2 w-full min-h-11 border-2 border-border bg-background px-3 py-2 font-body text-base focus:border-primary focus:outline-none';
const INVALID = 'El enlace venció o ya se usó. Pedí uno nuevo desde «Olvidé mi contraseña».';

/**
 * Destino del enlace de «Olvidé mi contraseña» (04/12/2026). Con el flujo implícito de supabase-js el
 * enlace trae la sesión de recuperación en el hash (la detecta el cliente y emite PASSWORD_RECOVERY);
 * con PKCE trae ?code=, que se canjea acá. Sin sesión de recuperación el formulario no se muestra.
 */
export function NewPasswordScreen() {
  const [stage, setStage] = useState<Stage>(() => (supabase ? 'checking' : 'invalid'));
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(() => (supabase ? '' : AUTH_UNAVAILABLE));
  const stageRef = useRef(stage);
  useEffect(() => { stageRef.current = stage; }, [stage]);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let active = true;
    const ready = () => { if (active) setStage('ready'); };

    const { data: listener } = client.auth.onAuthStateChange((event, session) => {
      if (session && (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN')) ready();
    });

    (async () => {
      const params = new URLSearchParams(window.location.search);
      const hash = new URLSearchParams(window.location.hash.slice(1));
      if (params.get('error') || hash.get('error')) {
        if (active) { setStage('invalid'); setError(INVALID); }
        return;
      }
      const code = params.get('code');
      if (code) {
        const { error: exchangeError } = await client.auth.exchangeCodeForSession(code);
        if (exchangeError) {
          if (active) { setStage('invalid'); setError(INVALID); }
          return;
        }
      }
      const { data } = await client.auth.getSession();
      if (data.session) ready();
    })().catch(() => { if (active) { setStage('invalid'); setError(INVALID); } });

    // Si en unos segundos no llegó ninguna sesión de recuperación, el enlace no sirve.
    const timeout = window.setTimeout(() => {
      if (!active || stageRef.current !== 'checking') return;
      setStage('invalid');
      setError(INVALID);
    }, 6000);

    return () => {
      active = false;
      listener.subscription.unsubscribe();
      window.clearTimeout(timeout);
    };
  }, []);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) return;
    if (password.length < 6) {
      setError('La contraseña tiene que tener al menos 6 caracteres.');
      return;
    }
    if (password !== confirmation) {
      setError('Las dos contraseñas no coinciden.');
      return;
    }
    setIsSubmitting(true);
    setError('');
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(translateAuthError(updateError, 'No pudimos guardar la contraseña. Probá de nuevo.'));
        return;
      }
      const { data } = await supabase.auth.getSession();
      await syncServerSession(data.session ?? null);
      setStage('done');
    } catch {
      setError('No pudimos guardar la contraseña. Probá de nuevo.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="w-full max-w-xl mx-auto py-12 px-4">
      <div className="border-4 border-border bg-card p-6 pixel-shadow">
        <p className="font-mono text-sm font-bold text-secondary mb-2">[ Tu cuenta ]</p>
        <h2 className="text-base normal-case tracking-normal text-foreground mb-3">
          {stage === 'done' ? 'Listo, guardamos tu contraseña' : 'Elegí una contraseña nueva'}
        </h2>

        {stage === 'checking' ? (
          <p role="status" className="font-body text-sm text-muted-foreground">Comprobando el enlace…</p>
        ) : null}

        {stage === 'ready' ? (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <label className={label}>
              Contraseña nueva
              <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} className={field}
                autoComplete="new-password" minLength={6} required aria-describedby="new-password-help" />
            </label>
            <p id="new-password-help" className="-mt-2 font-body text-sm text-muted-foreground">Mínimo 6 caracteres.</p>
            <label className={label}>
              Repetila
              <input type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className={field}
                autoComplete="new-password" minLength={6} required />
            </label>
            <button type="submit" disabled={isSubmitting} className="pixel-button w-full min-h-11 gap-2 font-body text-sm font-bold disabled:opacity-70">
              <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
              Guardar la contraseña
            </button>
          </form>
        ) : null}

        {stage === 'done' ? (
          <>
            <p role="status" className="font-body text-sm text-muted-foreground mb-5">Ya podés usarla para ingresar. Tu sesión quedó iniciada.</p>
            <Link href="/" className="pixel-button min-h-11 font-body text-sm font-bold">Seguir comparando</Link>
          </>
        ) : null}

        {stage === 'invalid' ? (
          <Link href="/auth" className="pixel-button mt-2 min-h-11 font-body text-sm font-bold">Pedir un enlace nuevo</Link>
        ) : null}

        {error ? <p role="alert" className="mt-4 font-body text-sm text-primary">{error}</p> : null}
      </div>
    </section>
  );
}
