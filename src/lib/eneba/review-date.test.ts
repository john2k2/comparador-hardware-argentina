import { expect, it } from 'vitest';
import { ENEBA_REVIEWED_GAMES } from './pilot';

// Una revisión con fecha futura deja la selección vacía hasta que llegue esa hora (28/11/2026).
it('ninguna revisión de Eneba tiene fecha futura', () => {
  for (const game of ENEBA_REVIEWED_GAMES) expect(Date.parse(game.reviewedAt)).toBeLessThanOrEqual(Date.now());
});
