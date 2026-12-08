# AGENTS.md — Comparador de Hardware Argentina

> Fuente de verdad para agentes de código. Si no sabés nada del proyecto, empezá acá.

## Resumen

Plataforma web para comparar precios de hardware entre ~20+ tiendas argentinas. Pixel-art retro (fuentes pixeladas, sin border-radius, parallax día/noche).

- **Scraping multi-fuente**: directo (Cheerio/fetch), WooCommerce, TiendaNube, PrestaShop, Qloud, Foxtienda.
- **Supabase** (PostgreSQL): catálogo, historial de precios, favoritos, alertas.
- **Auth**: Supabase Auth (Google OAuth + email/password).
- **SEO-first**: sitemaps dinámicos, Schema.org, OpenGraph.

## Stack

| Capa | Tecnología |
|------|-----------|
| Framework | Next.js 16 (App Router) |
| UI | React 19 |
| Lenguaje | TypeScript 5.9 (strict) |
| Estilos | Tailwind CSS v4 |
| DB | Supabase (PostgreSQL) |
| Scraping | fetch + cheerio |
| Testing | Vitest 4 (unit), Playwright 1.59 (e2e) |
| Lint | ESLint 9 + eslint-config-next |
| Deploy | Cloudflare Workers (OpenNext) |
| Scheduler | GitHub Actions |

Requisitos: Node.js 20+, npm 10+.

## Comandos esenciales

```bash
npm install          # Instalación
npm run dev          # Dev server
npm run build        # Build prod
npm run start        # Servir build
npm run lint         # ESLint (ignora e2e/ por config)
npm test             # Unit tests (Vitest, una vez)
npm run test:watch   # Unit tests (watch)
npm run test:e2e     # E2E tests (Playwright)
```

**Levantar local**: copiar `.env.example` → `.env.local` y completar al menos `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

## Estructura clave

```
src/
  app/                 # Next.js App Router
    api/               # Route Handlers (REST API)
    admin/             # Panel admin
    auth/              # Login / OAuth callback
    search/            # Búsqueda
    product/[id]/      # Detalle
    comparativa/       # Comparativas SEO
    guia/              # Guías PC Gamer SEO
  components/          # React components
  lib/                 # Lógica de negocio
    scrapers/          # Scraping por tienda
    search/            # Búsqueda, ranking, dedupe
    persistence/       # Lectura/escritura Supabase
    catalog/           # Categorías y metadatos
    cache/             # Cache server/client
    server/            # Auth admin, rate limiting, background refresh
    seo/               # Metadata, sitemaps, FAQ schema
    ai/                # Normalización de títulos (heurística local)
supabase/migrations/   # SQL ordenados por timestamp
e2e/                   # Tests E2E (Page Object Model)
public/                # Assets estáticos
```

**Alias**: `@/` → `src/` (tsconfig.json, vitest.config.ts).

## Convenciones

- **Comentarios/docs**: español. **Código** (variables, funciones, tipos): inglés. **UI**: español (argentino).
- Server Components por defecto. `'use client'` solo para hooks, eventos DOM, localStorage.
- Tailwind v4 con `@theme` en `globals.css`. **Sin border-radius** (`--radius-*: 0px`).
- Fuente pixel: `Press_Start_2P` (clase `font-pixel`).
- API routes delegan a handlers en `lib/` (ej: `search/route.ts` → `lib/search/search-route-handler.ts`).
- Scrapers devuelven `ScraperResult<T>` con `ok()` / `fail()`.
- Logger: `src/lib/logger.ts` (no `console.log`). Niveles: debug, info, warn, error, silent.

## Delegación de agentes para desarrollo

- La tarea principal usa el modelo elegido por quien inicia la tarea. Para trabajo complejo, el coordinador debe conservar las decisiones de arquitectura, seguridad y verificación final.
- Los subagentes por defecto usan `gpt-5.6-luna` con razonamiento `high`, definidos en `.codex/`. Se usan solo cuando el trabajo es repetitivo o intensivo en lectura: mapear 3+ archivos, detectar patrones, redactar tests desde una referencia o preparar stubs acotados.
- `bulk-reader` es estrictamente de lectura y devuelve un resumen estructurado. `pattern-writer` solo puede escribir tests, documentación o stubs explícitamente solicitados que sigan un archivo de referencia.
- No delegar cambios de producción, migraciones/RLS, autenticación/autorización, secretos, despliegue, configuración Cloudflare, scraping ni debugging de concurrencia a Luna. El coordinador debe inspeccionar el diff y ejecutar la verificación proporcional antes de dar una tarea por terminada.
- No delegar tareas pequeñas o lecturas puntuales: crear subagentes añade costo y latencia. Cuando haya duda, usar una lectura focalizada en el agente principal.

## API interna

| Ruta | Método | Descripción |
|------|--------|-------------|
| `/api/search?q=...` | GET | Búsqueda global multi-tienda |
| `/api/products?category=...` | GET | Listado por categoría |
| `/api/products?id=...` | GET | Detalle de producto |
| `/api/categories` | GET | Categorías disponibles |
| `/api/stores` | GET | Tiendas configuradas |
| `/api/home/sections` | GET | Secciones dinámicas home |
| `/api/auth/session` | GET/POST | Sesión de usuario |
| `/api/admin/operational` | GET | Snapshot dashboard admin |
| `/api/admin/catalog-refresh` | GET/POST | Refresh de catálogo |

**Seguridad `/api/admin/*`**: requiere cookie de admin o `Authorization: Bearer <CRON_SECRET>`.

## Scraping y catálogo

- Tiendas definidas en `src/lib/scrapers/scraper-registry.ts`.
- **Directas**: Mexx, Venex, FullH4rd, CompraGamer, Maximus, Gezatek, Compugarden, Gaming City, Logg, XTPC, WizTech.
- **WooCommerce**: Katech, Dinobyte, MaxTecno, TheGamerShop, Hardcore, GoldenTechStore, Acuario Insumos, Beings, Gamers Point, LionTech, SCP Hardstore, AuraGamer, BitHard, Click Gaming y HF Tecnología.
- **Sonda de tiendas** (`scripts/ops/probe-paused-stores.mjs`): solo lectura, sin DB. Corre el scraper de búsqueda contra las tiendas de `PROBE_STORES` y anota HTTP, productos, stock y una muestra cruda. Desde el entorno cloud de Claude las tiendas no son alcanzables; se corre en GitHub Actions.
- **Plataformas**: TiendaNube, PrestaShop, Qloud, Foxtienda.
- **Diamond** (`src/lib/scrapers/diamond.ts`, desde el 28/11/2026): VTEX. Su API pública de catálogo es fuente compartida contrastada (la ficha arma el precio desde esa API; Ryzen 7 5800X3D y Tinta Epson 504 coincidieron con el precio visible). Una lectura del catálogo por corrida (~28 páginas, ~90 s) refresca sus ofertas; sólo entra hardware (componentes, PCs armadas, monitores, periféricos, almacenamiento). La cantidad disponible de VTEX no se usa para "poco stock" (informa 1 en productos con "En stock online").
- **Qloud** (`src/lib/scrapers/qloud.ts`): Click Gaming, Hyper Gaming, Megasoft, Noxie, Rocket Hard y, desde el 28/11/2026, BLACK, Crosshair Gaming, Net Gaming, BracaTech, MyM Computación y Compel. BLACK, Crosshair, Net Gaming, BracaTech y Noxie piden `Crawl-delay: 5` en su robots.txt; la espera vive en `src/lib/scrapers/store-crawl-delay.ts` y la respetan la búsqueda y el barrido. Desde el 28/11/2026 su inventario diario sale del sitemap (`QLOUD_INVENTORY_STORES`, migración `20261128190000`): el sitemap acredita presencia y la ficha visible aporta precio y stock, en la misma cola de detalle que Katech (48 fichas por corrida, componentes primero).
- **User-Agent de los scrapers**: todos usan `SCRAPER_USER_AGENT` (`src/lib/scrapers/scraper-user-agent.ts`), que identifica al comparador y enlaza `/acerca#tiendas`. No volver a un User-Agent de navegador (lo vigila `scraper-user-agent.test.ts`). El cambio se probó el 28/11/2026 desde la IP del VPS: las 29 tiendas con ofertas respondieron igual. El runner del VPS lo toma cuando se reconstruye su imagen.
- **PortalTech**: pasa por Cloudflare (token opcional).
- **Pausadas** (`stores.is_active = false`, migración `20261127200000_pause_unresponsive_stores.sql`, aplicada en el VPS el 27/11/2026). Causas distintas según el código HTTP de las corridas 46022136741 y 46058058206:
  - 403 al runner: FullH4rd, Venex, Hardcore y SCP Hardstore (Venex, Hardcore y SCP con un solo 403 por corrida; revisar con más días).
  - 404 en todas las URLs: HF Tecnología y Click Gaming. Las dos dejaron su plataforma por WooCommerce. Click Gaming volvió el 04/12. HF Tecnología ya está en `WOOCOMMERCE_STORES` (08/12/2026), pero sigue pausada: su búsqueda `/?s=` salta directo a la ficha del primer resultado, así que la búsqueda HTML no lista nada. Para reactivarla hay que sumarla al inventario por Store API con control de ficha, como Click Gaming. 301 y luego 404 (URLs migradas, reconciliar): Gezatek.
  - HTTP 200 con 0–2 observaciones (falla nuestro parser o la identidad): PortalTech, Compugarden y WizTech. WizTech volvió el 08/12/2026 (migración `20261208160000`): su API no informa `Cantidad` en dos tercios del catálogo y, por decisión de John, sólo cuenta como disponible lo que trae cantidad; el resto queda `unknown`. 200 con `source-failed`: 37bytes. Errores de red: Beings.
  - Sólo `catalog_refresh_policy` (cola adaptativa y cobertura) lee `is_active`; prioridad, guías y pedidos todavía pueden consultarlas. Historial y última observación se conservan. Reactivar sólo con evidencia (por ejemplo `inspect-sources` de `scripts/run-catalog-refresh.mjs`). No volver a ejecutar la migración después de reactivar una tienda.
  - **Cobertura:** desde el 27/11/2026 `catalog_refresh_coverage` excluye unas 12.000 ofertas de estas tiendas (15,7 % del denominador). La ventana de siete días de la meta del 95 % se reinicia en esa fecha; no comparar porcentajes de antes y después.
- Rate limit por defecto: 2s entre requests. Backoff ante 403/429 para WooCommerce.

### Refresh del catálogo

Endpoint `/api/admin/catalog-refresh` soporta modos:
- `tracked`: productos en `user_favorites` + `price_alerts` activas.
- `hot`: productos stale marcados como hot/tracked.
- `full`: barrido completo por categorías.
- `custom`: por `query` o `categories`.
- `cleanup-history`: compacta `price_history` (14d raw, 90d hourly, 365d daily, purge > 365d).

Params: `maxQueries` (default 40, max 200), `staleMinutes` (default 180), `stores`.

## Base de datos (Supabase)

### Tablas principales
- `products`: catálogo normalizado, claves canónicas, prioridades de refresh.
- `product_prices`: precios actuales por tienda.
- `price_history`: evolutivo de precios (con retención programada).
- `stores`: configuración de tiendas.
- `user_profiles`, `user_favorites`, `price_alerts`: auth y personalización.
- `shared_cache`, `rate_limits`: cache server-side y rate limiting.

### Migraciones
- Ubicación: `supabase/migrations/`.
- Naming: `YYYYMMDDHHMMSS_descripcion.sql`.
- Orden cronológico obligatorio.

### RLS
Tablas de usuario (`user_profiles`, `user_favorites`, `price_alerts`) tienen Row Level Security por `auth.uid()`.

## Testing

### Unitarios (Vitest)
- Config: `vitest.config.ts`.
- Patrón: `src/**/*.test.ts`.
- Entorno: `node`.

### E2E (Playwright)
- Config: `playwright.config.ts`.
- Directorio: `e2e/`.
- **POM**: `e2e/pages/base.page.ts`, `home.page.ts`, `search.page.ts`. Fixtures en `e2e/fixtures/pages.fixture.ts`.
- Web server: hace `npm run build` y levanta en `PORT=3100`.
- Variables de entorno: `DISABLE_INTERNAL_BACKGROUND_REFRESH=1`, `DISABLE_LIVE_SCRAPING=1`, `E2E_STABLE_MODE=1`, `CI_E2E=1`.
- Browser: Chrome desktop (`channel: 'chrome'`).
- `workers: 1`, `fullyParallel: false`.

### Lint
- ESLint 9 con `eslint-config-next` (core-web-vitals + typescript).
- Ignora `e2e/`, `.next/`, `tmp/`, `debug-*.js`, `test-*.js`, `take_screenshots.mjs`.

## Despliegue y CI/CD

### Cloudflare Workers
- Deploy de Next.js con OpenNext y `wrangler.jsonc`.
- El dominio público usa `comparador-hardware-argentina`; GitHub despliega `main` con Workers Builds.
- Comandos locales: `npm run preview`, `npm run upload` y `npm run deploy`.
- Bundle analyzer: `ANALYZE=true npm run build`.

### Búsqueda, fichas y guías (VPS + Worker del catálogo)
- `/search`, `/product/*`, `/comparar/*`, algunas guías, sus APIs y **`/_next/static/*`** los sirve el Worker `comparador-catalogo-mac` (`wrangler.vps-catalog.jsonc`) contra el contenedor `comparador-catalog-web` del VPS. El Worker sirve los estáticos desde su copia `tmp/vps-cloudflare-assets` (sólo en esta PC, fuera de Git).
- **Desplegar sólo con `scripts/vps/deploy-catalog-web.sh`**: build en el VPS, suma de estáticos sin borrar los viejos, Worker, candidata validada, cambio del contenedor y Chrome real (`scripts/vps/check-public-pages.mjs`), con vuelta atrás. Cambiar sólo el contenedor dejó el 28/11/2026 los chunks en 404 y las páginas sin parte interactiva ~1,5 h.
- **Caché de documentos en el borde** (`mac-catalog-proxy.mjs`, desde el 01/12/2026): fichas, búsqueda, comparaciones y guías anónimas se guardan en la Cache API 60 s frescas más hasta 4 min vencidas con un único render en segundo plano (`X-Comparador-Render`: `catalog-origin`, `catalog-cache`, `catalog-stale`). La clave usa la versión del Worker. Se guarda el HTML con el nonce de su render y cada respuesta lo cambia por uno nuevo; el Worker principal (`public-document-cache.ts`) hace lo mismo. Nunca usar un marcador fijo ni hashes: ver `docs/reports/cache-html-borde-2026-12-01.md`.
- **Sitemaps en el borde** (`mac-catalog-proxy.mjs`, 03/12/2026): `/sitemap-index.xml` y `/product-sitemap/N.xml` guardan la última copia buena en la Cache API con una clave sin la versión del Worker (`X-Comparador-Render`: `sitemap-origin`, `sitemap-cache`, `sitemap-stale`). Fresca 10 min; después se pide al VPS y, si responde 5xx o no responde, se sirve la copia hasta 7 días. Sin copia sigue el 503. La copia lleva un CSP sin scripts, nunca el nonce del render. La lectura del sitemap en el VPS espera hasta 6 s (`SITEMAP_READ_TIMEOUT_MS`): con 2,5 s el primer pedido en frío daba 503. Una página con `X-Comparador-Sitemap-Filter: skipped` o `partial` (el filtro de indexables no terminó) no reemplaza una copia `applied` de menos de 7 días: se sirve esa como `sitemap-stale`. Sin copia filtrada se guarda, pero vale 1 min (`Cache-Control: public, max-age=60`).

### Juegos de Eneba
- La selección (`src/lib/eneba/pilot.ts`) se muestra sólo con una revisión de activación de hasta 7 días. `.github/workflows/eneba-review.yml` la renueva cada 3 días con `scripts/eneba/review-activation.mjs --write` (Chrome real: título y Argentina en «List of allowed countries»). Si un juego falla, el workflow falla y la fecha no se renueva. Como main exige `verify`, el workflow sube el commit a `automatico/eneba-revision` con la clave de deploy del secreto `ENEBA_DEPLOY_KEY` (con escritura; su push dispara `verify.yml`, el de `GITHUB_TOKEN` no) y recién con el check en verde adelanta main a ese mismo commit (si main avanzó, rehace el commit y repite, hasta tres veces). Lanzar `verify` con `workflow_dispatch` no sirve: GitHub no cuenta esos checks para la regla (probado el 03/12/2026, corrida 47183436085).
- La muestra de precios no tiene que llevar la misma fecha de revisión que el código: `readEnebaSnapshot` toma la fecha y los textos de la ficha desplegada y cuenta los 7 días desde ahí. Exigir la misma fecha ocultaba los juegos entre el deploy de cada renovación y la muestra siguiente (03/12/2026). La muestra la escriben `measurement-snapshot.yml` (el Worker la despacha cada hora; renueva cuando faltan 75 min para las 6 h, unas 4 h 45 min después de la anterior) y `eneba-pilot.yml` (cron cada 4 h; en la práctica, de una a tres veces por día). Si la revisión llega a vencer antes de renovarse, la muestra se guarda vacía y la página sigue sin juegos hasta la próxima renovación de la muestra.

### GitHub Actions
- **main exige el check `verify`** (ruleset «main exige verify», 03/12/2026): un PR se fusiona sólo con `verify` en verde y un push directo a main sólo entra si el commit ya lo tiene. Nadie queda exceptuado; en un repositorio personal GitHub no permite exceptuar a GitHub Actions, por eso los workflows que escriben en main prueban su commit en una rama antes (ver Eneba).
- Workflow: `.github/workflows/catalog-refresh.yml`.
- **Catálogo adaptativo**: desde el 28/11/2026 lo ejecuta el VPS con `comparador-adaptive.timer` (minutos :20 y :50, imagen `comparador-web:20261128-runner`, recibos en `/opt/comparador-catalog/receipts/`). El workflow `.github/workflows/catalog-adaptive-refresh.yml` perdió su cron y queda como respaldo por `workflow_dispatch`: GitHub lo disparaba 3–4 veces por día y entre el 21 y el 27/11 fallaron todas sus corridas. Máximo 17 min y 2500 ofertas por ejecución, cola privada persistente con reservas de mantenimiento.
- Catálogo general admite observaciones de hasta 24 h; guías y armador mantienen 3 h. Frecuencias objetivo: favoritos/alertas 3 h, componentes o interés de Analytics 24 h, gabinete/refrigeración 72 h y mantenimiento 168 h. Un intento fallido no renueva precio ni stock.
- Analytics se importa semanalmente como usuarios únicos agregados por ID exacto; no usar contadores del API como demanda humana.
- **Schedule de guías**: `priority` diario a las `05:05` UTC (guías y muestra fija G02); `guides` al minuto 17 de las otras horas. Revisa ofertas conocidas desde 90 minutos sin ampliar su elegibilidad de tres horas. GitHub puede retrasar cron: verificar horarios reales y cobertura.
- Proceso prioritario: exclusivo del runner, destinos conocidos y límites por ejecución; registra observaciones guardadas y comparables en el artefacto. Las comprobaciones horarias y las ejecuciones manuales no cuentan como ciclos diarios útiles G02.
- Soporta `workflow_dispatch` con parámetros (`mode`, `query`, `categories`, `stores`, `max_queries`, `stale_minutes`).
- Requiere secret: `CATALOG_REFRESH_CRON_SECRET`.
- Opcional: `CATALOG_REFRESH_BASE_URL` (default `https://www.comparador-hardware.com.ar`).

### Barrido adaptativo del catálogo (01/10/2026)

- `.github/workflows/catalog-adaptive-refresh.yml`: minuto 41 de cada hora, máximo 2500 ofertas y 17 minutos de procesamiento; cola y progreso persistentes en Supabase. El límite de ejecución no acredita cobertura completa.
- Componentes: 24 h; gabinetes/refrigeración: 72 h; mantenimiento: 168 h. Favoritos/alertas y guías conservan sus reglas más estrictas. Analytics puede promover interés real sin degradar la base por datos escasos.
- CompraGamer comparte el feed; MaxTecno, Dinobyte y Golden Tech agrupan URLs conocidas mediante Store API y contrastan una página visible por fuente/ejecución. Katech permanece en HTML por discrepancias de precio comprobadas (SCP también, pero está pausada). Desde el 28/11/2026 su «Precio especial EFECTIVO/TRANSFERENCIA» se guarda como `special` (migración `20261128050000`, aplicada en el VPS el 28/11/2026 a las 14:27 UTC); su «Precio de lista» (cuotas) es unos 30 % más alto. Una ausencia o un bloqueo no es agotamiento ni observación nueva.
- `CATALOG_INVENTORY_DISCOVERY=1` en el runner habilita inventarios completos una vez por 24 h para CompraGamer, MaxTecno, Dinobyte y Katech. El de Golden Tech está en pausa (`INVENTORY_PAUSED_STORES`) como prueba: su Store API respondió 403 en la página 17 y luego el control HTML de la cola también, dejando la tienda diferida. Si sin inventario el control HTML sigue en 403, revertir y buscar otra causa. Las páginas, totales e IDs deben ser coherentes antes de confirmar presencia. La API de Katech sólo descubre publicaciones; hasta 48 fichas pendientes por ejecución aportan precios visibles, con límite de tres minutos y progreso persistente. Presencia, producto clasificable, oferta observada y oferta comparable son métricas diferentes.
- Los inventarios y reservas de detalle son privados (`catalog_inventory_sources`, `catalog_inventory_listings`). Identificadores de tienda no son MPN/GTIN. Una URL migrada con ID estable se registra para reconciliar; no reasignar por similitud ni borrar historial. Las nuevas altas conservan fecha real, procedencia y condición de pago; no podar ofertas históricas para inflar cobertura.
- Cada oferta nueva entra en la cola automáticamente; la preparación inicial se repite en lotes de hasta 500, con plan de barrido limitado a la RPC y reintentos acotados. El registro del run comienza antes del descubrimiento para conservar altas y errores posteriores. `never_attempted` mide intentos de esa cola: un inventario puede haber observado una oferta sin marcar ese intento.
- `custom-worker.mjs` conserva el handler de OpenNext y añade un respaldo al minuto 11. Con `CATALOG_SCHEDULER_VPS_PRODUCER=1` (wrangler.jsonc) lee también el último inicio en `catalog_refresh_runs`: si el VPS barrió en 75 minutos, no despacha el adaptativo en GitHub. Sólo comprueba y despacha Actions; no ejecuta scraping en Cloudflare. Omite trabajos activos o iniciados hace menos de 75 minutos y limita los despachos a uno por hora mediante Supabase.
- `CATALOG_SCHEDULER_ENABLED=0` desactiva el respaldo. Usa las credenciales privadas existentes; jamás publicarlas. Registrar el origen `manual`, `github-schedule` o `cloudflare-fallback` en los resúmenes y comprobar ejecuciones reales, no sólo la configuración.
- Medir ofertas observadas y comparables por separado. La meta de 95% del subconjunto prioritario en 24 h requiere siete días reales y permanece abierta mientras no haya evidencia. No reducir el denominador ni renovar fechas para simular cumplimiento.
- **Meta redefinida el 28/11/2026 (decisión de Jonathan):** componentes **con stock** (último stock observado `in-stock`/`low-stock`) observados en 24 h. Se mide con `stock_total` y `stock_observed_24h` de `catalog_refresh_coverage` (migración `20261128060000`). Los campos anteriores (`total`, `observed_24h`) se conservan para comparar, y `out_of_stock_total` y `stock_unknown` muestran lo que queda fuera de la meta: si `stock_unknown` sube en una tienda, revisar su parser antes de leer la cobertura. Aplicada en el VPS el 28/11/2026 a las 14:28 UTC. Totales de `components` en ese momento: `total` 29.137, `stock_total` 19.406 (66,6 %), `out_of_stock_total` 7.101, `stock_unknown` 2.630; observadas en 24 h: 5.372 en total y 3.312 con stock (17,1 %). `catalog_refresh_coverage()` pasó de 211 ms a 302 ms (`EXPLAIN ANALYZE`, sin barrido activo). La ventana de siete días se reinicia el 28/11/2026; no comparar con porcentajes anteriores. El tablero suma `components` y `unavailable`. El espaciado de agotados (`docs/design/espaciado-ofertas-agotadas.md`) no se implementa: la medición previa dio 12 % del tope, debajo del umbral de 15 %.
- **No publicadas (28/11/2026, decisión de Jonathan, migración `20261128170000`, aplicada en el VPS a las 15:17 UTC):** una oferta con el quinto `no-observation`, más de 7 días sin verse y tienda con observaciones en 24 h se revisa una vez por semana y la vista la rotula `unlisted`, fuera de la meta. Se reprogramaron 12.271 ofertas (12.121 en tiendas activas); los componentes de la meta pasaron de 29.137 a 21.011 y la cobertura con stock en 24 h, de 17,1 % a 27,6 %, sin observaciones nuevas: no comparar con porcentajes anteriores. El tablero las muestra como "No publicadas". `source-failed` no cuenta y una tienda sin observaciones en 24 h (parser roto) no pierde su catálogo.
- Corte operativo y fuentes de esta continuidad: `docs/reports/crecimiento-2026-09-12/CATALOGO-CONTINUIDAD-2026-10-01.md`. El catálogo histórico de ofertas no equivale a publicaciones actuales únicas; servicios y artículos sin categoría constatada conservan presencia sin convertirse en componentes por defecto.

## Variables de entorno clave

Ver `.env.example` para listado completo.

| Variable | Uso |
|----------|-----|
| `NEXT_PUBLIC_SUPABASE_URL` | URL Supabase (cliente) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Clave pública Supabase |
| `SUPABASE_SECRET_KEY` | Clave server-side (nunca al cliente) |
| `SUPABASE_SERVICE_ROLE_KEY` | Migraciones / operaciones privilegiadas |
| `SITE_URL` | URL canónica |
| `GOOGLE_SITE_VERIFICATION` | Search Console |
| `GEMINI_API_KEY` | Normalización con IA (opcional) |
| `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` | PortalTech (opcional) |
| `CRON_SECRET` / `CATALOG_REFRESH_CRON_SECRET` | Protección endpoints admin |
| `DISABLE_INTERNAL_BACKGROUND_REFRESH` | Desactiva refresh background (`1`) |
| `NEXT_PUBLIC_GA4_MEASUREMENT_ID` | Google Analytics 4 (opcional) |
| `NEXT_PUBLIC_SPONSORED_STORE_IDS` | IDs tiendas sponsor (opcional) |

## Consideraciones de seguridad

- **NUNCA** exponer `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET` ni `CATALOG_REFRESH_CRON_SECRET` al cliente.
- Variables `NEXT_PUBLIC_*` se inyectan en el bundle del navegador. Solo datos públicos.
- Endpoints `/api/admin/*` validan auth por cookie o bearer token.
- RLS activo en tablas de usuario.
- Rate limiting en memoria (server-side) para API de búsqueda.
- `nonce` de CSP inyectado en scripts inline (`layout.tsx`). Las cachés de los Workers renuevan el nonce del render en cada respuesta; `script-src` no se afloja para cachear.
- Headers de seguridad en `next.config.ts` (HSTS, CSP, etc.).

## Notas operativas

- Monitoreo actual es **en memoria de proceso** (no persistente entre reinicios/deploy).
- Normalización de títulos usa heurística local determinística. No requiere servicios externos.
- Estado de auditoría y backlog técnico: `docs/archive/AUDITORIA_Y_PLAN.md`. Auditoría técnica (2026-08-15): `docs/archive/AUDITORIA_TECNICA_2026-08-15.md`.
- Sprites SVG de fondo parallax se precargan en `layout.tsx` vía `<link rel="preload">`.

## Publicación de guías con presupuesto

Criterio de Jonathan, actualizado el 30/09/2026: antes de crear o renovar una guía, verificar todas las piezas en publicaciones comprables. Las guías editoriales publicadas admiten hasta un 10% sobre su presupuesto de referencia entre revisiones semanales o a pedido. No rehacerlas ni realizar una revisión manual diaria por variaciones dentro de ese margen. El armador personalizado conserva el máximo exacto elegido por el usuario. La observación automática de ofertas conserva stock, identidad y frescura; no equivale a renovar la selección editorial.

- Exigir siete ofertas elegibles: precio positivo, stock informado, identidad y variante correctas, observación real de cada oferta de hasta tres horas y total dentro de la referencia más el margen editorial del 10%. Elegir la siguiente oferta válida del mismo modelo si la más barata no cumple; si no alcanza, revisar la selección y su compatibilidad antes de publicar.
- Contrastar precio, condición de pago, SKU y stock en la tienda. Una fixture, un timestamp de producto, un build aprobado o HTTP 200 no prueban disponibilidad. No inferir agotamiento porque venza la ventana de frescura.
- Comprobar CPU y refrigeración incluida o presupuestada, socket/BIOS, generación y kit de RAM, QVL sin inventar certificación, almacenamiento, conectores de fuente y espacio de gabinete/GPU. Separar envío, armado, licencia y periféricos.
- Registrar fuentes, URLs, fecha/hora, siete precios y total; revisar la guía publicada en escritorio y móvil. No presentar como PC completa un subtotal parcial ni prometer FPS sin evidencia. Mantener las reglas de identidad y frescura activas.
- La verificación es un corte, no una garantía futura ni autorización para ampliar el piloto AdSense. El seguimiento automático conserva sus límites y no despacha refresh.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
