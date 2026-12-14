import type { EnebaGameOffer } from './pilot';

// Corte editorial al comenzar el viernes en Argentina. Eneba no precisó su zona horaria.
export const CHIVALRY_COUPON_END = Date.parse('2026-12-18T00:00:00-03:00');
const start = Date.parse('2026-12-14T00:00:00-03:00');

// Sólo para la tarjeta ya validada por readEnebaSnapshot y el filtro de vigencia de Juegos Digitales.
export function showChivalryCoupon(offer: EnebaGameOffer, now: number): boolean {
  return now >= start && now < CHIVALRY_COUPON_END
    && offer.id === 'epic-games-chivalry-ii-epic-games-key-latam'
    && offer.sku === 'CHVLRY2/LA' && offer.platform === 'Epic Games'
    && offer.region === 'latam' && offer.activationCountry === 'AR';
}
