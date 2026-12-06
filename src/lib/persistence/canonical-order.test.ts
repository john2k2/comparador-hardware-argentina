import { describe, expect, it } from 'vitest';
import { compareCanonicalCandidates } from './canonical-order';
import { isValidCanonicalRedirect } from './product-detail-offers';

const at = (date: string) => Date.parse(date);
const pick = (rows: Parameters<typeof compareCanonicalCandidates>[0][]) => [...rows].sort(compareCanonicalCandidates).map(row => row.id);

describe('orden de la canónica entre agrupados de una clave', () => {
  it('gana la más vieja; a igual fecha, el id por código', () => {
    expect(pick([
      { id: 'agrupado-z', createdAt: at('2026-01-01') },
      { id: 'agrupado-y', createdAt: at('2026-05-01') },
      { id: 'agrupado-B', createdAt: at('2026-01-01') },
    ])).toEqual(['agrupado-B', 'agrupado-z', 'agrupado-y']);
  });
  it('no depende del orden de entrada', () => {
    const rows = [{ id: 'agrupado-1', createdAt: at('2026-02-01') }, { id: 'agrupado-2', createdAt: at('2026-04-01') },
      { id: 'agrupado-3', createdAt: at('2026-01-01') }];
    expect(pick(rows)).toEqual(pick([...rows].reverse()));
  });
  it('una fecha inválida va al final y el comparador sigue siendo consistente', () => {
    const rows = [{ id: 'agrupado-sin-fecha', createdAt: Number.NaN }, { id: 'agrupado-vieja', createdAt: at('2026-01-01') },
      { id: 'agrupado-otra-sin-fecha', createdAt: Number.NaN }];
    expect(pick(rows)).toEqual(['agrupado-vieja', 'agrupado-otra-sin-fecha', 'agrupado-sin-fecha']);
    expect(compareCanonicalCandidates(rows[0], rows[1])).toBe(-compareCanonicalCandidates(rows[1], rows[0]));
  });
});

describe('redirección guardada de una ficha duplicada', () => {
  const ficha = (id: string, name: string, extra: Record<string, unknown> = {}) =>
    ({ id, name, category: 'almacenamiento' as const, canonicalProductKey: `almacenamiento::${id}`, ...extra });
  it('vale con un solo salto, misma categoría y variante compatible, aunque la clave guardada sea otra', () => {
    const loser = ficha('agrupado-b', 'Disco SSD Kingston NV3 1TB', { canonicalRedirectId: 'agrupado-a', canonicalProductKey: 'perifericos::generic:na:other:1tb' });
    expect(isValidCanonicalRedirect(loser, ficha('agrupado-a', 'Disco SSD Kingston NV3 1TB'))).toBe(true);
  });
  it('no vale si el destino falta, redirige a su vez, es ella misma, es de otra categoría o contradice la variante', () => {
    const loser = ficha('agrupado-b', 'Disco SSD Kingston NV3 1TB', { canonicalRedirectId: 'agrupado-a' });
    expect(isValidCanonicalRedirect(loser, null)).toBe(false);
    expect(isValidCanonicalRedirect(loser, ficha('agrupado-a', 'Disco SSD Kingston NV3 1TB', { canonicalRedirectId: 'agrupado-c' }))).toBe(false);
    expect(isValidCanonicalRedirect({ ...loser, canonicalRedirectId: 'agrupado-b' }, loser)).toBe(false);
    expect(isValidCanonicalRedirect(loser, { ...ficha('agrupado-a', 'Disco SSD Kingston NV3 1TB'), category: 'perifericos' as never })).toBe(false);
    expect(isValidCanonicalRedirect(loser, ficha('agrupado-a', 'Disco SSD Kingston NV3 2TB'))).toBe(false);
    expect(isValidCanonicalRedirect(loser, ficha('agrupado-otra', 'Disco SSD Kingston NV3 1TB'))).toBe(false);
  });
});
