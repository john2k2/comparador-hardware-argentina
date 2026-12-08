import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { NON_PC_PATTERNS, isNonPcProductTitle } from './non-pc-products';

const MIGRATION = path.resolve(__dirname, '../../../supabase/migrations/20261208140000_non_pc_products_out_of_components.sql');

// Mismos casos que supabase/tests/non_pc_products.sql (títulos reales de la copia del 21/10/2026).
const NON_PC_CASES: Array<[string, boolean]> = [
  ['Splatoon 2 Nintendo Switch', true],
  ['Consola Nintendo Switch 2 NSW2', true],
  ['PLAYSTATION 5 SLIM PS5 1TB DIGITAL + JOYSTICK', true],
  ['Consola Xbox Series X Digital 4K 1Tb Ssd White', true],
  ['Dragon Ball Sparking Zero Ps5', true],
  ['Tablet Amazon Kids Fire HD 10 Azul B0BL5SZ3VV', true],
  ['Apple iPad 10.9" Wi-Fi 64GB - Silver 2022 (10th Gen)', true],
  ['Televisor Philips Smart PUD8100/77 65" 4k Ambilight', true],
  ['TV 32" SAMSUNG SMART 32T4300', true],
  ['Smart Tv Samsung 75 Q7F Qled...', true],
  ['Smartwatch Xiaomi Band 9 Plateado', true],
  ['Reloj Xiaomi Smartwatch Mi Smart Band 10', true],
  ['Armado PC Gamer High End + W11 Pro ORIGINAL', true],
  ['No Agregar Monitor', true],
  ['Instalación Sistema Operativo', true],
  // Siguen: accesorios gamer, consolas que son PC, tabletas gráficas y periféricos ya decididos.
  ['TRUST GXT498W AURICULAR GAMER TRUST FORTA PS5 BLANCO', false],
  ['Joy Con Original Nintendo Switch Azul Amarillo', false],
  ['Consola Lenovo Legion Go S Ryzen Z2 Go 16Gb Ssd 512Gb', false],
  ['Consola ROG Xbox Ally X AMD Ryzen AI Z2 Extreme 24GB', false],
  ['Controlador de Juego NOVABLADE PRO Wireless para Nintendo Switch', false],
  ['Juego Ghost of Yotei PS5 Playstation 5', true],
  ['Tableta Gráfica Xp Pen Artist 15.6 Pro V2', false],
  ['Botella de Tinta Epson 673 Amarilla', false],
  ['Parlante Genius SP-U125', false],
  ['Placa de Video GeForce RTX 5060 8GB', false],
  ['Monitor Samsung 24 Smart', false],
  ['Switch TP-Link 8 puertos Gigabit', false],
  ['Gabinete Thermaltake Divider 300 TG', false],
];

describe('isNonPcProductTitle', () => {
  it.each(NON_PC_CASES)('%s → %s', (title, expected) => {
    expect(isNonPcProductTitle(title)).toBe(expected);
  });

  it('copia literalmente las expresiones de public.catalog_non_pc_title', () => {
    const sql = readFileSync(MIGRATION, 'utf8');
    for (const [key, source] of Object.entries(NON_PC_PATTERNS)) {
      expect(sql.includes(`'${source}'`), key).toBe(true);
    }
  });
});
