import { describe, expect, it, vi } from 'vitest';
import type { DbProductRow } from '@/lib/persistence/product-read-types';
import { mapDbProduct } from '@/lib/persistence/product-read-mapper';

// Paridad con la ficha: las lecturas reales de product-read.ts contra el mismo catálogo en memoria.
const { readClient } = vi.hoisted(() => ({ readClient: vi.fn() }));
vi.mock('@/lib/server/supabase-server', () => ({ getServerSupabaseReadClient: readClient, createServerSupabaseReadClientForFetch: vi.fn() }));
vi.mock('@/lib/catalog/catalog-backend', () => ({ isD1CatalogEnabled: () => false, getD1CatalogReader: async () => null }));

import { readCanonicalProductIdForProductId, readProductDetailByIdFromDatabase } from '@/lib/persistence/product-read';
import { getAvailableComparableStorePrices } from '@/lib/price-utils';
import { decideProductPageIndexing } from './product-indexing';
import { readSitemapProductDecisions } from './sitemap-indexability';

type Clause = { op: 'eq' | 'in' | 'like'; column: string; value: unknown };
type Order = { column: string; ascending: boolean };
function catalog(rows: DbProductRow[]) {
  return { from: () => {
    const clauses: Clause[] = [], orders: Order[] = []; let limit = 1000;
    const matches = (item: DbProductRow) => clauses.every(({ op, column, value }) => {
      const field = item[column as keyof DbProductRow] as string | null;
      if (op === 'eq') return field === value;
      if (op === 'in') return (value as string[]).includes(field as string);
      return typeof field === 'string' && field.startsWith(String(value).replace(/%$/, ''));
    });
    const result = () => {
      const data = rows.filter(matches).sort((first, second) => {
        for (const { column, ascending } of orders) {
          const a = String(first[column as keyof DbProductRow]), b = String(second[column as keyof DbProductRow]);
          if (a !== b) return (a < b ? -1 : 1) * (ascending ? 1 : -1);
        }
        return 0;
      }).slice(0, limit);
      return { data, error: null };
    };
    const builder = {
      select: () => builder,
      eq: (column: string, value: unknown) => { clauses.push({ op: 'eq', column, value }); return builder; },
      in: (column: string, value: unknown) => { clauses.push({ op: 'in', column, value }); return builder; },
      like: (column: string, value: unknown) => { clauses.push({ op: 'like', column, value }); return builder; },
      order: (column: string, options?: { ascending?: boolean }) => { orders.push({ column, ascending: options?.ascending ?? true }); return builder; },
      limit: (value: number) => { limit = value; return builder; },
      maybeSingle: async () => ({ data: result().data[0] ?? null, error: null }),
      abortSignal: async () => result(),
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject),
    };
    return builder;
  } };
}

const observedAt = new Date(Date.now() - 3_600_000).toISOString();
const offer = (store: string, slug: string, stock = 'in-stock') => ({ store_id: store, url: `https://${store}.example/producto/${slug}`,
  price: 90_000, original_price: null, stock, installment_count: null, installment_amount: null, last_updated: observedAt });
function row(id: string, name: string, category: string, key: string | null, offers: ReturnType<typeof offer>[], updatedAt = '2026-12-01T00:00:00Z', specs: Record<string, string> = {}): DbProductRow {
  return { id, name, category, brand: 'Marca', model: name, description: null, image: null, normalized_title: null,
    canonical_product_key: key, family_key: null, variant_key: null, refresh_priority: null, last_scraped_at: observedAt,
    last_normalized_at: null, specs, lowest_price: 90_000, highest_price: 90_000, average_price: 90_000,
    created_at: '2026-11-01T00:00:00Z', updated_at: updatedAt, product_prices: offers };
}

async function pageDecision(id: string): Promise<string> {
  // Igual que generateMetadata + el render de src/app/product/[id]/page.tsx.
  const product = await readProductDetailByIdFromDatabase(id);
  if (!product) return 'not-found';
  const canonical = product.canonicalProductKey ? await readCanonicalProductIdForProductId(id) : null;
  if (canonical && canonical !== id) return 'redirect';
  const decision = decideProductPageIndexing({ product, resolvedCanonicalId: canonical ?? id,
    comparableStoreCount: getAvailableComparableStorePrices(product.prices, product).length });
  return decision.status === 'index' ? 'index' : decision.status === 'noindex' ? 'noindex' : 'not-found';
}

describe('el sitemap decide igual que la ficha', () => {
  it('periféricos, RAM con clave recalculada, redirecciones, ofertas finas y filas hermanas', async () => {
    const kb = 'Teclado Mecanico Logitech G413 SE Black', kbSlug = 'teclado-mecanico-logitech-g413-se-black';
    const ramName = 'Memoria Kingston Fury Beast DDR4 16GB 3200MHz CL16 Black';
    const ramSpecs = { SKU: 'KF432C16BB/16' };
    const ramKey = mapDbProduct(row('x', ramName, 'memoria-ram', 'legacy-ram', [], undefined, ramSpecs)).canonicalProductKey!;
    expect(ramKey).not.toBe('legacy-ram');
    const ramSlug = 'memoria-kingston-fury-beast-ddr4-16gb-3200mhz-cl16-black';
    const gpuName = 'Placa de Video MSI GeForce RTX 4060 Ventus 2X Black 8GB OC';
    const gpuKey = mapDbProduct(row('x', gpuName, 'tarjetas-graficas', 'legacy-gpu', [])).canonicalProductKey!;
    expect(gpuKey).not.toBe('legacy-gpu');
    const gpuSlug = 'placa-de-video-msi-geforce-rtx-4060-ventus-2x-black-8gb-oc';
    const rows = [
      row('agrupado-kb-viejo', kb, 'perifericos', 'perifericos::g413', [offer('tienda-a', kbSlug), offer('tienda-b', kbSlug)], '2026-11-01T00:00:00Z'),
      row('agrupado-kb', kb, 'perifericos', 'perifericos::g413', [offer('tienda-a', kbSlug), offer('tienda-c', kbSlug)], '2026-12-02T00:00:00Z'),
      row('agrupado-fino', 'Mouse Redragon M711 Cobra', 'perifericos', 'perifericos::m711', [offer('tienda-a', 'mouse-redragon-m711-cobra'),
        offer('tienda-b', 'mouse-redragon-m711-cobra', 'out-of-stock')]),
      row('agrupado-suma', 'Auricular HyperX Cloud II Red', 'perifericos', 'perifericos::cloud2', [offer('tienda-a', 'auricular-hyperx-cloud-ii-red')]),
      row('cg-77', 'Auricular HyperX Cloud II Red', 'perifericos', 'perifericos::cloud2', [offer('tienda-b', 'auricular-hyperx-cloud-ii-red')]),
      row('agrupado-ram', ramName, 'memoria-ram', 'legacy-ram', [offer('tienda-a', ramSlug)], '2026-12-01T00:00:00Z', ramSpecs),
      row('cg-ram', ramName, 'memoria-ram', ramKey, [offer('tienda-b', ramSlug)], '2026-11-20T00:00:00Z', ramSpecs),
      // La fila base guarda una clave vieja; la hermana tiene la clave que la ficha recalcula al leer.
      row('agrupado-gpu', gpuName, 'tarjetas-graficas', 'legacy-gpu', [offer('tienda-a', gpuSlug)]),
      row('cg-gpu', gpuName, 'tarjetas-graficas', gpuKey, [offer('tienda-b', gpuSlug)], '2026-11-20T00:00:00Z'),
      row('agrupado-sin-clave', 'Gabinete Sentey Optimus Black', 'gabinetes', null, [offer('tienda-a', 'gabinete-sentey-optimus-black'),
        offer('tienda-b', 'gabinete-sentey-optimus-black')]),
    ];
    readClient.mockReturnValue(catalog(rows));
    const ids = ['agrupado-kb-viejo', 'agrupado-kb', 'agrupado-fino', 'agrupado-suma', 'agrupado-ram', 'agrupado-gpu', 'agrupado-sin-clave', 'agrupado-no-existe'];
    const expected = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await pageDecision(id)])));
    const actual = Object.fromEntries(await readSitemapProductDecisions(catalog(rows) as never, ids, AbortSignal.timeout(1000)));
    expect(actual).toEqual(expected);
    // Fijado para que el caso cubra las cuatro salidas y la clave recalculada (agrupado-gpu suma la fila hermana).
    expect(expected).toEqual({ 'agrupado-kb-viejo': 'redirect', 'agrupado-kb': 'index', 'agrupado-fino': 'noindex',
      'agrupado-suma': 'index', 'agrupado-ram': 'noindex', 'agrupado-gpu': 'index', 'agrupado-sin-clave': 'index',
      'agrupado-no-existe': 'not-found' });
  });
});
