/**
 * User-Agent con el que el comparador lee las tiendas (28/11/2026).
 *
 * Antes cada scraper se presentaba como un Chrome de escritorio. Ahora nos identificamos, como
 * prometimos a las tiendas al pedirles acceso: así pueden reconocernos, habilitarnos o
 * escribirnos. Probado desde la IP del VPS contra una ficha real de las 29 tiendas con ofertas
 * en 24 h: todas devolvieron 200 y la misma página que con el User-Agent de navegador.
 *
 * Es un valor fijo (no deriva de SITE_URL) para que una tienda pueda habilitarlo tal cual.
 */
export const SCRAPER_USER_AGENT = 'Mozilla/5.0 (compatible; ComparadorHardwareBot/1.0; +https://www.comparador-hardware.com.ar/acerca#tiendas)';
