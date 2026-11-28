import { describe, expect, it } from 'vitest';
import { observedAgeLabel } from './observed-age';

const now = Date.parse('2026-11-28T21:00:00Z');
describe('observedAgeLabel', () => {
  it.each([
    [30_000, 'hace menos de 1 min'], [25 * 60_000, 'hace 25 min'], [3 * 3_600_000 + 5 * 60_000, 'hace 3 h'],
    [26 * 3_600_000, 'hace 1 día'], [72 * 3_600_000, 'hace 3 días'], [-2 * 60_000, 'hace menos de 1 min'],
  ])('a %i ms de distancia dice %s', (age, label) => {
    expect(observedAgeLabel(now - age, now)).toBe(label);
  });
  it('no inventa antigüedad sin fecha o con fecha futura', () => {
    expect(observedAgeLabel(0, now)).toBeNull();
    expect(observedAgeLabel(Number.NaN, now)).toBeNull();
    expect(observedAgeLabel(now + 10 * 60_000, now)).toBeNull();
  });
});
