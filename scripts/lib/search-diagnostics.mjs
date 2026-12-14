// Diagnóstico pasivo del monitor. Nunca registrar parámetros, cabeceras ni cuerpos de respuesta.
export function observeSearch(page, clock = () => performance.now()) {
  const start = clock();
  const elapsed = () => Math.round(clock() - start);
  const active = new Map();
  const slow = [];
  const failures = [];
  const times = { headersMs: null, documentMs: null, domMs: null, resultMs: null, loadMs: null };
  let documentStatus = null;
  let render = null;
  let documentRequest;

  function describe(request, entry) {
    const url = new URL(request.url());
    const type = request.resourceType();
    return {
      type, host: url.hostname, path: url.pathname.slice(0, 120),
      status: entry.status, ms: elapsed() - entry.started,
    };
  }

  page.on('request', request => {
    if (!/^https?:/.test(request.url())) return;
    active.set(request, { started: elapsed(), status: null });
  });
  page.on('response', response => {
    const request = response.request();
    const entry = active.get(request);
    if (entry) entry.status = response.status();
    // Al emitir request todavía puede no existir el frame de la navegación.
    if (request.isNavigationRequest() && response.frame() === page.mainFrame()
      && ![301, 302, 303, 307, 308].includes(response.status())) {
      documentRequest = request;
      documentStatus = response.status();
      times.headersMs = elapsed();
      render = response.headers()['x-comparador-render'] ?? null;
    }
  });
  page.on('requestfinished', request => {
    const entry = active.get(request);
    if (!entry) return;
    active.delete(request);
    if (request === documentRequest) times.documentMs = elapsed();
    const item = describe(request, entry);
    if (item.ms >= 1000 || item.path === '/api/search') {
      slow.push(item);
      slow.sort((a, b) => b.ms - a.ms);
      slow.length = Math.min(slow.length, 5);
    }
  });
  page.on('requestfailed', request => {
    const entry = active.get(request);
    active.delete(request);
    if (entry && failures.length < 5) {
      failures.push({ ...describe(request, entry), reason: request.failure()?.errorText.slice(0, 80) });
    }
  });
  page.once('domcontentloaded', () => { times.domMs = elapsed(); });
  page.once('load', () => { times.loadMs = elapsed(); });
  // La tarjeta puede ser visible antes de load si una imagen externa sigue pendiente.
  void page.locator('#product-grid-start a[href^="/product/"] article').first()
    .waitFor({ state: 'visible', timeout: 65_000 })
    .then(() => { times.resultMs = elapsed(); })
    .catch(() => { /* Sin tarjeta antes de cerrar la página. */ });

  return () => ({
    documentStatus, render, ...times, elapsedMs: elapsed(),
    pendingCount: active.size,
    pending: Array.from(active, ([request, entry]) => describe(request, entry))
      .sort((a, b) => b.ms - a.ms).slice(0, 8),
    slow: [...slow], failures: [...failures],
  });
}
