// Revisión de activación de la selección de Eneba (src/lib/eneba/pilot.ts), con Chrome real.
// La selección sólo se muestra con una revisión de hasta 7 días (ENEBA_REVIEW_MAX_AGE_MS): la del
// 08/10/2026 venció el 15/10 y la página de juegos quedó vacía seis semanas.
//
// Por cada juego: la ficha carga, el título coincide con feedTitle y, en «Check region restrictions»,
// Argentina figura en «List of allowed countries for this product version». La ficha adapta el texto
// al país del visitante ("Can be activated in Chile"), por eso se lee la lista completa.
//
// Uso: node scripts/eneba/review-activation.mjs [--write]
// Con --write y todos los juegos aprobados, renueva REVIEWED_AT en pilot.ts con la hora actual.
// Sale con código 1 si algún juego no se pudo aprobar (y no escribe nada).
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';

const PILOT = 'src/lib/eneba/pilot.ts';
const source = readFileSync(PILOT, 'utf8');
const games = [...source.matchAll(/id: '([^']+)',\s*sku: '([^']+)',\s*feedTitle: '([^']+)'/g)]
  .map(([, id, sku, feedTitle]) => ({ id, sku, feedTitle }));
if (!games.length) { console.error('ENEBA_REVIEW_NO_GAMES'); process.exit(1); }

const browser = await chromium.launch({ channel: process.env.ENEBA_REVIEW_CHANNEL || 'chrome', headless: true });
const page = await browser.newPage({ locale: 'en-US' });
const results = [];
for (const game of games) {
  const result = { id: game.id, ok: false };
  try {
    const response = await page.goto(`https://www.eneba.com/${game.id}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    result.status = response?.status() ?? 0;
    await page.waitForTimeout(5000);
    const before = await page.evaluate(() => document.body.innerText);
    result.titleOk = before.toLowerCase().includes(game.feedTitle.toLowerCase().slice(0, 25));
    await page.getByText('region restrictions', { exact: true }).first().click({ timeout: 8000 });
    await page.waitForTimeout(2000);
    const lines = (await page.evaluate(() => document.body.innerText)).split('\n').map(line => line.trim()).filter(Boolean);
    const header = lines.findIndex(line => /^List of allowed countries/i.test(line));
    // Argentina tiene que estar dentro de la lista de permitidos, no en otro lugar de la página.
    result.allowedListFound = header >= 0;
    result.argentina = header >= 0 && lines.slice(header + 1, header + 400).includes('Argentina');
    result.ok = result.status === 200 && result.titleOk && result.argentina;
  } catch (error) {
    result.error = error.message.slice(0, 120);
  }
  results.push(result);
  console.log(JSON.stringify(result));
  await page.waitForTimeout(2500);
}
await browser.close();

const failed = results.filter(result => !result.ok);
if (failed.length) {
  console.error(`ENEBA_REVIEW_FAILED ${failed.length}/${results.length}: ${failed.map(result => result.id).join(', ')}`);
  process.exit(1);
}
if (process.argv.includes('--write')) {
  // Un minuto atrás: una revisión con fecha futura deja la selección vacía hasta esa hora.
  const reviewedAt = new Date(Date.now() - 60_000).toISOString().replace(/\.\d{3}Z$/, '.000Z');
  const updated = source.replace(/const REVIEWED_AT = '[^']+';/, `const REVIEWED_AT = '${reviewedAt}';`);
  if (updated === source) { console.error('ENEBA_REVIEW_CONSTANT_NOT_FOUND'); process.exit(1); }
  writeFileSync(PILOT, updated);
  console.log(`ENEBA_REVIEW_WRITTEN ${reviewedAt}`);
}
console.log(`ENEBA_REVIEW_OK ${results.length}`);
