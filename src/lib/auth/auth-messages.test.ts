import { describe, expect, it } from 'vitest';
import { AUTH_GENERIC_ERROR, translateAuthError } from './auth-messages';

describe('mensajes de la cuenta', () => {
  it('traduce los errores conocidos de Supabase por código o por texto', () => {
    expect(translateAuthError({ code: 'invalid_credentials', message: 'Invalid login credentials' })).toBe('El email o la contraseña no coinciden.');
    expect(translateAuthError({ message: 'Email not confirmed' })).toMatch(/^Todavía no confirmaste tu email/);
    expect(translateAuthError({ message: 'User already registered' })).toMatch(/^Ya hay una cuenta con ese email/);
    expect(translateAuthError({ message: 'For security purposes, you can only request this after 42 seconds.' })).toMatch(/^Hiciste muchos intentos/);
    expect(translateAuthError({ status: 429, message: 'Too Many Requests' })).toMatch(/^Hiciste muchos intentos/);
    expect(translateAuthError({ code: 'same_password', message: 'x' })).toBe('La contraseña nueva tiene que ser distinta de la anterior.');
  });

  it('no muestra el mensaje crudo de un error desconocido', () => {
    expect(translateAuthError({ message: 'Database error saving new user' })).toBe(AUTH_GENERIC_ERROR);
    expect(translateAuthError(null)).toBe(AUTH_GENERIC_ERROR);
    expect(translateAuthError({ message: 'boom' }, 'Otro mensaje.')).toBe('Otro mensaje.');
  });
});
