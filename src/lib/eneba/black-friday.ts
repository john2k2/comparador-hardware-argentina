import { ENEBA_AFFILIATE_ID } from './pilot';

export type EnebaPromotion = {
  id: string;
  title: string;
  code: string;
  startsAt: string;
  /** Se corta a las 20:00 de Argentina del último día para no mostrar un código que Eneba ya podría haber dado de baja. */
  endsAt: string;
  /** Condiciones que Eneba informó; no se agregan las que no dijo. */
  terms: string;
  discounts: ReadonlyArray<{ label: string; value: string }>;
};

export const ENEBA_PROMOTIONS: readonly EnebaPromotion[] = [
  // Enviada por Eneba a afiliados el 27/11/2026: un uso por usuario, hasta el domingo a la noche.
  {
    id: 'black-friday-2026', title: 'Black Friday en Eneba', code: 'BFSPREE',
    startsAt: '2026-11-27T00:00:00.000Z', endsAt: '2026-11-29T23:00:00.000Z', terms: 'Un uso por usuario',
    discounts: [
      { label: 'Juegos', value: '12%' },
      { label: 'Suscripciones', value: '10%' },
      { label: 'DLC', value: '10%' },
      { label: 'Game points', value: '9%' },
      { label: 'Gift cards', value: '3%' },
      { label: 'Recargas', value: '3%' },
    ],
  },
  // Enviada por Eneba a afiliados el 30/11/2026: 14 % extra en todos los juegos, sólo el lunes.
  {
    id: 'cyber-monday-2026', title: 'Cyber Monday en Eneba', code: 'CYBERDAY',
    startsAt: '2026-11-30T00:00:00.000Z', endsAt: '2026-11-30T23:00:00.000Z', terms: 'Sólo por hoy',
    discounts: [{ label: 'Todos los juegos', value: '14% extra' }],
  },
];

/** Compatibilidad: la primera promoción configurada. */
export const ENEBA_BLACK_FRIDAY = ENEBA_PROMOTIONS[0];

export const ENEBA_BLACK_FRIDAY_URL = `https://www.eneba.com/?af_id=${ENEBA_AFFILIATE_ID}`;

/** La promoción vigente; `now` en milisegundos. 0 o NaN (sin reloj del navegador todavía) no muestra ninguna. */
export function activeEnebaPromotion(now: number): EnebaPromotion | null {
  if (!Number.isFinite(now) || now <= 0) return null;
  return ENEBA_PROMOTIONS.find((promotion) => now >= Date.parse(promotion.startsAt) && now < Date.parse(promotion.endsAt)) ?? null;
}

export function isEnebaBlackFridayActive(now: number): boolean {
  return activeEnebaPromotion(now)?.id === ENEBA_BLACK_FRIDAY.id;
}
