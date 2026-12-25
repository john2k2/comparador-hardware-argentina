/**
 * Fichas cuya categoría guardada ya no coincide con el resolver actual (migración 20261208150000).
 * Uso: exportar en CSV (id, category, name) las filas candidatas y correr
 *   npx tsx scripts/qa/find-stale-categories.ts filas.csv cambios.json
 * Escribe { id, from, to, name } para cada fila que resolveHardwareCategoryForProduct manda a otra
 * categoría. Revisar el resultado a mano antes de armar la migración: el resolver puede equivocarse
 * (por ejemplo, "Fan Cooler Corsair RX120" sale como placa de video por "RX120").
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolveHardwareCategoryForProduct } from '../../src/lib/catalog/hardware-categories';
import type { HardwareCategory } from '../../src/lib/types';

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
const rows = parse(readFileSync(input, 'utf8').replace(/^﻿/, '')).filter((r) => r.length === 3);
const changes = rows
  .map(([id, from, name]) => ({ id, from, to: resolveHardwareCategoryForProduct(name, from as HardwareCategory), name }))
  .filter((row) => row.to !== row.from);
writeFileSync(output, JSON.stringify(changes, null, 1));
console.log(`filas ${rows.length} · cambian ${changes.length}`);
