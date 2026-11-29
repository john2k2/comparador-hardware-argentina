/**
 * Equipos completos guardados como procesadores (migración 20261129030000).
 * Uso: exportar con COPY (id, name, canonical_product_key, variant_key) en CSV las filas con
 * category='procesadores' y correr
 *   npx tsx scripts/qa/find-computers-in-cpus.ts filas.csv ids.json
 * Escribe los ids que el resolver actual clasifica como 'computadoras'.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolveHardwareCategoryForProduct } from '../../src/lib/catalog/hardware-categories';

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
const rows = parse(readFileSync(input, 'utf8').replace(/^\uFEFF/, '')).filter((r) => r.length === 4);
const moved = rows.filter(([, name]) => resolveHardwareCategoryForProduct(name, 'procesadores') === 'computadoras')
  .map(([id, name]) => ({ id, name }));
writeFileSync(output, JSON.stringify(moved, null, 1));
console.log(`filas ${rows.length} · a computadoras ${moved.length}`);
