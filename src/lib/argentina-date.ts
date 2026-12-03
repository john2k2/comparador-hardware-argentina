// Fecha y hora de Argentina con un texto fijo: «3/12/26, 12:15 p. m.».
//
// Los componentes que se renderizan en el servidor y se hidratan no pueden usar
// toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }): el texto depende de la
// versión de ICU/CLDR. Node 24 (CLDR 48) escribe «p. m.» con espacio común y Chromium 147
// (CLDR 47) con espacio duro (U+00A0); React descartaba el HTML del servidor en fichas y guías
// (error #418, 03/12/2026). Del ICU sólo tomamos los números en la zona de Argentina; los
// separadores y «a. m.»/«p. m.» los escribimos acá, iguales en cualquier navegador.
const ARGENTINA_NUMBERS = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Argentina/Buenos_Aires',
  year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
});

export function formatArgentinaDateTime(value: Date | string | number): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'fecha no disponible';
  const parts: Partial<Record<Intl.DateTimeFormatPartTypes, number>> = {};
  for (const part of ARGENTINA_NUMBERS.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  const { day = 0, month = 0, year = 0, minute = 0 } = parts;
  // % 24: algunos motores devuelven «24» a medianoche aun con h23.
  const hour = (parts.hour ?? 0) % 24;
  const time = `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'a. m.' : 'p. m.'}`;
  return `${day}/${month}/${String(year % 100).padStart(2, '0')}, ${time}`;
}
