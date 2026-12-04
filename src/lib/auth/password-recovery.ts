/**
 * Recuperar la contraseña (04/12/2026). El enlace del email vuelve con una sesión de recuperación; la
 * página de contraseña nueva sólo muestra el formulario con esa sesión, no con una sesión común.
 */
export const NEW_PASSWORD_PATH = '/auth/nueva-clave';

const FLAG = 'cha-password-recovery';

/** Marca que la sesión actual vino de un enlace de recuperación (evento PASSWORD_RECOVERY). */
export function markPasswordRecovery(): void {
  try { sessionStorage.setItem(FLAG, String(Date.now())); } catch { /* Sin almacenamiento: vale el hash. */ }
}

/** ¿Hay una recuperación marcada en esta pestaña en los últimos 30 minutos? */
export function hasPasswordRecovery(now = Date.now()): boolean {
  try {
    const marked = Number(sessionStorage.getItem(FLAG));
    return Number.isFinite(marked) && marked > 0 && now - marked < 30 * 60_000;
  } catch { return false; }
}

export function clearPasswordRecovery(): void {
  try { sessionStorage.removeItem(FLAG); } catch { /* Nada que limpiar. */ }
}

/** El enlace llegó con la recuperación en la URL: hash del flujo implícito o ?code= de PKCE. */
export function isRecoveryUrl(location: Pick<Location, 'search' | 'hash'>): boolean {
  const hash = new URLSearchParams(location.hash.slice(1));
  return hash.get('type') === 'recovery' || new URLSearchParams(location.search).has('code');
}
