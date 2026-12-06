import { describe, expect, it } from 'vitest';
import { CPU_BOX_WITHOUT_COOLER } from './cpu-box-cooler';
import { attributeProofMatches, cpuVariantAttributes, proveOfferAttributes } from './offer-attribute-proof';
import { hasExplicitIdentityConflict } from './offer-identity';

describe('cooler implícito de CPU (caja sin cooler según el fabricante)', () => {
  it('cada modelo de la tabla tiene su fuente en la página oficial del fabricante', () => {
    for (const [model, source] of CPU_BOX_WITHOUT_COOLER) {
      expect(model).toMatch(/^[a-z0-9]+:\d{3,5}:[a-z0-9-]*$/);
      expect(new URL(source).hostname, model).toMatch(/^www\.(amd|intel)\.com$/);
    }
  });

  it('un título sin cooler de un modelo de la tabla se prueba contra uno que dice «sin cooler»', () => {
    expect(cpuVariantAttributes('PROCESADOR AMD RYZEN 7 7800X3D AM5').cooler).toBe('excluded');
    expect(proveOfferAttributes('Procesador AMD Ryzen 7 7700X AM5', 'procesadores', 'Micro AMD Ryzen 7 7700X AM5 (Sin Cooler)')).not.toBeNull();
    expect(proveOfferAttributes('AMD Ryzen 7 9700X', 'procesadores', 'Procesador Amd Ryzen 7 9700X 5.5 Ghz - AM5 (Sin Cooler)')).not.toBeNull();
  });

  it('el cooler declarado prevalece: «con cooler» sigue siendo otra cosa y contradice a la ficha', () => {
    expect(cpuVariantAttributes('Micro AMD Ryzen 7 7700X AM5 C/Cooler').cooler).toBe('included');
    expect(proveOfferAttributes('Procesador AMD Ryzen 7 7700X AM5', 'procesadores', 'Micro AMD Ryzen 7 7700X AM5 C/Cooler')).toBeNull();
    expect(hasExplicitIdentityConflict({ name: 'Procesador AMD Ryzen 7 7700X AM5', category: 'procesadores', offerText: 'Micro AMD Ryzen 7 7700X AM5 C/Cooler' })).toBe(true);
  });

  it('fuera de la tabla nada cambia, y nunca se deduce «con cooler»', () => {
    // 5600X trae Wraith Stealth en caja, pero también se vende tray: el cooler queda sin dato.
    expect(cpuVariantAttributes('Procesador AMD Ryzen 5 5600X AM4').cooler).toBe('');
    // 5800XT y 7700: AMD vende cajas con y sin cooler desde el 1/8/2025.
    expect(cpuVariantAttributes('Micro AMD Ryzen 7 5800XT 4.8 Ghz AM4').cooler).toBe('');
    expect(cpuVariantAttributes('PROCESADOR AMD RYZEN 7 7700 AM5').cooler).toBe('');
    expect(proveOfferAttributes('Procesador AMD Ryzen 5 5600X AM4', 'procesadores', 'Procesador AMD Ryzen 5 5600X AM4 sin cooler')).toBeNull();
  });

  it('tray u OEM nunca traen cooler', () => {
    expect(cpuVariantAttributes('CPU INTEL Core I3-12100 Alderlake S1700 Tray')).toMatchObject({ packaging: 'tray', cooler: 'excluded' });
    expect(cpuVariantAttributes('Procesador AMD Ryzen 5 5600 AM4 OEM')).toMatchObject({ packaging: 'oem', cooler: 'excluded' });
    expect(proveOfferAttributes('Micro Intel I5-12400 Tray Sin Cooler', 'procesadores', 'CPU Intel Core i5-12400 Tray')).not.toBeNull();
  });
});

describe('cooler implícito de CPU: Intel', () => {
  it('K y KF vienen sin cooler en caja; los no K con Laminar quedan sin dato', () => {
    expect(cpuVariantAttributes('Micro Intel I7-14700K 5.6Ghz 33Mb S.1700').cooler).toBe('excluded');
    expect(cpuVariantAttributes('Micro Intel Core i7-12700KF S1700 Box')).toMatchObject({ packaging: 'box', cooler: 'excluded' });
    expect(cpuVariantAttributes('Procesador Intel Core i5-12400 LGA1700 Alder Lake').cooler).toBe('');
    expect(proveOfferAttributes('Procesador Intel Core i9-14900KF LGA1700', 'procesadores', 'MICRO INTEL CORE I9 14900KF S/COOLER S1700')).not.toBeNull();
  });
});

describe('pruebas guardadas antes del cooler implícito', () => {
  const legacy = (attributes: Record<string, string>) => ({ version: 1 as const, method: 'exact-attributes' as const, attributes });
  it('una prueba con cooler vacío sigue valiendo si ningún título declara cooler', () => {
    const proof = legacy({ family: 'ryzen7', model: '7800', suffixes: 'x3d', packaging: '', cooler: '', condition: '' });
    expect(attributeProofMatches(proof, 'PROCESADOR AMD RYZEN 7 7800X3D AM5', 'procesadores', 'Micro AMD Ryzen 7 7800X3D AM5')).toBe(true);
    const tray = legacy({ family: 'corei3', model: '12100', suffixes: '', packaging: 'tray', cooler: '', condition: '' });
    expect(attributeProofMatches(tray, 'CPU INTEL Core I3-12100 S1700 Tray', 'procesadores', 'Micro Intel Core i3 12100 Tray')).toBe(true);
  });
  it('si un título declara el cooler, la prueba vieja no alcanza y hace falta una nueva', () => {
    const proof = legacy({ family: 'ryzen7', model: '7800', suffixes: 'x3d', packaging: '', cooler: '', condition: '' });
    expect(attributeProofMatches(proof, 'PROCESADOR AMD RYZEN 7 7800X3D AM5', 'procesadores', 'Micro AMD Ryzen 7 7800X3D AM5 Sin Cooler')).toBe(false);
    // La prueba nueva, con cooler excluded, sí vale.
    const fresh = proveOfferAttributes('PROCESADOR AMD RYZEN 7 7800X3D AM5', 'procesadores', 'Micro AMD Ryzen 7 7800X3D AM5 Sin Cooler');
    expect(attributeProofMatches(fresh!, 'PROCESADOR AMD RYZEN 7 7800X3D AM5', 'procesadores', 'Micro AMD Ryzen 7 7800X3D AM5 Sin Cooler')).toBe(true);
  });
  it('no abre nada fuera de la tabla ni otros atributos', () => {
    const proof = legacy({ family: 'ryzen5', model: '5600', suffixes: 'x', packaging: '', cooler: '', condition: '' });
    expect(attributeProofMatches(proof, 'Procesador AMD Ryzen 5 5600X AM4', 'procesadores', 'Micro AMD Ryzen 5 5600X AM4')).toBe(true);
    const otherModel = legacy({ family: 'ryzen7', model: '7700', suffixes: 'x', packaging: '', cooler: '', condition: '' });
    expect(attributeProofMatches(otherModel, 'PROCESADOR AMD RYZEN 7 7800X3D AM5', 'procesadores', 'Micro AMD Ryzen 7 7800X3D AM5')).toBe(false);
  });
});
