import { describe, expect, it } from 'vitest';
import { formatArgentinaDateTime } from './argentina-date';

describe('formatArgentinaDateTime', () => {
  it('escribe fecha corta y hora de 12 h en la zona de Argentina', () => {
    expect(formatArgentinaDateTime('2026-12-03T15:15:00Z')).toBe('3/12/26, 12:15 p. m.');
    expect(formatArgentinaDateTime('2026-12-03T03:05:00Z')).toBe('3/12/26, 12:05 a. m.');
    expect(formatArgentinaDateTime('2026-01-09T12:07:00Z')).toBe('9/1/26, 9:07 a. m.');
    expect(formatArgentinaDateTime('2026-12-04T01:30:00Z')).toBe('3/12/26, 10:30 p. m.');
  });

  it('acepta Date, texto ISO y milisegundos', () => {
    const iso = '2026-07-20T18:45:00.000Z';
    expect(formatArgentinaDateTime(new Date(iso))).toBe('20/7/26, 3:45 p. m.');
    expect(formatArgentinaDateTime(Date.parse(iso))).toBe('20/7/26, 3:45 p. m.');
  });

  it('no rompe el render con una fecha inválida', () => {
    expect(formatArgentinaDateTime('no es fecha')).toBe('fecha no disponible');
    expect(formatArgentinaDateTime(NaN)).toBe('fecha no disponible');
  });

  // El HTML del servidor no cambia: es el mismo texto que daba toLocaleString('es-AR'), salvo el
  // tipo de espacio, que es justo lo que variaba entre versiones de ICU (React #418, 03/12/2026).
  it('coincide con el formato es-AR de ICU y usa sólo espacios comunes', () => {
    const start = Date.parse('2026-03-01T00:00:00Z');
    for (let timestamp = start; timestamp < start + 3 * 24 * 60 * 60 * 1000; timestamp += 37 * 60 * 1000) {
      const text = formatArgentinaDateTime(timestamp);
      const icu = new Date(timestamp).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'short', timeStyle: 'short' });
      expect(text).toBe(icu.replace(/\s/g, ' '));
      expect(text).toMatch(/^\d{1,2}\/\d{1,2}\/\d{2}, \d{1,2}:\d{2} [ap]\. m\.$/);
    }
  });
});
