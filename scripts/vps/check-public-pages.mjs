// Prueba las páginas públicas con Chrome real: cada una debe responder 200, sin archivos del propio
// dominio en 4xx/5xx y sin errores de JavaScript. Es la prueba que faltó el 28/11/2026, cuando un
// contenedor nuevo sin sus archivos estáticos en el Worker del catálogo dejó búsqueda, fichas y
// guías sin la parte interactiva (el HTML respondía 200 y tenía el contenido).
//
// Uso: node scripts/vps/check-public-pages.mjs [https://www.comparador-hardware.com.ar]
// CHECK_PAGES_CHANNEL=chromium usa el Chromium de Playwright (GitHub Actions); por defecto, Chrome.
// Una página que falla se reintenta una vez a los 20 s: un corte de red no es una caída.
// Sale con código 1 si alguna página falla; imprime una línea JSON por página.
import { chromium } from 'playwright';

const base = (process.argv[2] ?? 'https://www.comparador-hardware.com.ar').replace(/\/$/, '');
const pages = ['/', '/juegos-digitales', '/guia/armar', '/comparativa/comparar', '/search?q=rtx%205060',
  '/product/agrupado-procesadores-amd-ryzen-5-7600-am5-6go3j', '/guia/pc-gamer-1-millon', '/guia', '/comparar/procesadores'];
// Imágenes de tiendas bloqueadas por la CSP: no rompen la página y no dependen del despliegue.
const ignoredError = message => /Content Security Policy|Loading the image/i.test(message);
const host = new URL(base).hostname.replace(/^www\./, '');

const channel = process.env.CHECK_PAGES_CHANNEL === 'chromium' ? undefined : 'chrome';
const browser = await chromium.launch({ ...(channel ? { channel } : {}), headless: true });
let failures = 0;

async function check(path) {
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
  await page.close();
  return { path, ok: status === 200 && !failed.length && !errors.length, status,
    failed: [...new Set(failed)].slice(0, 5), errors: [...new Set(errors)].slice(0, 3) };
}

for (const path of pages) {
  let result = await check(path);
  if (!result.ok) {
    await new Promise(resolve => setTimeout(resolve, 20000));
    result = { ...(await check(path)), retried: true };
  }
  if (!result.ok) failures++;
  console.log(JSON.stringify(result));
}
await browser.close();
console.log(failures ? `PUBLIC_PAGES_FAILED ${failures}` : 'PUBLIC_PAGES_OK');
process.exit(failures ? 1 : 0);
