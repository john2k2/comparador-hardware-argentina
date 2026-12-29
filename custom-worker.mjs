import offersTemplate from './public/__public-documents/ofertas.json';
import handler from './.open-next/worker.js';
import { observeCatalogSchedule, observeHomeSnapshotSchedule, observeSiteMonitorSchedule } from './src/lib/catalog/scheduler.ts';
import { createScanGuard } from './src/lib/server/scan-guard.ts';
import { createPublicDocumentCache } from './src/lib/server/public-document-cache.ts';
import { handleMeasurementEdgeRead } from './src/lib/measurement/edge-read.ts';
import { handleObservedHomeRead } from './src/lib/home/edge-read.ts';
import { handleAuthSessionEdge } from './src/lib/server/auth-session-edge.ts';
import { handlePublicRedirectEdge } from './src/lib/seo/public-redirects.ts';
import { observePriceAlerts } from './src/lib/alerts/notifier.ts';

// Conservar el transporte nativo: Next adapta el global durante peticiones HTTP.
const scheduledFetch = globalThis.fetch.bind(globalThis);
const SITE_MONITOR_CRON = '*/15 * * * *';
const publicFetch = createPublicDocumentCache(
  (request, env, context) => handler.fetch(request, env, context),
  undefined, scheduledFetch, offersTemplate,
);

const worker = {
  ...handler,
  fetch: createScanGuard(async (request, env, context) => {
    // Ofertas no usa sesión, portada ni mediciones. Mantener la protección
    // de rutas y delegar la validación del host y método en publicFetch.
    if (new URL(request.url).pathname === '/ofertas') return publicFetch(request, env, context);
    // Antes que Next: con barra final (`/about/`) Next hacía dos saltos; acá es uno solo.
    const legacyRedirect = handlePublicRedirectEdge(request);
    if (legacyRedirect) return legacyRedirect;
    const session = await handleAuthSessionEdge(request, env, scheduledFetch);
    if (session) return session;
    const home = await handleObservedHomeRead(request, env, scheduledFetch);
    if (home) return home;
    const measurement = await handleMeasurementEdgeRead(request, env, scheduledFetch);
    return measurement ?? publicFetch(request, env, context);
  }),
  async scheduled(event, env) {
    // Cada 15 minutos sólo el monitor del sitio (wrangler.jsonc); el resto corre a la hora y 11.
    if (event?.cron === SITE_MONITOR_CRON) {
      await observeSiteMonitorSchedule(env, scheduledFetch);
      return;
    }
    // Independientes: una falla del catálogo no impide refrescar Eneba y la portada, ni al revés.
    const results = await Promise.allSettled([
      observeCatalogSchedule(env, scheduledFetch),
      observeHomeSnapshotSchedule(env, scheduledFetch),
      // Alertas de precio: después del barrido, con los precios ya actualizados.
      observePriceAlerts(env, scheduledFetch),
    ]);
    const failed = results.find((result) => result.status === 'rejected');
    if (failed) throw failed.reason;
  },
};

export default worker;

export * from './.open-next/worker.js';
