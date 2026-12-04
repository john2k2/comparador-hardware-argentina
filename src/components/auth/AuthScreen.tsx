'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { User } from '@supabase/supabase-js';
import { ChartNoAxesCombined, LogIn, LogOut, Mail, UserRound } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { getUserDisplayName, resolveSafeNextPath } from '@/lib/client/auth';
import { syncServerSession } from '@/lib/client/session-sync';
import { hasAdminRole } from '@/lib/server/admin-role';
import { AUTH_UNAVAILABLE, translateAuthError } from '@/lib/auth/auth-messages';
import { NEW_PASSWORD_PATH } from '@/lib/auth/password-recovery';
import { cn } from '@/lib/utils';

type AuthMode = 'sign-in' | 'sign-up' | 'reset';

// Mismo destino que antes, leído al usarlo: con useSearchParams la página no se renderizaba en el
// servidor (llegaba vacía y el formulario empujaba el pie al hidratar: CLS de 0,35 a 768 px).
function readNextPath(): string {
  return resolveSafeNextPath(new URLSearchParams(window.location.search).get('next'), '/');
}

const label = 'block font-body text-sm font-bold text-foreground';
const field = 'mt-2 w-full min-h-11 border-2 border-border bg-background px-3 py-2 font-body text-base normal-case focus:border-primary focus:outline-none';
const tab = 'min-h-11 flex-1 border-2 px-3 py-2 font-body text-sm font-bold';
const link = 'inline-flex min-h-11 items-center font-body text-sm text-secondary underline underline-offset-4 hover:text-primary';

export function AuthScreen() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>('sign-in');
  const [user, setUser] = useState<User | null>(null);
  const [nextPath, setNextPath] = useState('/');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    setNextPath(readNextPath());
    let mounted = true;
    if (!supabase) return () => { mounted = false; };

    supabase.auth.getUser().then(({ data }) => {
      if (mounted) setUser(data.user ?? null);
    });
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) setUser(session?.user ?? null);
    });
    return () => {
      mounted = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  const switchMode = (next: AuthMode, moveFocus = false) => {
    setMode(next);
    setError('');
    setMessage('');
    // «Olvidé mi contraseña» y «Volver a ingresar» desaparecen al usarlos: el foco va al título (WCAG 2.4.3).
    if (moveFocus) requestAnimationFrame(() => headingRef.current?.focus());
  };

  const handleEmailAuth = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) {
      setError(AUTH_UNAVAILABLE);
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (mode === 'reset') {
      if (!normalizedEmail) {
        setError('Escribí el email de tu cuenta.');
        return;
      }
    } else if (!normalizedEmail || password.length < 6) {
      setError('Revisá el email y usá una contraseña de al menos 6 caracteres.');
      return;
    }

    setIsSubmitting(true);
    setError('');
    setMessage('');
    const destination = readNextPath();

    try {
      if (mode === 'reset') {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
          redirectTo: `${window.location.origin}${NEW_PASSWORD_PATH}`,
        });
        // Siempre el mismo mensaje, para no revelar si el email tiene cuenta. El límite por email de Supabase
        // (429 «For security purposes…») sólo aparece si la cuenta existe, así que también se calla; sólo se
        // avisa el límite general de pedidos, que no depende del email.
        // supabase-js toma el código de «code» o de «error_code» según la versión de la API: se mira también el texto.
        if (resetError && (resetError.code === 'over_request_rate_limit' || /request rate limit/i.test(resetError.message))) {
          setError(translateAuthError(resetError));
          return;
        }
        setMessage('Si hay una cuenta con ese email, te mandamos un enlace para elegir una contraseña nueva. Si no llega, mirá en spam.');
        return;
      }

      if (mode === 'sign-in') {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password });
        if (signInError) {
          setError(translateAuthError(signInError));
          return;
        }
        await syncServerSession(data.session ?? null);
        setMessage('Listo, ya ingresaste.');
        router.replace(destination);
        router.refresh();
        return;
      }

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(destination)}` },
      });
      if (signUpError) {
        setError(translateAuthError(signUpError));
        return;
      }
      if (!data.session) {
        setMessage('Cuenta creada. Te mandamos un email: confirmala desde el enlace. Si no llega, mirá en spam.');
        return;
      }
      await syncServerSession(data.session);
      setMessage('Listo: creaste tu cuenta y ya ingresaste.');
      router.replace(destination);
      router.refresh();
    } catch {
      setError(translateAuthError(null));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (!supabase) {
      setError(AUTH_UNAVAILABLE);
      return;
    }
    setIsSubmitting(true);
    setError('');
    setMessage('');
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(readNextPath())}` },
      });
      if (oauthError) {
        setError('No pudimos ingresar con Google. Probá de nuevo.');
        setIsSubmitting(false);
      }
    } catch {
      setError('No pudimos ingresar con Google. Probá de nuevo.');
      setIsSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    setIsSubmitting(true);
    setError('');
    setMessage('');
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      setError('No pudimos cerrar la sesión. Probá de nuevo.');
      setIsSubmitting(false);
      return;
    }
    await syncServerSession(null);
    setUser(null);
    setIsSubmitting(false);
    setMessage('Cerraste sesión.');
    router.refresh();
  };

  // Regiones siempre montadas: algunos lectores no anuncian una región viva que aparece ya con texto.
  const status = (
    <>
      <p role="status" className="mt-4 font-body text-sm text-secondary empty:hidden">{message}</p>
      <p role="alert" className="mt-4 font-body text-sm text-primary empty:hidden">{error}</p>
    </>
  );

  if (user) {
    const admin = hasAdminRole(user);
    return (
      <section className="w-full max-w-xl mx-auto py-12 px-4">
        <div className="border-4 border-border bg-card p-6 pixel-shadow">
          <p className="font-mono text-sm font-bold text-secondary mb-2">[ Cuenta activa ]</p>
          <h2 className="text-base normal-case tracking-normal text-foreground mb-2">Hola, {getUserDisplayName(user)}</h2>
          <p className="font-body text-sm text-muted-foreground mb-6 break-all">{user.email}</p>
          <div className="flex flex-wrap gap-3">
            {admin ? (
              <Link href="/admin/seguimiento" prefetch={false} className="pixel-button min-h-11 gap-2 font-body text-sm font-bold">
                <ChartNoAxesCombined className="w-4 h-4" aria-hidden="true" />
                Ver el seguimiento
              </Link>
            ) : null}
            <Link href={nextPath} className="pixel-button min-h-11 gap-2 font-body text-sm font-bold">
              <UserRound className="w-4 h-4" aria-hidden="true" />
              Seguir comparando
            </Link>
            <button type="button" onClick={handleSignOut} disabled={isSubmitting}
              className="min-h-11 inline-flex items-center gap-2 border-2 border-border bg-card px-4 font-body text-sm font-bold hover:border-secondary disabled:opacity-70">
              <LogOut className="w-4 h-4" aria-hidden="true" />
              Cerrar sesión
            </button>
          </div>
          <p className="font-body text-sm text-muted-foreground mt-6">
            {admin
              ? 'En el panel podés revisar las métricas, las conexiones y el estado del proyecto.'
              : 'Ya ingresaste. Las alertas de precio las pedís desde la ficha de cada producto.'}
          </p>
          {status}
        </div>
      </section>
    );
  }

  const reset = mode === 'reset';
  return (
    <section className="w-full max-w-xl mx-auto py-12 px-4">
      <div className="border-4 border-border bg-card p-6 pixel-shadow">
        <p className="font-mono text-sm font-bold text-secondary mb-2">[ Tu cuenta ]</p>
        <h2 ref={headingRef} tabIndex={-1} className="text-base normal-case tracking-normal text-foreground mb-3 focus:outline-none">
          {reset ? 'Elegí una contraseña nueva' : 'Ingresá o creá tu cuenta'}
        </h2>
        <p className="font-body text-sm text-muted-foreground mb-6">
          {reset
            ? 'Escribí el email de tu cuenta y te mandamos un enlace para elegir una contraseña nueva.'
            : 'Para las alertas de precio no hace falta cuenta: las pedís desde la ficha de cualquier producto.'}
        </p>

        {!reset ? (
          <div className="flex gap-3 mb-5" role="group" aria-label="Elegí qué querés hacer">
            <button type="button" aria-pressed={mode === 'sign-in'} onClick={() => switchMode('sign-in')}
              className={cn(tab, mode === 'sign-in' ? 'border-primary text-primary' : 'border-border text-muted-foreground')}>
              Ingresar
            </button>
            <button type="button" aria-pressed={mode === 'sign-up'} onClick={() => switchMode('sign-up')}
              className={cn(tab, mode === 'sign-up' ? 'border-primary text-primary' : 'border-border text-muted-foreground')}>
              Crear cuenta
            </button>
          </div>
        ) : null}

        <form onSubmit={handleEmailAuth} className="space-y-4" noValidate>
          <label className={label}>
            Email
            <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} className={field}
              placeholder="tu@email.com" autoComplete="email" inputMode="email" required />
          </label>

          {!reset ? (
            <div>
              <label className={label}>
                Contraseña
                <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} className={field}
                  autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'} minLength={6} required
                  aria-describedby={mode === 'sign-up' ? 'auth-password-help' : undefined} />
              </label>
              {mode === 'sign-up' ? <p id="auth-password-help" className="mt-1 font-body text-sm text-muted-foreground">Mínimo 6 caracteres.</p> : null}
              {mode === 'sign-in' ? (
                <button type="button" onClick={() => switchMode('reset', true)} className={link}>Olvidé mi contraseña</button>
              ) : null}
            </div>
          ) : null}

          <button type="submit" disabled={isSubmitting} className="pixel-button w-full min-h-11 gap-2 font-body text-sm font-bold disabled:opacity-70">
            {reset ? <Mail className="w-4 h-4 shrink-0" aria-hidden="true" /> : <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />}
            {reset ? 'Mandarme el enlace' : mode === 'sign-in' ? 'Ingresar' : 'Crear cuenta'}
          </button>
        </form>

        {reset ? (
          <button type="button" onClick={() => switchMode('sign-in', true)} className={cn(link, 'mt-3')}>Volver a ingresar</button>
        ) : (
          <>
            <div className="my-5 flex items-center gap-3 font-body text-sm text-muted-foreground" aria-hidden="true">
              <span className="h-0.5 flex-1 bg-border" />o<span className="h-0.5 flex-1 bg-border" />
            </div>
            <button type="button" onClick={handleGoogleSignIn} disabled={isSubmitting}
              className="w-full min-h-11 border-2 border-border px-3 py-2 font-body text-sm font-bold inline-flex items-center justify-center gap-2 hover:border-secondary hover:text-secondary transition-colors disabled:opacity-70">
              <Mail className="w-4 h-4" aria-hidden="true" />
              Continuar con Google
            </button>
          </>
        )}
        {status}
      </div>
    </section>
  );
}
