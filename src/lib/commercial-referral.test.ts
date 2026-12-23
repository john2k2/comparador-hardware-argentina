import { describe, expect, it } from 'vitest';
import { withStoreReferral } from './commercial';

describe('withStoreReferral', () => {
  it('normaliza el enlace simple antes de agregar la atribución', () => {
    expect(withStoreReferral('https://WWW.MEXX.COM.AR/producto/placa de video'))
      .toBe('https://www.mexx.com.ar/producto/placa%20de%20video?utm_source=comparador-hardware&utm_medium=referral');
  });
  it('agrega UTM propio conservando la consulta y el fragmento', () => {
    expect(withStoreReferral('https://www.mexx.com.ar/producto/1?id=7#ficha'))
      .toBe('https://www.mexx.com.ar/producto/1?id=7&utm_source=comparador-hardware&utm_medium=referral#ficha');
  });
  it('no pisa un UTM de la tienda', () => {
    const url = 'https://katech.com.ar/producto/x/?utm_source=tienda';
    expect(withStoreReferral(url)).toBe(url);
  });
  it.each(['http://insegura.example/p', 'no es una url', '/product/local'])('deja igual %s', url => {
    expect(withStoreReferral(url)).toBe(url);
  });
});
