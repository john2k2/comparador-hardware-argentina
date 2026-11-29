import { readFileSync, writeFileSync } from 'node:fs';
/**
 * Recalcula claves canónicas de procesadores (migración 20261129020000).
 * Uso: exportar con COPY (id, name, normalized_title, brand, model, canonical_product_key) en CSV los
 * procesadores sin clave `procesadores::cpu:` y correr
 *   npx tsx scripts/qa/recompute-cpu-canonical-keys.ts filas.csv cambios.json
 * Escribe los cambios (id, clave anterior, nueva) sin los que no son un micro suelto.
 */
import { buildProductIdentityKey, extractExactModelIdentity } from '../../src/lib/product-identity';

// PCs armadas, mini PCs y combos que figuran en la categoría: no se unen a la ficha del micro.
const NOT_A_LOOSE_CPU = /\bpc\b|mini\s*pc|\bnuc\b|notebook|laptop|monitor|gabinete|impresora|perifericos|silla|combo|\bkit\b|\+|\b\d+\s*(gb|tb)\b|\bwin(dows)?\s*\d*\b|\bssd\b|\bnvme\b|\brx\s*\d{3,4}\b|\brtx\b|\bgtx\b|\barc\s*a\d{3}\b|\ba520|\bb450|\bb550|\bh610|\bb660|\bb760|\b\d{3}g\d\b/i;

// CSV mínimo con comillas dobles (formato de COPY ... csv).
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
const rows = parse(readFileSync(input, 'utf8').replace(/^\uFEFF/, '')).filter((r) => r.length === 6);
const changes: Array<{ id: string; old: string; next: string; name: string }> = [];
for (const [id, name, normalized, brand, model, old] of rows) {
  // Mismo criterio que product-read-mapper (modelo de CPU inequívoco). normalized_title a veces
  // ordena los tokens ("12 12100f ... i3 intel"): si no da modelo, se prueba el nombre visible.
  const title = [normalized, name].find((candidate) => candidate && extractExactModelIdentity('procesadores', candidate));
  if (!title || NOT_A_LOOSE_CPU.test(name)) continue;
  const next = buildProductIdentityKey('procesadores', title, [brand, model, name].filter(Boolean).join(' '));
  if (next.startsWith('procesadores::cpu:') && next !== old) changes.push({ id, old, next, name });
}
writeFileSync(output, JSON.stringify(changes, null, 1));
console.log(`filas ${rows.length} · cambian ${changes.length}`);
const byKey = new Map<string, number>(); for (const c of changes) byKey.set(c.next, (byKey.get(c.next) ?? 0) + 1);
console.log([...byKey].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => `${n} ${k}`).join('\n'));
