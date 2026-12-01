// Prueba las páginas públicas con Chrome real: cada una debe responder 200, sin archivos del propio
// dominio en 4xx/5xx y sin errores de JavaScript. Es la prueba que faltó el 28/11/2026, cuando un
// contenedor nuevo sin sus archivos estáticos en el Worker del catálogo dejó búsqueda, fichas y
// guías sin la parte interactiva (el HTML respondía 200 y tenía el contenido).
//
// Uso: node scripts/vps/check-public-pages.mjs [https://www.comparador-hardware.com.ar]
// Sale con código 1 si alguna página falla; imprime una línea JSON por página.
import { chromium } from 'playwright';

const base = (process.argv[2] ?? 'https://www.comparador-hardware.com.ar').replace(/\/$/, '');
// Búsquedas populares de cada categoría grande: el 30/11/2026 la búsqueda agrupada daba error en
// "ryzen 7 5700x" o "i5 12400f" mientras "rtx 5060" e "i3 12100f" andaban (~21 h sin detectar).
const pages = ['/', '/juegos-digitales', '/guia/armar', '/comparativa/comparar', '/search?q=rtx%205060',
  '/search?q=ryzen%207%205700x', '/search?q=i5%2012400f', '/search?q=ryzen%205%207600', '/search?q=rx%209060%20xt',
  '/product/agrupado-procesadores-amd-ryzen-5-7600-am5-6go3j', '/guia/pc-gamer-1-millon', '/guia', '/comparar/procesadores',
  '/comparar/placas-de-video'];
// Imágenes de tiendas bloqueadas por la CSP: no rompen la página y no dependen del despliegue.
const ignoredError = message => /Content Security Policy|Loading the image/i.test(message);
const host = new URL(base).hostname.replace(/^www\./, '');

const browser = await chromium.launch({ channel: 'chrome', headless: true });
let failures = 0;
for (const path of pages) {
  const page = await browser.newPage({ locale: 'es-AR' });
  const errors = [], failed = [];
  page.on('pageerror', error => errors.push(error.message.slice(0, 200)));
  page.on('console', message => { if (message.type() === 'error' && !ignoredError(message.text())) errors.push(message.text().slice(0, 200)); });
  page.on('response', response => {
    const url = new URL(response.url());
    if (response.status() >= 400 && url.hostname.replace(/^www\./, '') === host) failed.push(`${response.status()} ${url.pathname.slice(0, 100)}`);
  });
  let status = 0;
  try {
    const response = await page.goto(base + path, { waitUntil: 'load', timeout: 60000 });
    status = response?.status() ?? 0;
    await page.waitForTimeout(3000);
  } catch (error) {
    errors.push(`NAV ${error.message.slice(0, 160)}`);
  }
  const ok = status === 200 && !failed.length && !errors.length;
  if (!ok) failures++;
  console.log(JSON.stringify({ path, ok, status, failed: [...new Set(failed)].slice(0, 5), errors: [...new Set(errors)].slice(0, 3) }));
  await page.close();
}
await browser.close();
console.log(failures ? `PUBLIC_PAGES_FAILED ${failures}` : 'PUBLIC_PAGES_OK');
process.exit(failures ? 1 : 0);
