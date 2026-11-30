import { describe, expect, it } from 'vitest';
import { ENEBA_BLACK_FRIDAY, ENEBA_BLACK_FRIDAY_URL, ENEBA_PROMOTIONS, activeEnebaPromotion, isEnebaBlackFridayActive } from './black-friday';

describe('promoción Black Friday de Eneba', () => {
  it('se muestra sólo antes del vencimiento y nunca sin reloj del navegador', () => {
    const end = Date.parse(ENEBA_BLACK_FRIDAY.endsAt);
    expect(isEnebaBlackFridayActive(Date.parse('2026-11-27T15:00:00Z'))).toBe(true);
    expect(isEnebaBlackFridayActive(end - 1)).toBe(true);
    expect(isEnebaBlackFridayActive(end)).toBe(false);
    expect(isEnebaBlackFridayActive(0)).toBe(false);
    expect(isEnebaBlackFridayActive(Number.NaN)).toBe(false);
  });

  it('Cyber Monday reemplaza a Black Friday el lunes y vence a las 20:00 de Argentina', () => {
    expect(activeEnebaPromotion(Date.parse('2026-11-30T17:00:00Z'))).toMatchObject({ code: 'CYBERDAY', title: 'Cyber Monday en Eneba' });
    expect(activeEnebaPromotion(Date.parse('2026-11-30T22:59:59Z'))?.code).toBe('CYBERDAY');
    expect(activeEnebaPromotion(Date.parse('2026-11-30T23:00:00Z'))).toBeNull();
    expect(activeEnebaPromotion(Date.parse('2026-11-28T12:00:00Z'))?.code).toBe('BFSPREE');
    expect(activeEnebaPromotion(0)).toBeNull();
  });

  it('las promociones no se superponen y cada una tiene código y condiciones', () => {
    const sorted = [...ENEBA_PROMOTIONS].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    sorted.forEach((promotion, index) => {
      expect(promotion.code).toMatch(/^[A-Z0-9]{4,20}$/);
      expect(promotion.terms.length).toBeGreaterThan(0);
      expect(Date.parse(promotion.startsAt)).toBeLessThan(Date.parse(promotion.endsAt));
      if (index > 0) expect(Date.parse(sorted[index - 1].endsAt)).toBeLessThanOrEqual(Date.parse(promotion.startsAt));
    });
  });

  it('el enlace conserva el identificador de afiliado', () => {
    const url = new URL(ENEBA_BLACK_FRIDAY_URL);
    expect(url.hostname).toBe('www.eneba.com');
    expect(url.searchParams.get('af_id')).toBe('Comparador_Hardware_Argentina');
  });
});
