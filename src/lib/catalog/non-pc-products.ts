import { normalizeIdentityText } from '@/lib/product-identity';

// Productos que no son de PC y no deben aparecer en las categorías de componentes ni en la
// búsqueda (decisión de Jonathan del 08/12/2026: "lo claramente ajeno a una PC").
// Espejo de public.catalog_non_pc_title (migración 20261208140000): las expresiones se copian
// literalmente y non-pc-products.test.ts verifica que estén en la migración.
//
// Evidencia (copia del catálogo del 21/10/2026): consolas y juegos hasta en placas de video
// ("Splatoon 2 Nintendo Switch", "Consola Nintendo Switch 2"), tablets en procesadores, TVs en
// placas de video, relojes inteligentes y servicios ("Armado PC Gamer High End", "No Agregar
// Monitor" a $1). Siguen en periféricos, como ya decidía inferPrimaryComponentCategory:
// impresoras, tintas y tóner, celulares, parlantes, routers y UPS. Los accesorios gamer de consola
// (auriculares, joysticks) y las consolas que son PC (Legion Go, ROG Ally, ROG Xbox Ally, Steam Deck, MSI Claw)
// también siguen.

export const NON_PC_PATTERNS = {
  service: '^(armado|servicio|instalacion|cambio e instalacion|no agregar|garantia extendida|envio|flete|mano de obra)( |$)',
  television: '^(smart ?tv|televisor|tv)( |$)',
  watch: '^(reloj|smartwatch|smart watch|smartband|smart band)( |$)',
  tablet: '^((apple )?ipad|tablet|tableta)( |$)',
  drawingTablet: '^tableta (grafica|digitalizadora|de dibujo)( |$)',
  consoleStart: '^(consola|videojuego|juego|playstation|xbox|nintendo)( |$)',
  consolePlatform: '(^| )(playstation|ps4|ps5|xbox|nintendo)( |$)',
  peripheral: '(^| )(joystick|gamepad|control|controlador|controller|mando|joy con|joycon|auricular|auriculares|headset|volante|teclado|mouse|cable|cargador|soporte|base|adaptador|disco|ssd|memoria|monitor|webcam|microfono|silla|placa|tarjeta)( |$)',
  handheldPc: '(^| )(legion go|rog ally|xbox ally|steam deck|msi claw)( |$)',
} as const;

const compiled = Object.fromEntries(
  Object.entries(NON_PC_PATTERNS).map(([key, source]) => [key, new RegExp(source)]),
) as Record<keyof typeof NON_PC_PATTERNS, RegExp>;

export function isNonPcProductTitle(title: string): boolean {
  const name = normalizeIdentityText(title ?? '');
  if (!name) return false;
  if (compiled.service.test(name) || compiled.television.test(name) || compiled.watch.test(name)) return true;
  if (compiled.tablet.test(name) && !compiled.drawingTablet.test(name)) return true;
  if (compiled.handheldPc.test(name)) return false;
  if (compiled.consoleStart.test(name)) return true;
  return compiled.consolePlatform.test(name) && !compiled.peripheral.test(name);
}
