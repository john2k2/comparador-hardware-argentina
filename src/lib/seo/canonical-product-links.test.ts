import { afterEach, describe, expect, it, vi } from 'vitest';

const { readCanonical, stable } = vi.hoisted(() => ({ readCanonical: vi.fn(), stable: vi.fn(() => false) }));
vi.mock('@/lib/persistence/product-read', () => ({ readCanonicalProductIdForProductId: readCanonical }));
vi.mock('@/lib/server/runtime-flags', () => ({ isStableRuntimeMode: stable }));

import { resolveCanonicalProductIds } from './canonical-product-links';

afterEach(() => { vi.resetAllMocks(); stable.mockReturnValue(false); });

describe('enlaces editoriales a la ficha canónica', () => {
  it('cambia sólo los ids que la ficha redirige y consulta cada id una vez', async () => {
    // Casos medidos el 03/12/2026: cg-10535 y maximus-19491-… redirigen con 308 a su agrupado.
    readCanonical.mockImplementation(async (id: string) => ({
      'cg-10535': 'agrupado-motherboards-asrock-am4-b550m-m53xw3',
      'maximus-19491-motherboard-msi-b650m-gaming-wifi-am5': 'agrupado-motherboards-msi-gaming-am5-b650m-12gj446',
      'agrupado-procesadores-combo-amd-ryzen-5-5500-am4-18sztmy': 'agrupado-procesadores-combo-amd-ryzen-5-5500-am4-18sztmy',
    } as Record<string, string>)[id] ?? null);
    const ids = ['cg-10535', 'cg-10535', 'maximus-19491-motherboard-msi-b650m-gaming-wifi-am5',
      'agrupado-procesadores-combo-amd-ryzen-5-5500-am4-18sztmy', 'netgaming-api-264135', undefined, null, ''];
    await expect(resolveCanonicalProductIds(ids)).resolves.toEqual({
      'cg-10535': 'agrupado-motherboards-asrock-am4-b550m-m53xw3',
      'maximus-19491-motherboard-msi-b650m-gaming-wifi-am5': 'agrupado-motherboards-msi-gaming-am5-b650m-12gj446',
    });
    expect(readCanonical).toHaveBeenCalledTimes(4);
  });

  it('una lectura que falla o tarda deja el enlace como estaba', async () => {
    readCanonical.mockImplementation((id: string) => id === 'falla'
      ? Promise.reject(new Error('db down'))
      : new Promise((resolve) => setTimeout(() => resolve('agrupado-tarde'), 200)));
    await expect(resolveCanonicalProductIds(['falla', 'lenta'], 20)).resolves.toEqual({});
  });

  it('en modo estable (E2E) no consulta la base', async () => {
    stable.mockReturnValue(true);
    await expect(resolveCanonicalProductIds(['cg-10535'])).resolves.toEqual({});
    expect(readCanonical).not.toHaveBeenCalled();
  });
});
