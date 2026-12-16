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
import { observeSearch } from '../lib/search-diagnostics.mjs';

const base = (process.argv[2] ?? 'https://www.comparador-hardware.com.ar').replace(/\/$/, '');
// Búsquedas populares de cada categoría grande: el 30/11/2026 la búsqueda agrupada daba error en
// "ryzen 7 5700x" o "i5 12400f" mientras "rtx 5060" e "i3 12100f" andaban (~21 h sin detectar).
const pages = ['/', '/juegos-digitales', '/guia/armar', '/comparativa/comparar', '/search?q=rtx%205060',
  '/search?q=ryzen%207%205700x', '/search?q=i5%2012400f', '/search?q=ryzen%205%207600', '/search?q=rx%209060%20xt',
  '/product/agrupado-procesadores-amd-ryzen-5-7600-am5-6go3j', '/guia/pc-gamer-1-millon', '/guia', '/comparar/procesadores',
  '/comparar/placas-de-video', '/ofertas'];
// Imágenes de tiendas bloqueadas por la CSP no rompen la página ni dependen del despliegue. Un
// "Failed to load resource" de otro dominio (una tienda que niega su imagen con 403) tampoco: los
// archivos del propio dominio en 4xx/5xx se cuentan aparte, en `failed` (01/12/2026: falso positivo).
const ignoredError = message => /Content Security Policy|Loading the image|Failed to load resource/i.test(message);
const host = new URL(base).hostname.replace(/^www\./, '');
// Diferencias de hidratación (React #418/#419/#422/#423/#425): React vuelve a renderizar en el
// navegador y la página funciona. Se informan como aviso, sin contar como falla ni avisar, pero cada
// una es un texto distinto entre el HTML y el navegador que conviene buscar. El #418 de fichas y guías
// en cada corrida hasta el 03/12/2026 no era la ventana de frescura, como se supuso el 01/12: eran
// fechas con toLocaleString('es-AR'), que el ICU del Chromium de Playwright escribe con «p. m.» y
// espacio duro, y el de Node 24 con espacio común (arreglo: formatArgentinaDateTime). Con Chrome no
// aparece: un aviso que sólo da GitHub Actions se reproduce con CHECK_PAGES_CHANNEL=chromium.
const hydrationWarning = message => /Minified React error #(418|419|422|423|425)\b|Hydration failed|hydrat/i.test(message);

const channel = process.env.CHECK_PAGES_CHANNEL === 'chromium' ? undefined : 'chrome';
const browser = await chromium.launch({ ...(channel ? { channel } : {}), headless: true });
let failures = 0;

async function check(path) {
  const page = await browser.newPage({ locale: 'es-AR' });
  const errors = [], failed = [], warnings = [];
  const record = text => (hydrationWarning(text) ? warnings : errors).push(text.slice(0, 200));
  page.on('pageerror', error => record(error.message));
  page.on('console', message => { if (message.type() === 'error' && !ignoredError(message.text())) record(message.text()); });
  page.on('response', response => {
    const url = new URL(response.url());
    if (response.status() >= 400 && url.hostname.replace(/^www\./, '') === host) failed.push(`${response.status()} ${url.pathname.slice(0, 100)}`);
  });
  const diagnostics = path.startsWith('/search?') || path.startsWith('/comparar/')
    ? observeSearch(page) : null;
  let status = 0;
  try {
    const response = await page.goto(base + path, { waitUntil: 'load', timeout: 60000 });
    status = response?.status() ?? 0;
    await page.waitForTimeout(3000);
  } catch (error) {
    errors.push(`NAV ${error.message.slice(0, 160)}`);
  }
  // Cerrar la página cancela solicitudes y borraría la evidencia de la espera.
  const search = diagnostics?.();
  await page.close();
  return { path, ok: status === 200 && !failed.length && !errors.length, status,
    ...(search && { search }),
    failed: [...new Set(failed)].slice(0, 5), errors: [...new Set(errors)].slice(0, 3),
    ...(warnings.length ? { warnings: [...new Set(warnings)].slice(0, 2) } : {}) };
}

for (const path of pages) {
  let result = await check(path);
  if (!result.ok) {
    await new Promise(resolve => setTimeout(resolve, 20000));
    result = { ...(await check(path)), retried: true, ...(result.search && { firstAttempt: result }) };
  }
  if (!result.ok) failures++;
  console.log(JSON.stringify(result));
}
await browser.close();
console.log(failures ? `PUBLIC_PAGES_FAILED ${failures}` : 'PUBLIC_PAGES_OK');
process.exit(failures ? 1 : 0);
