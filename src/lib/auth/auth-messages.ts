/**
 * Mensajes de la cuenta en castellano (textos de Crecimiento, 04/12/2026). Los errores de Supabase llegan
 * en inglés: se traducen los conocidos y el resto usa uno genérico, sin mostrar el mensaje crudo.
 */
export const AUTH_UNAVAILABLE = 'El ingreso no está disponible en este momento.';
export const AUTH_GENERIC_ERROR = 'No pudimos ingresar. Probá de nuevo.';

type AuthErrorLike = { message?: string | null; code?: string | null; status?: number | null } | null | undefined;

const RATE_LIMIT = 'Hiciste muchos intentos seguidos. Probá de nuevo en un minuto.';

export function isRateLimitError(error: AuthErrorLike): boolean {
  const message = (error?.message ?? '').toLowerCase();
  const code = (error?.code ?? '').toLowerCase();
  return code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || error?.status === 429
    || message.includes('rate limit') || message.includes('for security purposes');
}

export function translateAuthError(error: AuthErrorLike, fallback = AUTH_GENERIC_ERROR): string {
  const message = (error?.message ?? '').toLowerCase();
  const code = (error?.code ?? '').toLowerCase();
  if (code === 'invalid_credentials' || message.includes('invalid login credentials')) return 'El email o la contraseña no coinciden.';
  if (code === 'email_not_confirmed' || message.includes('email not confirmed')) {
    return 'Todavía no confirmaste tu email. Buscá el correo que te mandamos (mirá también en spam).';
  }
  if (code === 'user_already_exists' || message.includes('user already registered')) {
    return 'Ya hay una cuenta con ese email: ingresá con tu contraseña o con Google.';
  }
  if (isRateLimitError(error)) return RATE_LIMIT;
  if (code === 'same_password' || message.includes('should be different from the old password')) {
    return 'La contraseña nueva tiene que ser distinta de la anterior.';
  }
  if (code === 'weak_password' || message.includes('password should be at least')) {
    return 'La contraseña tiene que tener al menos 6 caracteres.';
  }
  return fallback;
}
