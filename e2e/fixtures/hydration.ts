import { expect, type Locator } from '@playwright/test';

/**
 * Espera a que React hidrate el elemento. Un control que ya viene habilitado en el HTML del servidor
 * no prueba nada: un `select` controlado que cambia antes de la hidratación vuelve a su valor y el
 * cambio se pierde, así que la prueba espera para siempre una navegación o un pedido que nunca llega.
 * React deja sus props en el elemento al hidratarlo.
 */
export async function waitForHydration(element: Locator): Promise<void> {
  await expect.poll(() => element.evaluate(node => Object.keys(node).some(key => key.startsWith('__reactProps$')))).toBe(true);
}
