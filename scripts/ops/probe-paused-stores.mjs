// Sonda de solo lectura: ¿las tiendas pausadas vuelven a responder?
// Sin DB ni persistencia. Corre el scraper de búsqueda de main contra cada tienda con unas consultas
// fijas y anota estado HTTP por host, cantidad de productos y si traen precio.
import { build } from 'esbuild';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const STORES = (process.env.PROBE_STORES || 'hftecnologia,maximus').split(',');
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
      if (url.hostname.endsWith("maximus.com.ar") && body.length > 1000) {
        // Maximus: buscar en la página nueva dónde viajan los productos y qué script llama.
        const near = (needle, width = 700) => { const at = body.indexOf(needle); return at < 0 ? `${needle}: no` : `${needle}: ${body.slice(Math.max(0, at - 150), at + width).replace(/\s+/g, ' ')}`; };
        entry.maxi = [near('id="hidWSId"', 200), near('id="hidWebSiteID"', 200), near('GetItemList4Search', 1500), near('prli_id', 400), near('comp_id', 400)].join('\n      ');
      }
      if (url.hostname.endsWith("maximus.com.ar")) entry.message = `hidWebSiteID=${/hidWebSiteID/.test(body)} set-cookie=${res.headers.has("set-cookie")}`;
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
      // WizTech: los campos crudos de un producto, para ver de dónde sale el stock.
      if (url.hostname.endsWith('wiztech.com.ar')) {
        for (const id of ['1521', '1795']) {
          const at = body.indexOf(`"IdProducto":${id}`);
          if (at >= 0) entry.snippet = (entry.snippet ? entry.snippet + ' || ' : '') + body.slice(Math.max(0, body.lastIndexOf('{', at)), at + 900).replace(/"(Descripcion|ImgSrcCollection)":("[^"]*"|\[[^\]]*\])/g, '"$1":"…"');
        }
      }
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
    const raw = row.products === 0 || ['wiztech', 'xtpc'].includes(storeId) ? row.http.find(h => h.status === 200 && h.snippet) : null;
    if (raw && query === QUERIES[0]) console.log(`    MUESTRA ${raw.snippet}`);
    if (storeId === 'maximus' && query === QUERIES[0]) for (const h of row.http) console.log(`    MAXIMUS ${h.status} ${h.path} ${h.maxi ?? h.snippet ?? ''}`);
    for (const p of row.sample) console.log(`    ✓ ${p.title} $${p.price} stock=${p.stock} ref=${p.ref} ${p.url}`);
    // Ante un bloqueo o error de red no insistir con las demás consultas.
    if (row.products === 0 && row.http.length && row.http.every(h => h.status === 403 || h.status === 'error')) break;
  }
}
await writeFile(out, JSON.stringify(report, null, 2));

// Ofertas vivas con stock para reemplazar piezas de guías (pedido de Calidad del catálogo).
const GUIDE_QUERIES = (process.env.PROBE_GUIDE_QUERIES ?? '')
  .split('|').filter(Boolean).map(pair => pair.split(':'));
const GUIDE_STORES = ['compragamer', 'mexx', 'maximus', 'gamingcity', 'logg', 'xtpc', 'woocommerce'];
current = null;
for (const [query, category] of GUIDE_QUERIES) {
  console.log(`\n=== ${query} (${category})`);
  for (const id of GUIDE_STORES) {
    const scraper = getStoreScraper(id);
    try {
      const found = await scraper.fn({ query, searchUrl: scraper.buildSearchUrl?.(query) ?? query, category, signal: AbortSignal.timeout(45_000) });
      const live = found.flatMap(p => (p.prices ?? []).filter(o => ['in-stock', 'low-stock'].includes(o.stock) && o.price > 0)
        .map(o => ({ name: p.name, store: o.storeId, price: o.price, stock: o.stock, url: o.url })))
        .sort((a, b) => a.price - b.price).slice(0, 8);
      for (const o of live) console.log(`  ${o.store.padEnd(14)} $${String(o.price).padStart(9)} ${o.stock.padEnd(9)} ${o.name.slice(0, 70)} ${o.url}`);
      if (!live.length) console.log(`  ${id.padEnd(14)} sin ofertas con stock (${found.length} resultados)`);
    } catch (error) { console.log(`  ${id.padEnd(14)} error ${String(error?.message ?? error).slice(0, 100)}`); }
    await new Promise(r => setTimeout(r, 1500));
  }
}

// Maximus (08/12/2026): la búsqueda devuelve {"d":"-9"}. Probar qué etiqueta de script acepta hoy.
if (STORES.includes('maximus')) {
  const base = 'https://www.maximus.com.ar';
  const searchUrl = `${base}/Productos/maximus.aspx?/CAT=-1/SCAT=-1/M=-1/BUS=rtx%205060/OR=1/PAGE=1/`;
  const ua = 'Mozilla/5.0 (compatible; ComparadorHardwareBot/1.0; +https://www.comparador-hardware.com.ar/acerca#tiendas)';
  const page = await nativeFetch(searchUrl, { headers: { 'User-Agent': ua, Accept: 'text/html' } });
  const html = await page.text();
  const ws = html.match(/id="hidWebSiteID"\s+value="([^"]+)"/i)?.[1];
  const cookie = (page.headers.getSetCookie?.() ?? []).map(c => c.split(';')[0]).join('; ');
  const base3 = { ws_id: ws, comp_id: 1, prli_id: 17, cust_id: -1, page: 1, cat_id: -1, subcat_id: -1, brand_id: -1, local: 0, search: 'rtx 5060', order: 1, price_min: '', price_max: '', wco_tV: [] };
  const tries = [
    ['web.MAX.GetItemList4Search_v3', base3],
    ['web.MAX.GetItemList4Search_v3_V6', base3],
    ['web.MAX.GetItemDataSearch_IncludingOutOfStock_v3', { prli_id: '17', comp_id: '1', ws_id: ws, search: 'rtx 5060' }],
  ];
  for (const [label, params] of tries) {
    const res = await nativeFetch(`${base}/wfmWebSite2.aspx/wsNRW_Script`, { method: 'POST', headers: {
      'Content-Type': 'application/json; charset=UTF-8', Accept: 'application/json, text/javascript, */*; q=0.01',
      'X-Requested-With': 'XMLHttpRequest', Origin: base, Referer: searchUrl, 'User-Agent': ua, ...(cookie ? { Cookie: cookie } : {}) },
      body: JSON.stringify({ guidWS_Id: ws, strScriptLabel: label, JSonParameters: JSON.stringify(params) }) });
    const text = await res.text();
    console.log(`MAXIMUS-LABEL ${label} ${res.status} ${text.length}b ${text.slice(0, 200).replace(/\s+/g, ' ')}`);
    try {
      const data = JSON.parse(JSON.parse(text).d).data;
      const item = Array.isArray(data?.items) ? data.items[0] : null;
      if (item) console.log(`MAXIMUS-ITEM ${label} keys=${Object.keys(item).join(',')} ejemplo=${JSON.stringify(item).slice(0, 1200)}`);
    } catch { /* no es JSON de items */ }
    await new Promise(r => setTimeout(r, 1500));
  }
  // Pistas de cómo arma la página la llamada de búsqueda.
  for (const needle of ['FetchItemListData(', 'GetItemList4Search_v', 'funScript("web.MAX.GetItemList']) {
    let at = -1; let shown = 0;
    while ((at = html.indexOf(needle, at + 1)) >= 0 && shown < 3) {
      const ctx = html.slice(Math.max(0, at - 300), at + 300).replace(/\s+/g, ' ');
      if (/funScript|PageMethods|JSON\.stringify/.test(ctx)) { console.log(`MAXIMUS-CTX ${needle}: ${ctx}`); shown++; }
    }
  }
}

// WizTech (08/12/2026): la API no informa cantidad en la mayoría. ¿Qué muestra la ficha?
if (STORES.includes('wiztech')) {
  const ua = 'Mozilla/5.0 (compatible; ComparadorHardwareBot/1.0; +https://www.comparador-hardware.com.ar/acerca#tiendas)';
  for (const path of ['catalogo/producto/placa-de-video/1521/zotac-rtx-5060-amp-8gb', 'catalogo/producto/procesador/1795/amd-ryzen-5-7600x3d']) {
    const res = await nativeFetch(`https://wiztech.com.ar/${path}`, { headers: { 'User-Agent': ua, Accept: 'text/html' } });
    const html = await res.text();
    const text = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const hits = [...text.matchAll(/.{0,80}(stock|disponib|consultar|agotad|sin unidades|encargar).{0,80}/gi)].slice(0, 6).map(m => m[0]);
    console.log(`WIZ-PAGE ${res.status} ${html.length}b ${path} :: ${hits.join(' | ') || text.slice(0, 300)}`);
    const scripts = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map(m => m[1]).slice(0, 8);
    console.log(`WIZ-SCRIPTS ${scripts.join(' ')}`);
    await new Promise(r => setTimeout(r, 1500));
  }
  // ¿Qué dice la API sobre los campos de stock en todo el catálogo habilitado?
  const api = await nativeFetch('https://wiztech.com.ar/backend/Controller/ProductosController.php?action=getProductos', { headers: { 'User-Agent': ua, Accept: 'application/json' } });
  const all = (await api.json()).Result ?? [];
  const web = all.filter(p => p.HabilitadoWeb === 1 || p.HabilitadoWeb === true);
  const count = (fn) => web.filter(fn).length;
  console.log(`WIZ-STATS total=${all.length} web=${web.length} cantidadNull=${count(p => p.Cantidad == null)} cantidad>0=${count(p => Number(p.Cantidad) > 0)} cantidad<=0=${count(p => p.Cantidad != null && Number(p.Cantidad) <= 0)} encargar=${count(p => Number(p.Encargar) === 1)} consultar=${count(p => p.Consultar === true)} estado=${JSON.stringify([...new Set(web.map(p => p.Estado))].slice(0, 6))}`);
}

// WizTech es una SPA de Angular: buscar en su bundle cómo muestra la disponibilidad según Cantidad.
if (STORES.includes('wiztech')) {
  const ua = 'Mozilla/5.0 (compatible; ComparadorHardwareBot/1.0; +https://www.comparador-hardware.com.ar/acerca#tiendas)';
  const shell = await (await nativeFetch('https://wiztech.com.ar/', { headers: { 'User-Agent': ua } })).text();
  const main = shell.match(/src="(main\.[^"]+\.js)"/)?.[1];
  if (main) {
    const js = await (await nativeFetch(`https://wiztech.com.ar/${main}`, { headers: { 'User-Agent': ua } })).text();
    let at = -1; let shown = 0;
    while ((at = js.indexOf('Cantidad', at + 1)) >= 0 && shown < 14) {
      const ctx = js.slice(Math.max(0, at - 160), at + 200).replace(/\s+/g, ' ');
      if (/stock|Stock|dispon|Dispon|Encargar|Consultar|agotad|Agotad|>0|> 0|<=0|null/.test(ctx)) { console.log(`WIZ-JS ${ctx}`); shown++; }
    }
    for (const word of ['Sin stock', 'En stock', 'Disponible', 'Consultar', 'Agotado', 'A pedido']) {
      const i = js.indexOf(word);
      if (i >= 0) console.log(`WIZ-TXT ${word}: ${js.slice(Math.max(0, i - 220), i + 120).replace(/\s+/g, ' ')}`);
    }
  }
}

// HF Tecnología (08/12/2026): su sitio ahora es WordPress. ¿Responde como WooCommerce?
if (STORES.includes('hftecnologia')) {
  const ua = 'Mozilla/5.0 (compatible; ComparadorHardwareBot/1.0; +https://www.comparador-hardware.com.ar/acerca#tiendas)';
  for (const path of ['/wp-json/wc/store/v1/products?search=rtx%205060&per_page=3', '/?s=rtx+5060&post_type=product', '/robots.txt']) {
    const res = await nativeFetch(`https://hftecnologia.com.ar${path}`, { headers: { 'User-Agent': ua } });
    const body = await res.text();
    let info = body.slice(0, 300).replace(/\s+/g, ' ');
    if (path.startsWith('/wp-json')) {
      try { const items = JSON.parse(body); info = `items=${items.length} ${items.slice(0, 3).map(p => `${p.name} | ${p.prices?.price} ${p.prices?.currency_code} | stock=${p.is_in_stock} | ${p.permalink}`).join(' || ')}`; } catch { /* no es JSON */ }
    } else if (path.startsWith('/?s=')) {
      const cards = (body.match(/class="[^"]*\bproduct\b[^"]*type-product/g) ?? []).length;
      const at = body.search(/class="[^"]*type-product/);
      info = `tarjetas=${cards} ${at >= 0 ? body.slice(at, at + 1500).replace(/\s+/g, ' ') : ''}`;
    }
    console.log(`HF ${res.status} ${path} ${info}`);
    await new Promise(r => setTimeout(r, 1500));
  }
}
