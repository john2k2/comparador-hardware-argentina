import { expect, test, type Page } from '@playwright/test';

// React #418 del 03/12/2026: el monitor (Chromium 147 de Playwright) veía en cada corrida
// "Hydration failed because the server rendered text didn't match the client" en fichas y guías.
// El servidor (Node 24, CLDR 48) escribía «12:31 p. m.» con espacio común y Chromium 147 (CLDR 47)
// con espacio duro: React descartaba el HTML del servidor y volvía a renderizar la página.
//
// Simulamos un navegador cuyo ICU escribe «a. m.»/«p. m.» distinto que el servidor. Usamos U+202F
// (ningún CLDR lo usa en es-AR) para que difiera de cualquier versión de Node, también la de CI.
async function emulateDifferentIcu(page: Page) {
  await page.addInitScript(() => {
    const swap = (text: string) => text.replace(/([ap])\.[   ]m\./g, '$1. m.');
    const isSpanish = (locale: string) => locale.toLowerCase().startsWith('es');
    const proto = Intl.DateTimeFormat.prototype;
    const formatGetter = Object.getOwnPropertyDescriptor(proto, 'format')!.get!;
    Object.defineProperty(proto, 'format', {
      configurable: true,
      get(this: Intl.DateTimeFormat) {
        const format = formatGetter.call(this) as Intl.DateTimeFormat['format'];
        return isSpanish(this.resolvedOptions().locale) ? (date?: Date | number) => swap(format(date)) : format;
      },
    });
    const formatToParts = proto.formatToParts;
    proto.formatToParts = function (this: Intl.DateTimeFormat, date?: Date | number) {
      const parts = formatToParts.call(this, date);
      return isSpanish(this.resolvedOptions().locale) ? parts.map(part => ({ ...part, value: swap(part.value) })) : parts;
    };
    for (const method of ['toLocaleString', 'toLocaleTimeString'] as const) {
      const native = Date.prototype[method];
      Date.prototype[method] = function (this: Date, locales?: Intl.LocalesArgument, options?: Intl.DateTimeFormatOptions) {
        const text = native.call(this, locales, options);
        return isSpanish(String(locales ?? navigator.language)) ? swap(text) : text;
      };
    }
  });
}

const PAGES = [
  { path: '/product/fixture-ryzen-5600', label: /^Precio relevado: / },
  { path: '/guia/pc-gamer-1-millon', label: /^Última observación: / },
];

for (const { path, label } of PAGES) {
  test(`${path} hidrata la fecha de observación aunque el ICU del navegador sea otro`, async ({ page }) => {
    const hydrationErrors: string[] = [];
    const record = (text: string) => { if (/hydrat|#418|didn't match/i.test(text)) hydrationErrors.push(text.slice(0, 600)); };
    page.on('console', message => { if (message.type() === 'error') record(message.text()); });
    page.on('pageerror', error => record(error.message));
    await emulateDifferentIcu(page);

    await page.goto(path);
    // La simulación está activa: el formato local de este navegador ya no coincide con el del servidor.
    expect(await page.evaluate(() => new Date(Date.UTC(2026, 11, 3, 15, 15)).toLocaleString('es-AR', {
      timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'short', timeStyle: 'short',
    }))).toBe('3/12/26, 12:15 p. m.');

    const observed = page.getByText(label).first();
    await expect(observed).toBeVisible();
    // React ya hidrató el párrafo (tiene su fibra): si el texto no coincidía, el error ya se informó.
    await expect.poll(() => observed.evaluate(element => Object.keys(element).some(key => key.startsWith('__reactFiber')))).toBe(true);
    expect(hydrationErrors).toEqual([]);

    // La fecha queda con el texto del servidor: espacios comunes, sin depender del ICU.
    const date = (await observed.textContent())?.match(/\d{1,2}\/\d{1,2}\/\d{2}, \d{1,2}:\d{2}.[ap]\..m\./)?.[0];
    expect(date).toMatch(/^\d{1,2}\/\d{1,2}\/\d{2}, \d{1,2}:\d{2} [ap]\. m\.$/);
  });
}
