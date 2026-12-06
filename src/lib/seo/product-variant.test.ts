import { describe, expect, it } from 'vitest';
import {
  hasProductVariant,
  productVariantItemCondition,
  productVariantLabel,
  readProductVariant,
  stripVariantWords,
} from './product-variant';

describe('readProductVariant', () => {
  it('lee los atributos del formato de Scrapers en cualquier combinación', () => {
    expect(readProductVariant('procesadores::cpu:ryzen79700x|packaging=oem|cooler=excluded'))
      .toEqual({ packaging: 'oem', cooler: 'excluded' });
    expect(readProductVariant('procesadores::cpu:corei714700kf|condition=outlet'))
      .toEqual({ condition: 'outlet' });
    expect(readProductVariant('procesadores::cpu:ryzen55600|packaging=box-oem|cooler=included|condition=refurbished'))
      .toEqual({ packaging: 'box-oem', cooler: 'included', condition: 'refurbished' });
  });

  it('una clave neutra o ausente no tiene variante', () => {
    for (const key of ['procesadores::cpu:ryzen79700x', '', null, undefined]) {
      const variant = readProductVariant(key);
      expect(variant).toEqual({});
      expect(hasProductVariant(variant)).toBe(false);
    }
  });

  it('ignora atributos y valores que no conoce, por si Scrapers suma otros', () => {
    expect(readProductVariant('procesadores::cpu:x|socket=am5|packaging=bulk|cooler=excluded|=oem|raro'))
      .toEqual({ cooler: 'excluded' });
  });
});

describe('productVariantLabel', () => {
  it('nombra la variante en el orden del nombre canónico', () => {
    expect(productVariantLabel({ packaging: 'oem', cooler: 'excluded' })).toBe('OEM sin cooler');
    expect(productVariantLabel({ packaging: 'box', cooler: 'included', condition: 'used' })).toBe('Box con cooler usado');
    expect(productVariantLabel({ packaging: 'box-oem' })).toBe('Box OEM');
    expect(productVariantLabel({ condition: 'refurbished' })).toBe('reacondicionado');
  });

  it('no nombra un cooler en conflicto', () => {
    expect(productVariantLabel({ packaging: 'oem', cooler: 'conflict' })).toBe('OEM');
  });
});

describe('stripVariantWords', () => {
  it.each([
    ['Ryzen 7 9700X (OEM) S/Cooler', 'Ryzen 7 9700X'],
    ['Micro Ryzen 3 3200G 4.0 Ghz TRAY SIN COOLER SIN VIDEO', 'Micro Ryzen 3 3200G 4.0 Ghz SIN VIDEO'],
    ['Core i5 12400F Box con cooler', 'Core i5 12400F'],
    ['Ryzen 5 5600 c/cooler outlet', 'Ryzen 5 5600'],
  ])('%s → %s', (model, expected) => {
    expect(stripVariantWords(model)).toBe(expected);
  });

  it('no toca palabras que sólo contienen las siglas', () => {
    expect(stripVariantWords('Xbox Boxer Trayectoria')).toBe('Xbox Boxer Trayectoria');
  });
});

describe('productVariantItemCondition', () => {
  it('sigue la condición de la clave y omite la de outlet', () => {
    expect(productVariantItemCondition({})).toBe('https://schema.org/NewCondition');
    expect(productVariantItemCondition({ packaging: 'oem' })).toBe('https://schema.org/NewCondition');
    expect(productVariantItemCondition({ condition: 'used' })).toBe('https://schema.org/UsedCondition');
    expect(productVariantItemCondition({ condition: 'refurbished' })).toBe('https://schema.org/RefurbishedCondition');
    expect(productVariantItemCondition({ condition: 'outlet' })).toBeUndefined();
  });
});
