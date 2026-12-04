import test from 'node:test';
import assert from 'node:assert/strict';
import { hashSource, updatePreparedPolicy } from './cloudflare-catalog/prepared-policy.mjs';

// En Windows (core.autocrlf=true) los fuentes salen con CRLF: el hash de la política tiene que ser el
// mismo que en Linux, o cada build deja modificado src/lib/catalog/prepared-policy.generated.ts.
test('el hash de un fuente no depende del fin de línea', () => {
  const lf = Buffer.from('export const a = 1;\nexport const b = 2;\n');
  const crlf = Buffer.from('export const a = 1;\r\nexport const b = 2;\r\n');
  assert.equal(hashSource(crlf), hashSource(lf));
});

test('un cambio real de contenido sí cambia el hash', () => {
  assert.notEqual(hashSource(Buffer.from('export const a = 1;\n')), hashSource(Buffer.from('export const a = 2;\n')));
});

// El 04/12/2026 ff94edc cambió src/lib/quality/offer-attribute-proof.ts (una entrada del hash) sin
// regenerar el archivo: quedó viejo en todos los sistemas y cada build lo reescribía. verify lo frena.
test('prepared-policy.generated.ts coincide con el código', async () => {
  await updatePreparedPolicy({ check: true });
});
