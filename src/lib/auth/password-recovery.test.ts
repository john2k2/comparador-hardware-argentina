import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearPasswordRecovery, hasPasswordRecovery, isRecoveryUrl, markPasswordRecovery } from './password-recovery';

describe('recuperar la contraseña', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reconoce la recuperación en la URL: hash del flujo implícito o code de PKCE', () => {
    expect(isRecoveryUrl({ search: '', hash: '#access_token=a&type=recovery' })).toBe(true);
    expect(isRecoveryUrl({ search: '?code=abc', hash: '' })).toBe(true);
    expect(isRecoveryUrl({ search: '', hash: '#access_token=a&type=signup' })).toBe(false);
    expect(isRecoveryUrl({ search: '', hash: '' })).toBe(false);
  });

  it('la marca de la pestaña vence a los 30 minutos y se puede limpiar', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
    expect(hasPasswordRecovery()).toBe(false);
    markPasswordRecovery();
    expect(hasPasswordRecovery()).toBe(true);
    expect(hasPasswordRecovery(Date.now() + 31 * 60_000)).toBe(false);
    clearPasswordRecovery();
    expect(hasPasswordRecovery()).toBe(false);
  });
});
