import { expect, it } from 'vitest';
import { ENEBA_REVIEWED_GAMES, type EnebaGameOffer } from './pilot';
import { showChivalryCoupon } from './chivalry-coupon';

it('limita el cupón a Chivalry II Epic LATAM y al intervalo argentino, sin depender de futuras revisiones', () => {
  const offers: EnebaGameOffer[] = ENEBA_REVIEWED_GAMES.map((game) => ({
    ...game, price: 1000, currency: 'ARS', observedAt: game.reviewedAt, url: 'https://example.org/',
  }));
  const start = Date.parse('2026-12-14T03:00:00Z');
  const end = Date.parse('2026-12-18T03:00:00Z');
  const eligible = offers.filter(offer => showChivalryCoupon(offer, start));
  expect(eligible.map(game => game.sku)).toEqual(['CHVLRY2/LA']);
  const game = eligible[0];
  for (const time of [0, NaN, start - 1, end, end + 1]) expect(showChivalryCoupon(game, time)).toBe(false);
  expect(showChivalryCoupon(game, end - 1)).toBe(true);
  expect(showChivalryCoupon({ ...game, platform: 'Steam' }, start)).toBe(false);
  expect(showChivalryCoupon({ ...game, region: 'global' }, start)).toBe(false);
});
