import { describe, expect, it } from 'vitest';
import { decodeStoredReading } from './reading-decoder';

const base = { version: 1, origin: 'api', provider: 'search-console', collectedAt: '2026-11-28T15:49:05.000Z',
  period: { start: '2026-10-29', end: '2026-11-25', timeZone: 'America/Los_Angeles' },
  metrics: { clicks: 278, impressions: 10265, ctr: 2.7, position: 7.7 }, notes: [] };

describe('detalle de Search Console guardado', () => {
  it('conserva filas válidas y descarta las dudosas', () => {
    const reading = decodeStoredReading({ ...base, searchPages: [
      { label: '/product/a', clicks: 3, impressions: 90, ctr: 3.3, position: 5.1 },
      { label: '', clicks: 1, impressions: 1, ctr: 1, position: 1 },
      { label: '/product/b', clicks: -1, impressions: 1, ctr: 1, position: 1 },
      { label: '/product/c', clicks: 1, impressions: 'x', ctr: 1, position: 1 },
    ], searchQueries: 'no es lista' });
    expect(reading?.searchPages).toEqual([{ label: '/product/a', clicks: 3, impressions: 90, ctr: 3.3, position: 5.1 }]);
    expect(reading?.searchQueries).toBeUndefined();
  });
});
