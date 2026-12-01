// Monitor (01/12/2026): la selección de Eneba debe tener precios vigentes. El 30/11 quedó vacía
// horas porque el refresco dependía del cron de GitHub; ahora lo despacha el Worker cada hora.
// Uso: node scripts/monitor/check-eneba-feed.mjs [https://www.comparador-hardware.com.ar]
const base = (process.argv[2] ?? 'https://www.comparador-hardware.com.ar').replace(/\/$/, '');
let result;
try {
  const response = await fetch(`${base}/api/juegos-digitales`, { headers: { 'User-Agent': 'comparador-site-monitor/1.0' }, signal: AbortSignal.timeout(30000) });
  const data = await response.json();
  const offers = Array.isArray(data.offers) ? data.offers.length : 0;
  const fetchedAt = Date.parse(data.fetchedAt ?? '');
  const ageMs = Number.isFinite(fetchedAt) ? Date.now() - fetchedAt : null;
  // La API ya oculta precios vencidos: con ofertas visibles, la página muestra juegos.
  const ok = response.status === 200 && data.status === 'ready' && offers > 0;
  result = { ok, status: response.status, feed: data.status, offers, ageMinutes: ageMs === null ? null : Math.round(ageMs / 60000) };
} catch (error) {
  result = { ok: false, error: String(error?.message ?? error).slice(0, 160) };
}
console.log(JSON.stringify({ check: 'eneba-feed', ...result }));
process.exit(result.ok ? 0 : 1);
