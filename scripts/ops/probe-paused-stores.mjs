// Sonda de solo lectura: ¿las tiendas pausadas vuelven a responder?
// Sin DB ni persistencia. Corre el scraper de búsqueda de main contra cada tienda con unas consultas
// fijas y anota estado HTTP por host, cantidad de productos y si traen precio.
import { build } from 'esbuild';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const STORES = (process.env.PROBE_STORES || 'wiztech,37bytes').split(',');
// La búsqueda real siempre pasa la categoría; sin ella el registro usa periféricos y filtra todo.
const CATEGORY = { 'rtx 5060': 'tarjetas-graficas', 'ryzen 5 7600': 'procesadores', 'memoria ddr4 16gb': 'memoria-ram' };
const QUERIES = Object.keys(CATEGORY);
const out = resolve(process.argv[2] ?? 'tmp/probe-paused-stores.json');
for (const key of Object.keys(process.env)) if (/SECRET|TOKEN|SERVICE_ROLE|SUPABASE/.test(key)) delete process.env[key];
process.env.LOG_LEVEL = 'silent';
process.env.DISABLE_INTERNAL_BACKGROUND_REFRESH = '1';

const bundle = await build({
  stdin: { contents: "export { getStoreScraper, FRAMEWORK_SCRAPERS } from './src/lib/scrapers/scraper-registry'; export { listingReference } from './src/lib/scrapers/listing-reference';", resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', write: false, packages: 'external',
  alias: { '@': resolve('src') },
  plugins: [{ name: 'server-only', setup(b) {
    b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'empty', namespace: 'probe' }));
    b.onLoad({ filter: /.*/, namespace: 'probe' }, () => ({ contents: '' }));
    // Node ESM exige la extensión en los subpaths de next.
    b.onResolve({ filter: /^next\/[a-z/]+$/ }, args => ({ path: `${args.path}.js`, external: true }));
  } }],
});
const file = resolve('tmp/probe-reader.mjs');
await writeFile(file, bundle.outputFiles[0].text);
const { getStoreScraper, FRAMEWORK_SCRAPERS, listingReference } = await import(file);

let current = null;
const nativeFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  try {
    const res = await nativeFetch(input, init);
    const entry = { host: url.hostname, path: (url.pathname + url.search).slice(0, 100), status: res.status };
    current?.http.push(entry);
    // Pista para un parser roto: tamaño, título y clases frecuentes de la respuesta.
    res.clone().text().then(body => {
      entry.bytes = body.length;
      entry.title = (body.match(/<title[^>]*>([^<]*)/i)?.[1] ?? '').trim().slice(0, 80);
      const classes = new Map();
      for (const match of body.matchAll(/class="([^"]+)"/g)) {
        for (const name of match[1].split(' ')) {
          if (/prod|item|card|price|precio/i.test(name)) classes.set(name, (classes.get(name) ?? 0) + 1);
        }
      }
      // Muestra cruda de la primera tarjeta (o del JSON) para corregir selectores.
      const at = body.search(/class="[^"]*\bproduct\b/);
      entry.snippet = (at >= 0 ? body.slice(at, at + 1800) : body.trimStart().startsWith('{') ? body.slice(0, 1500) : '').replace(/\s+/g, ' ');
      entry.classes = [...classes].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([name, count]) => `${name}:${count}`).join(' ');
    }).catch(() => {});
    return res;
  } catch (error) {
    current?.http.push({ host: url.hostname, path: url.pathname.slice(0, 80), status: 'error', message: String(error?.cause?.code ?? error?.message ?? error).slice(0, 120) });
    throw error;
  }
};

const report = [];
for (const storeId of STORES) {
  const direct = getStoreScraper(storeId);
  for (const query of QUERIES) {
    current = { storeId, query, http: [] };
    const started = Date.now();
    let products = [];
    let error = null;
    try {
      const signal = AbortSignal.timeout(45_000);
      if (direct) {
        products = await direct.fn({ query, searchUrl: direct.buildSearchUrl?.(query) ?? query, category: CATEGORY[query], signal });
      } else {
        const results = await Promise.all(FRAMEWORK_SCRAPERS.map(fw => fw.fn({ query, searchUrl: query, category: CATEGORY[query], selectedStoreIds: new Set([storeId]), signal }).catch(() => [])));
        products = results.flat();
      }
    } catch (e) { error = String(e?.message ?? e).slice(0, 200); }
    const mine = products.filter(p => !p.storeId || p.storeId === storeId || p.store === storeId);
    const priced = mine.filter(p => Number(p.lowestPrice ?? p.prices?.[0]?.price) > 0);
    const row = { ...current, ms: Date.now() - started, products: mine.length, priced: priced.length, sample: priced.slice(0, 3).map(p => ({ title: String(p.name).slice(0, 80), price: p.lowestPrice, url: p.prices?.[0]?.url, stock: p.prices?.[0]?.stock, ref: listingReference(storeId, p.prices?.[0]?.url ?? '') })), error };
    report.push(row);
    const codes = row.http.map(h => h.status).join(',');
    console.log(`${storeId.padEnd(14)} ${query.padEnd(20)} productos=${row.products} con_precio=${row.priced} http=[${codes}] ${error ?? ''}`);
    await new Promise(r => setTimeout(r, 2000));
    for (const h of row.http) console.log(`    ${h.status} ${h.host}${h.path} ${h.bytes ?? ''}b «${h.title ?? ''}» ${h.message ?? ''} ${h.classes ?? ''}`);
    const raw = row.products === 0 ? row.http.find(h => h.status === 200 && h.snippet) : null;
    if (raw && query === QUERIES[0]) console.log(`    MUESTRA ${raw.snippet}`);
    for (const p of row.sample) console.log(`    ✓ ${p.title} $${p.price} stock=${p.stock} ref=${p.ref} ${p.url}`);
    // Ante un bloqueo o error de red no insistir con las demás consultas.
    if (row.products === 0 && row.http.length && row.http.every(h => h.status === 403 || h.status === 'error')) break;
  }
}
await writeFile(out, JSON.stringify(report, null, 2));
