import { ENEBA_REVIEWED_GAMES } from './pilot';

/**
 * Sólo para pruebas. Los casos escriben sus fechas como si la revisión de activación vigente fuera
 * la del 28/11/2026 a las 22:30 UTC, y reviewClock() las corre lo mismo que se movió REVIEWED_AT.
 *
 * `.github/workflows/eneba-review.yml` renueva REVIEWED_AT cada 3 días y corre estas pruebas antes
 * de guardarla. Con relojes fijos, la revisión nueva quedaba «en el futuro» del reloj de la prueba,
 * las ofertas se descartaban y la fecha no se renovaba (corrida 46811698834, 02/12/2026).
 */
const BASE_REVIEWED_AT_MS = Date.parse('2026-11-28T22:30:00.000Z');
const shiftMs = Date.parse(ENEBA_REVIEWED_GAMES[0].reviewedAt) - BASE_REVIEWED_AT_MS;

/** Fecha del caso, escrita en el marco del 28/11/2026, trasladada a la revisión vigente. */
export function reviewClock(iso: string): Date {
  return new Date(Date.parse(iso) + shiftMs);
}

/** reviewClock() en ISO con milisegundos, como las fechas que guarda el piloto. */
export function reviewClockIso(iso: string): string {
  return reviewClock(iso).toISOString();
}
