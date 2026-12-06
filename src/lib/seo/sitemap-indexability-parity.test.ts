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

type Clause = { op: 'eq' | 'in' | 'like' | 'is'; column: string; value: unknown };
type Order = { column: string; ascending: boolean; nullsFirst: boolean };

/**
 * Proyecta una fila como PostgREST según el `select`: columnas de primer nivel y `relación (columnas)`;
 * `*` trae todo. Una columna que la fila no tiene es un error, como en la base.
 */
function project(select: string, item: Record<string, unknown>): Record<string, unknown> {
  const fields: string[] = []; let depth = 0, current = '';
  for (const char of select) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (char === ',' && depth === 0) { fields.push(current.trim()); current = ''; } else current += char;
  }
  if (current.trim()) fields.push(current.trim());
  const projected: Record<string, unknown> = {};
  for (const field of fields) {
    if (field === '*') return { ...item };
    const nested = field.match(/^(\w+)\s*\(([\s\S]*)\)$/);
    const column = nested ? nested[1] : field;
    if (!(column in item)) throw new Error(`columna inexistente en el select: ${column}`);
    const value = item[column];
    projected[column] = nested && Array.isArray(value)
      ? value.map((child) => project(nested[2], child as Record<string, unknown>)) : value;
  }
  return projected;
}

function catalog(rows: DbProductRow[]) {
  return { from: () => {
    const clauses: Clause[] = [], orders: Order[] = []; let limit = 1000, columns = '*';
    const matches = (item: DbProductRow) => clauses.every(({ op, column, value }) => {
      const field = item[column as keyof DbProductRow] as string | null;
      if (op === 'eq') return field === value;
      if (op === 'is') return (field ?? null) === value;
      if (op === 'in') return (value as string[]).includes(field as string);
      return typeof field === 'string' && field.startsWith(String(value).replace(/%$/, ''));
    });
    const result = () => {
      const data = rows.filter(matches).sort((first, second) => {
        for (const { column, ascending, nullsFirst } of orders) {
          const rawA = first[column as keyof DbProductRow], rawB = second[column as keyof DbProductRow];
          // Como PostgreSQL: los nulos van al principio o al final según nullsFirst, sin importar el sentido.
          if ((rawA == null) !== (rawB == null)) return (rawA == null) === nullsFirst ? -1 : 1;
          if (rawA == null) continue;
          if (typeof rawA === 'number' && typeof rawB === 'number') { if (rawA !== rawB) return (rawA - rawB) * (ascending ? 1 : -1); continue; }
          const a = String(rawA), b = String(rawB);
          if (a !== b) return (a < b ? -1 : 1) * (ascending ? 1 : -1);
        }
        return 0;
      }).slice(0, limit).map((item) => project(columns, item as unknown as Record<string, unknown>));
      return { data, error: null };
    };
    const builder = {
      select: (selected: string) => { columns = selected; return builder; },
      eq: (column: string, value: unknown) => { clauses.push({ op: 'eq', column, value }); return builder; },
      in: (column: string, value: unknown) => { clauses.push({ op: 'in', column, value }); return builder; },
      like: (column: string, value: unknown) => { clauses.push({ op: 'like', column, value }); return builder; },
      is: (column: string, value: unknown) => { clauses.push({ op: 'is', column, value }); return builder; },
      order: (column: string, options?: { ascending?: boolean; nullsFirst?: boolean }) => {
        const ascending = options?.ascending ?? true;
        orders.push({ column, ascending, nullsFirst: options?.nullsFirst ?? !ascending }); return builder;
      },
      limit: (value: number) => { limit = value; return builder; },
      maybeSingle: async () => ({ data: result().data[0] ?? null, error: null }),
      abortSignal: async () => result(),
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject),
    };
    return builder;
  } };
}

const observedAt = new Date(Date.now() - 3_600_000).toISOString();
// Todas las columnas de product_prices (migraciones), para que un `select` recortado de verdad saque algo.
const offer = (store: string, slug: string, stock = 'in-stock', extra: Record<string, unknown> = {}) => ({
  id: `${store}-${slug}`, store_id: store, url: `https://${store}.example/producto/${slug}`, price: 90_000, original_price: null,
  stock, installment_count: null, installment_amount: null, last_updated: observedAt, created_at: '2026-11-01T00:00:00Z',
  updated_at: observedAt, identity_review: null, state_signature: 'firma', source_identity: null, price_condition: null, ...extra });
function row(id: string, name: string, category: string, key: string | null, offers: ReturnType<typeof offer>[], updatedAt = '2026-12-01T00:00:00Z', specs: Record<string, string> = {},
  order: { createdAt?: string; redirectTo?: string } = {}): DbProductRow {
  return { id, name, category, brand: 'Marca', model: name, description: `Descripción de ${name}`, image: `https://img.example/${id}.jpg`,
    normalized_title: null, canonical_product_key: key, family_key: null, variant_key: null, refresh_priority: null, last_scraped_at: observedAt,
    last_normalized_at: null, specs, lowest_price: 90_000, highest_price: 90_000, average_price: 90_000,
    created_at: order.createdAt ?? '2026-11-01T00:00:00Z', updated_at: updatedAt, canonical_redirect_id: order.redirectTo ?? null,
    product_prices: offers.map((item) => ({ ...item, product_id: id })) };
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
      // Cada grupo de abajo depende de una columna de las filas hermanas: sin ella, la decisión cambia.
      // identity_review: un dictamen ilegible deja la oferta en revisión (no suma tienda).
      row('agrupado-revision', 'Mouse Logitech G502 Hero', 'perifericos', 'perifericos::g502', [offer('tienda-a', 'mouse-logitech-g502-hero')]),
      row('cg-revision', 'Mouse Logitech G502 Hero', 'perifericos', 'perifericos::g502', [offer('tienda-b', 'mouse-logitech-g502-hero', 'in-stock',
        { identity_review: { roto: true } })]),
      // source_identity: la fuente dice que sólo se vende en combo.
      row('agrupado-combo', 'Teclado Redragon Kumara K552', 'perifericos', 'perifericos::k552', [offer('tienda-a', 'teclado-redragon-kumara-k552')]),
      row('cg-combo', 'Teclado Redragon Kumara K552', 'perifericos', 'perifericos::k552', [offer('tienda-b', 'teclado-redragon-kumara-k552', 'in-stock',
        { source_identity: { listingRef: 'tienda-b:teclado-redragon-kumara-k552', title: 'Teclado Redragon Kumara K552', purchaseRestriction: 'combo-only' } })]),
      // last_updated: la misma publicación vista sin stock hace dos días y con stock hace una hora; gana la más nueva.
      row('agrupado-fresca', 'Auricular Logitech G435', 'perifericos', 'perifericos::g435', [offer('tienda-a', 'auricular-logitech-g435'),
        offer('tienda-b', 'auricular-logitech-g435', 'out-of-stock', { last_updated: new Date(Date.now() - 172_800_000).toISOString() })]),
      row('cg-fresca', 'Auricular Logitech G435', 'perifericos', 'perifericos::g435', [offer('tienda-b', 'auricular-logitech-g435')]),
      // url: una dirección que no es una publicación de la tienda no cuenta como oferta comparable.
      row('agrupado-url', 'Mousepad HyperX Fury S', 'perifericos', 'perifericos::fury-s', [offer('tienda-a', 'mousepad-hyperx-fury-s')]),
      row('cg-url', 'Mousepad HyperX Fury S', 'perifericos', 'perifericos::fury-s', [offer('tienda-b', 'mousepad-hyperx-fury-s', 'in-stock',
        { url: 'mousepad-hyperx-fury-s' })]),
      // Sin rank, entre dos agrupados de la misma variante gana la más vieja (created_at), aunque la otra se haya escrito
      // después: updated_at ya no decide, porque cambiaba con cada barrido.
      row('agrupado-webcam-a', 'Webcam Logitech C920', 'perifericos', 'perifericos::c920', [offer('tienda-a', 'webcam-logitech-c920'),
        offer('tienda-b', 'webcam-logitech-c920')], '2026-11-01T00:00:00Z', {}, { createdAt: '2026-10-01T00:00:00Z' }),
      row('agrupado-webcam-b', 'Webcam Logitech C920', 'perifericos', 'perifericos::c920', [offer('tienda-a', 'webcam-logitech-c920'),
        offer('tienda-c', 'webcam-logitech-c920')], '2026-12-02T00:00:00Z', {}, { createdAt: '2026-10-15T00:00:00Z' }),
      // Misma clave: la más vieja redirige (canonical_redirect_id) a la ganadora elegida por la migración, que
      // gana aunque sea más nueva; la tercera, sin redirección, también va a la ganadora.
      row('agrupado-hub-viejo', 'Hub USB Ugreen 4 puertos', 'perifericos', 'perifericos::ugreen-hub', [offer('tienda-a', 'hub-ugreen'),
        offer('tienda-b', 'hub-ugreen')], '2026-12-03T00:00:00Z', {}, { createdAt: '2026-08-01T00:00:00Z', redirectTo: 'agrupado-hub-ganadora' }),
      row('agrupado-hub-ganadora', 'Hub USB Ugreen 4 puertos', 'perifericos', 'perifericos::ugreen-hub', [offer('tienda-a', 'hub-ugreen'),
        offer('tienda-c', 'hub-ugreen')], '2026-11-02T00:00:00Z', {}, { createdAt: '2026-09-01T00:00:00Z' }),
      row('agrupado-hub-otra', 'Hub USB Ugreen 4 puertos', 'perifericos', 'perifericos::ugreen-hub', [offer('tienda-b', 'hub-ugreen'),
        offer('tienda-c', 'hub-ugreen')], '2026-12-04T00:00:00Z', {}, { createdAt: '2026-10-01T00:00:00Z' }),
      // Mismo nombre, otra clave guardada (vieja): la perdedora redirige y su tienda se suma a la ganadora, que
      // con una sola tienda propia queda indexable gracias a esa suma.
      row('agrupado-ssd-ganadora', 'Disco SSD Kingston NV3 1TB', 'almacenamiento', 'almacenamiento::nv3-1tb', [offer('tienda-a', 'ssd-nv3-1tb')]),
      row('agrupado-ssd-perdedora', 'Disco SSD Kingston NV3 1TB', 'almacenamiento', 'perifericos::generic:na:other:1tb', [offer('tienda-b', 'ssd-nv3-1tb')],
        '2026-12-01T00:00:00Z', {}, { redirectTo: 'agrupado-ssd-ganadora' }),
      // Destino inexistente: sin 308, pero la duplicada no se indexa sola aunque tenga dos tiendas.
      row('agrupado-huerfana', 'Mouse Razer Viper Mini', 'perifericos', 'perifericos::viper-mini', [offer('tienda-a', 'viper-mini'),
        offer('tienda-b', 'viper-mini')], '2026-12-01T00:00:00Z', {}, { redirectTo: 'agrupado-borrada' }),
    ];
    readClient.mockReturnValue(catalog(rows));
    const ids = ['agrupado-kb-viejo', 'agrupado-kb', 'agrupado-fino', 'agrupado-suma', 'agrupado-ram', 'agrupado-gpu', 'agrupado-sin-clave', 'agrupado-no-existe',
      'agrupado-revision', 'agrupado-combo', 'agrupado-fresca', 'agrupado-url', 'agrupado-webcam-a', 'agrupado-webcam-b',
      'agrupado-hub-viejo', 'agrupado-hub-ganadora', 'agrupado-hub-otra', 'agrupado-ssd-ganadora', 'agrupado-ssd-perdedora', 'agrupado-huerfana'];
    const expected = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await pageDecision(id)])));
    const actual = Object.fromEntries(await readSitemapProductDecisions(catalog(rows) as never, ids, AbortSignal.timeout(1000)));
    expect(actual).toEqual(expected);
    // Fijado para que el caso cubra las cuatro salidas y la clave recalculada (agrupado-gpu suma la fila hermana).
    expect(expected).toEqual({ 'agrupado-kb-viejo': 'redirect', 'agrupado-kb': 'index', 'agrupado-fino': 'noindex',
      'agrupado-suma': 'index', 'agrupado-ram': 'noindex', 'agrupado-gpu': 'index', 'agrupado-sin-clave': 'index',
      'agrupado-no-existe': 'not-found', 'agrupado-revision': 'noindex', 'agrupado-combo': 'noindex', 'agrupado-fresca': 'index',
      'agrupado-url': 'noindex', 'agrupado-webcam-a': 'index', 'agrupado-webcam-b': 'redirect',
      'agrupado-hub-viejo': 'redirect', 'agrupado-hub-ganadora': 'index', 'agrupado-hub-otra': 'redirect',
      'agrupado-ssd-ganadora': 'index', 'agrupado-ssd-perdedora': 'redirect', 'agrupado-huerfana': 'noindex' });
  });
});
