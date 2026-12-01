/**
 * Recalcula claves canónicas de placas de video (migración 20261130010000).
 * La ficha reconstruye la clave GPU desde el nombre al leer (product-read-mapper) y busca sus
 * ofertas relacionadas por esa clave en la base: las claves guardadas antes no coincidían.
 * Uso: exportar con COPY (id, name, canonical_product_key) en CSV las filas de tarjetas-graficas y
 *   npx tsx scripts/qa/recompute-gpu-canonical-keys.ts filas.csv cambios.json
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { buildProductIdentityKey } from '../../src/lib/product-identity';

function parse(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const [input, output] = process.argv.slice(2);
const rows = parse(readFileSync(input, 'utf8').replace(/^\uFEFF/, '')).filter((r) => r.length === 3);
const changes: Array<{ id: string; old: string; next: string; name: string }> = [];
for (const [id, name, old] of rows) {
  // Mismo cálculo que product-read-mapper para tarjetas-graficas.
  const next = buildProductIdentityKey('tarjetas-graficas', name);
  if (next !== old) changes.push({ id, old, next, name });
}
writeFileSync(output, JSON.stringify(changes, null, 1));
const keys = new Map<string, number>(); for (const c of changes) keys.set(c.next.split('::')[1]?.split(':')[0] ?? '?', (keys.get(c.next.split('::')[1]?.split(':')[0] ?? '?') ?? 0) + 1);
console.log(`filas ${rows.length} · cambian ${changes.length} · por tipo ${JSON.stringify(Object.fromEntries(keys))}`);
