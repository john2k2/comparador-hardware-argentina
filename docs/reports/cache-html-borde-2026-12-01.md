# Caché del HTML público en el borde sin debilitar el CSP (01/12/2026)

## Resumen

- Fichas, búsqueda, comparaciones y guías de presupuesto se renderizaban en el VPS en cada visita (`Cache-Control: no-store`, `CF-Cache-Status: DYNAMIC`) porque el CSP usa un nonce por pedido.
- Se descartaron hashes, `strict-dynamic`, SRI y rutas estáticas (detalle abajo). La opción elegida guarda en la Cache API del Worker del catálogo el HTML **con el nonce aleatorio de su propio render** y, en cada respuesta, lo cambia por uno nuevo en el CSP y en todo el HTML. Un script inyectado durante el render no puede conocer ese nonce: la protección es la misma que hoy y `script-src` no cambia.
- Con origen real (sitio público), la primera visita tarda lo mismo que hoy (0,43–0,84 s) y las siguientes salen de la caché en 6–30 ms dentro del Worker, sin render. En producción se suma la red: se espera ~0,28 s de TTFB total (~0,11 s después de TLS), como un archivo estático del borde, contra 0,43–1,10 s hoy.
- La caché que ya tenía el Worker principal (`public-document-cache.ts`) usaba un **marcador fijo público** (`COMPARADOR_DOCUMENT_NONCE`) en lugar del nonce: un `<script nonce="COMPARADOR_DOCUMENT_NONCE">` inyectado en una página cacheada quedaba habilitado al servirla. Se corrigió con el mismo esquema.
- Los documentos públicos anónimos pasan de `no-store` a `private, no-cache`: Chrome restaura la página desde la caché de ida y vuelta (bfcache) al volver desde una tienda. Antes no, por `MainResourceHasCacheControlNoStore`.

## Problema medido

Curl desde esta PC (colo GRU de Cloudflare), 3 corridas por ruta. «Servidor + 1 RTT» = `time_starttransfer − time_appconnect`.

| Ruta | Quién la sirve | Servidor + 1 RTT |
|---|---|---|
| `/_next/static/chunks/…js` | Borde (sin render) | 0,106–0,110 s |
| `/` | Worker principal, documento fijo | 0,110–0,113 s (0,73 s en frío) |
| `/product/agrupado-…` | Worker del catálogo → VPS | 0,34–0,73 s |
| `/comparar/placas-de-video` | Worker del catálogo → VPS | 0,30–0,91 s |
| `/guia/pc-gamer-1-millon` | Worker del catálogo → VPS | 0,28–0,59 s |
| `/search?q=rtx 5060` | Worker del catálogo → VPS | 0,29–0,55 s |

Lo que excede ~0,11 s es render en el VPS. El «DYNAMIC» de todas las páginas no distingue: `/`, `/acerca` y `/guia` ya salían de la caché del Worker principal (`X-Comparador-Render: static-document` / `document-cache`); las rutas del catálogo no tenían ninguna.

## Scripts inline del sitio

Medido en el HTML público (5–7 scripts inline por página; el nonce aparece 43–45 veces entre atributos y datos de hidratación de Next).

| Script | Origen | Contenido | ¿Admite hash fijo? |
|---|---|---|---|
| `theme-init` | `ThemeScript.tsx` | Estático | Sí |
| `ga4-bootstrap` | `AnalyticsBootstrap.tsx` | Estático por build (ID de GA4); pasa `currentScript.nonce` a `gtag.js` | Sí |
| `privacy-gate` | Rama `claude/diseno-lcp-marca` | Estático | Sí |
| JSON-LD (`application/ld+json`) | layout, ficha, guías, búsqueda | Datos; no se ejecuta, el CSP no aplica | No hace falta |
| `self.__next_f=…` | Next | Estático | Sí |
| `self.__next_f.push([…])` | Next (payload RSC) | **Distinto por página y por render** | No |
| `$RC`/`$RT` | React (streaming con Suspense; búsqueda y portada) | Funciones fijas más llamadas con ids del render | No |
| Detección de bots de Cloudflare | Inyectado por Cloudflare en el borde, con el nonce copiado del CSP | **Distinto por respuesta, agregado después del Worker** | No |

Externos: chunks `/_next/static` (`'self'`) y beacon de Cloudflare Web Analytics (host permitido).

## Alternativas evaluadas

1. **CSP por hashes (`sha256-`).** Sirve para los scripts propios, pero el payload de Next cambia por página y por render: habría que calcular hashes por respuesta en el borde. El script que Cloudflare agrega después del Worker no se puede hashear y quedaría bloqueado, y el nonce que viaja en los datos de hidratación quedaría viejo. Descartada.
2. **`strict-dynamic`.** No evita el nonce o hash de los scripts raíz y además afloja la política (ignora la lista de hosts y habilita lo que cargue un script confiable). Descartada: no se acepta un `script-src` más permisivo.
3. **SRI experimental (`experimental.sri`).** Agrega `integrity` a los chunks externos; los scripts inline siguen necesitando nonce o `'unsafe-inline'`. Descartada.
4. **Separar rutas estáticas o ISR.** Requiere sacar `headers()` del layout; las páginas prerenderizadas emiten scripts inline sin nonce, así que se vuelve a hashes (1) o a `'unsafe-inline'`. Descartada.
5. **Elegida: caché en el borde con nonce renovado.** El origen conserva el nonce por pedido (`src/proxy.ts` sin cambios). El Worker guarda el HTML con el nonce de ese render y, al servir, lo reemplaza por uno nuevo en el CSP y en todo el HTML. Cloudflare sigue copiando al script que inyecta el nonce (nuevo) del CSP final. No depende de cuántos scripts inline emita Next ni de que el diseño agregue otros (como `privacy-gate`).

## Riesgos de seguridad y cómo se cubren

- **Reutilización de nonce.** Cada respuesta recibe uno nuevo (`crypto.randomUUID`). El nonce del render sólo lo ve quien provocó ese render y no sirve para nada: el HTML guardado ya está generado y no admite contenido nuevo.
- **Marcador fijo (caché anterior).** Era público en el repositorio; cualquier texto inyectado que lo contuviera recibía el nonce. Corregido en `public-document-cache.ts` y `render-public-documents.mjs`; un documento fijo con el marcador viejo se rechaza y vuelve al SSR. Hay pruebas con scripts inyectados con el marcador y con un nonce adivinado.
- **XSS reflejada en la búsqueda.** `/search?q=…` se cachea: un script inyectado desde la consulta queda como texto sin nonce válido (prueba incluida). Hoy el JSON-LD ya escapa `<`, `>` y `&` (`serialize-jsonld.ts`).
- **Envenenamiento de caché.** Clave: versión del Worker + ruta + query exacta. Ninguna página llama a `cookies()`, y `headers()` sólo lee el nonce, que el proxy pisa. Van directo al VPS sin caché los pedidos con `rsc`, `next-router-*`, `next-action`, `authorization`, `range`, `_rsc`, ruta con barra final, query de más de 1024 caracteres o cualquier cookie fuera de `_ga*`, `_gid`, `_gat*`, `cf_clearance`, `__cf_bm` y `_cfuvid`. No se guardan respuestas con `Set-Cookie`, redirección, estado distinto de 200, tipo distinto de HTML, sin nonce de render válido, o con `__next_error__`, `NEXT_REDIRECT`, `NEXT_HTTP_ERROR_FALLBACK` o `digest` (páginas de error).
- **Datos viejos.** Fresco 60 s; entre 60 s y 5 min se entrega la copia mientras un único render en segundo plano la renueva; después de 5 min se renderiza de nuevo. El catálogo se refresca cada 30 min (:20 y :50) y el Worker principal ya usaba 60 s.
- **Builds mezclados.** La clave incluye `CF_VERSION_METADATA.id` (binding nuevo en `wrangler.vps-catalog.jsonc`): cada despliegue del catálogo empieza vacío.
- **bfcache.** `private, no-cache` sólo para documentos públicos anónimos; `CDN-Cache-Control` y `Cloudflare-CDN-Cache-Control` siguen en `no-store`. El resto (sesiones, APIs, errores) conserva `no-store`. El documento privado de `/admin/seguimiento` sigue en `private, no-store`.
- **Costo.** Cache API de Workers, gratis y por colo; sin KV ni R2. Reemplazar el nonce en la página más pesada (búsqueda, 231 KB) cuesta 0,65 ms de CPU de mediana (p95 1,5 ms).

## Mediciones

### Con origen real

Worker nuevo en `wrangler dev` (workerd con Cache API) y el sitio público como origen, contra el sitio directo, intercalados, 6 pedidos por ruta (01/12/2026, ~11:40). TTFB en ms.

| Ruta | Directo: 1.º / resto | Worker: 1.º (VPS) | Worker: resto (caché) |
|---|---|---|---|
| Ficha Ryzen 5 7600 | 999 / 531–886 | 838 | 6–9 |
| `/comparar/placas-de-video` | 1096 / 533–792 | 435 | 6–30 |
| `/guia/pc-gamer-1-millon` | 810 / 436–793 | 455 | 6–8 |
| `/search?q=rtx 5060` | 442 / 444–492 | 446 | 6–28 |
| `/search?q=ryzen 5 7600` | 434 / 438–485 | 427 | 6–27 |

Los aciertos se midieron en localhost, sin red. En producción se suma lo mismo que un archivo estático del borde: ~0,11 s después de TLS, ~0,28 s con conexión nueva desde esta PC.

### Build local (`npm run build` + `next start` con las variables de `playwright.config.ts`)

Sin base de datos el origen responde en 7–20 ms, así que antes y después quedan dentro del ruido (Worker actual 12–21 ms; nuevo con caché 6–10 ms). Sirve para validar el comportamiento, no los tiempos.

Cabeceras de `/comparar/placas-de-video`:

| | Antes | Después, 1.ª visita | Después, siguientes |
|---|---|---|---|
| `Cache-Control` | `no-store` | `private, no-cache` | `private, no-cache` |
| `CDN-Cache-Control` | `no-store` | `no-store` | `no-store` |
| `X-Comparador-Render` | — | `catalog-origin` | `catalog-cache` |
| Nonce | del render | del render | nuevo en cada respuesta; 42 apariciones en el HTML, 2 en el CSP, todas iguales |

### Chrome real (Playwright con bfcache habilitada)

- **Antes** (`/search?q=ryzen`): todos los scripts con el nonce correcto, sin violaciones, hidrata. Sin bfcache: `MainResourceHasCacheControlNoStore` y `JsNetworkRequestReceivedCacheControlNoStoreResource`.
- **Después** (`/search?q=amd ryzen`, `/guia/pc-gamer-2-millones`, `/comparar/procesadores`, desde el VPS y desde la caché): todos los scripts inline llevan el nonce de la respuesta, 0 violaciones de `script-src`, hidrata (aviso de privacidad y botón de tema funcionan) y la página **se restaura desde la bfcache** al volver.

## Despliegue y seguimiento

- **Worker del catálogo desplegado el 01/12/2026** a pedido de Jonathan, con `scripts/vps/deploy-catalog-web.sh` desde esta rama (versión del Worker `36736674-18f6-46a2-9c0b-7c86f5c4280a`). El contenedor quedó en `comparador-web:web-47771a9`, construido desde `origin/main`; frente a la imagen anterior (`web-2c27c2b`) no cambia código de la app. Resultado: `SITIO_OK`, `PUBLIC_PAGES_OK` y `DEPLOY_OK`.
- **Verificación en producción:**
  - Curl con conexión nueva desde GRU: TTFB de 0,26–0,30 s en ficha, comparar, guía y búsqueda, igual que un chunk estático (0,26 s). Servidor + 1 RTT: 0,08–0,16 s (a la mañana, 0,28–0,91 s).
  - 11 páginas con tres pedidos cada una: tres nonces distintos por página, todos los scripts con el nonce de su respuesta y sin marcadores de error. Se observaron `catalog-origin`, `catalog-cache` y `catalog-stale`.
  - Chrome real: 0 violaciones de `script-src`, el script que inyecta Cloudflare también lleva el nonce nuevo, hidrata y se restaura desde la bfcache.
- **Hasta fusionar este PR**, desplegar el catálogo desde una carpeta sin estos cambios vuelve al Worker sin caché (no rompe nada, pero se pierde la mejora).
- El Worker principal se despliega al fusionar en `main` (Workers Builds): documentos con nonce del render y `private, no-cache`. Los documentos fijos se regeneran en ese build.
- Para desplegar el catálogo desde un worktree hacen falta `tmp/vps-cloudflare-assets` y `tmp/restore-contabo-access.ps1` de la carpeta principal. Con un junction a la copia de estáticos, el script cuenta «archivos: 0 -> 0» porque `find` no entra a enlaces, pero la copia y `wrangler` funcionan: el chunk nuevo respondió 200 y la copia pasó de 114 a 117 archivos.
- **Tasa de aciertos real: no medida.** La Cache API es por colo y con poco tráfico habrá más fallos; la entrega vencida hasta 5 min lo mitiga. Medirla después del despliegue con `X-Comparador-Render` en los logs del Worker del catálogo (observabilidad al 100 %).
- Compatible con la rama de diseño: `privacy-gate` lleva el nonce y se renueva como los demás; no necesita hash.
