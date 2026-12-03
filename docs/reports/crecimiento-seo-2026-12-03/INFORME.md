# Auditoría de crecimiento: SEO, competencia y contenido

**Fecha:** 03/12/2026. **Alcance:** comparador-hardware.com.ar frente a HardGamers, sólo con herramientas gratuitas: Search Console de la propiedad (leído con la sesión de Jonathan), curl sobre producción, Lighthouse 12.8.2 local y Google Autocomplete público. No se usaron Ahrefs, Semrush ni Similarweb. No se fusionó ni se desplegó nada.

## Resumen

1. **Casi todo el tráfico orgánico entra por la portada.** En los 28 días al 01/12 hubo 277 clics, de los cuales 229 (83 %) fueron a `/`. Las 526 fichas con impresiones sumaron 11 clics, con posición media 19,3. Las 131 búsquedas de modelo visibles («rtx 5070», «ryzen 5 7600x», códigos de producto) no dieron ningún clic.
2. **El freno principal es técnico, no de contenido.** En los últimos 90 días, el 16 % de los rastreos de Googlebot terminó en error 5xx. Hubo dos episodios: 15–20/10 y 21–27/11. Hay 1.860 URLs del sitemap que Google descubrió y todavía no rastreó. El sitemap envía además 345 URLs con `noindex` y 55 que redirigen. En todo el sitio hay sólo 2 fragmentos de producto válidos.
3. **Las fichas llegan sin precio reciente.** En una muestra de 60 fichas del sitemap, 46 eran indexables, pero sólo 10 publicaban `Product` (exige oferta observada en 24 h). En 46 de las 60, la descripción no tenía ninguna tienda con precio de las últimas 24 h. La ficha del Ryzen 5 7600, el procesador más buscado de su gama, estaba en ese grupo.
4. **HardGamers tiene huecos que podemos ocupar.** Tiene 47.599 fichas, una por oferta, con canónica a una sola tienda y sin JSON-LD. Su búsqueda es noindex. No tiene páginas por modelo, ni comparativas «X vs Y», ni guías «mejor X calidad precio». El 25/11 lanzó un blog escrito por una IA (3 o 4 notas por día, de noticias y regalos). Su tráfico sin marca sale de las páginas de tienda.
5. **Se implementaron tres arreglos rápidos (PRs #80, #81 y #82), y la sesión `seo-rastreo` abrió los PRs #84 a #88** (sitemap sin 503, sitemap sólo con fichas indexables, enlaces de reporte con `nofollow`, enlaces a la ficha canónica y lastmod). Las apuestas grandes son: frescura de precios guiada por la demanda, páginas por modelo, comparativas actuales y guías de compra.

## 1. Dónde estamos (Search Console, 28 días al 01/12/2026)

Totales: **277 clics, 10.500 impresiones, CTR 2,6 %, posición media 8,5**. En la ventana al 25/11 eran 278 clics y 10.265 impresiones, así que está plano.

| Tipo de página | Páginas | Clics | Impresiones | CTR | Posición |
|---|---:|---:|---:|---:|---:|
| Portada `/` | 1 | 229 | 3.165 | 7,2 % | 4,0 |
| `/comparar/*` (landings de categoría) | 10 | 24 | 3.046 | 0,8 % | 8,1 |
| `/guia/*` | 4 | 9 | 1.773 | 0,5 % | 7,1 |
| `/comparativa/*` | 8 | 4 | 1.184 | 0,3 % | 9,9 |
| `/product/*` | 526 | 11 | 1.509 | 0,7 % | 19,3 |
| Institucionales (acerca, contacto, legales) | 4 | 0 | 41 | 0 % | — |

Páginas destacadas: `/comparar/procesadores` (6 clics, 1.798 impresiones, posición 7,3), `/comparar/placas-de-video` (8, 838, 8,1), `/guia/pc-gamer-1-millon` (2, 692, 6,5), `/guia/pc-gamer-2-millones` (4, 509, 5,8) y `/comparativa/rtx-4060-vs-rx-7600` (2, 266, 9,8). La ficha con más impresiones es una RAM Hiksemi de 16 GB DDR4, con 264 impresiones, 0 clics y posición 7,6.

**Búsquedas por intención.** Son 659 consultas visibles; suman 87 de los 277 clics, porque Search Console anonimiza el resto.

| Intención | Consultas | Clics | Impresiones | Posición | Ejemplos |
|---|---:|---:|---:|---:|---|
| Herramienta («comparar / comparador / buscador») | 228 | 84 | 3.381 | 6,6 | comparar procesadores (606 impr., 0 clics, pos. 7), comparar precios componentes pc (17 clics, pos. 2,4), pagina para comparar precios de componentes de pc (8 clics, pos. 2,1) |
| Modelo o código | 131 | 0 | 402 | 15,0 | ai87436 (48 impr.), rtx 5070 (pos. 24), ryzen 5 7600x (pos. 10,3) |
| «X vs Y» | 63 | 2 | 260 | 8,4 | ryzen 5 7600x vs ryzen 7 5700x (52 y 38 impr. en dos órdenes), procesador vs procesador, versus placas de video |
| Presupuesto | 19 | 0 | 79 | 7,8 | pc de 2 millones de pesos (pos. 6,3), pc de 1 millon de pesos (pos. 7,9) |
| Marca («comparador hardware») | 1 | 0 | 5 | 1,2 | — |

Lectura: Google nos ubica para la idea «comparar precios de componentes» y casi para nada más. Las búsquedas de marca son prácticamente cero: en septiembre, Semrush estimaba que el 77 % del tráfico orgánico de HardGamers es de marca.

**Indexación (informe del 02/12).** Hay 2.380 páginas indexadas y 3.210 sin indexar. Los motivos: «Descubierta: actualmente sin indexar» 1.860, `noindex` 915, redirección 167, canónica alternativa 138, «rastreada sin indexar» 87, 5xx 26, duplicada 13, 404 3. Si se filtra sólo lo enviado en el sitemap, quedan 1.990 indexadas y 2.330 sin indexar: 1.860 descubiertas, 345 `noindex`, 55 redirecciones, 54 rastreadas, 11 duplicadas y 9 con 5xx. Google leyó el índice de sitemaps por última vez el 02/12, con 4.055 URLs, que coinciden con las 4.052 de hoy (4.022 fichas y 30 páginas fijas). Aun así, `product-sitemap/0.xml` respondió 503 en el primer pedido en frío del 03/12.

**Rastreo (90 días).** Fueron 8.980 solicitudes, unas 100 por día, con 580 ms de respuesta media y el estado del host marcado como «tuvo problemas». Por respuesta: 79 % 200, **16 % 5xx** y 4 % 301. En la muestra de 5xx que muestra Search Console (872 filas), 779 son fichas y el último error es del 28/11 a las 17:48, coincidente con el paso de fichas, búsqueda y guías al Worker del catálogo con caché en el borde. Google baja el ritmo de rastreo cuando ve 5xx, y eso explica buena parte de las 1.860 URLs descubiertas sin rastrear.

**Resultados enriquecidos.** Fragmentos de producto: 2 válidos. Rutas de exploración: 6 válidas. Core Web Vitals: no hay datos de campo (falta tráfico).

## 2. SEO técnico y on-page por tipo de página

Medido en producción el 03/12 con curl (el HTML servido) y Lighthouse móvil (simulado).

| Página | Title (caracteres) | Descripción | H1 | Datos estructurados | Indexación | Lighthouse SEO / rendimiento |
|---|---|---|---|---|---|---|
| `/` | «Comparador Hardware Argentina: precios de PC» (44) | 143 car., correcta | «Compará precios de hardware en más de 30 tiendas argentinas» | Organization, WebSite | index | 92 / 90 |
| Ficha Ryzen 5 7600 | «AMD Micro Ryzen 5 7600 5.1 Ghz AM5: precios \| Comparador Hardware Argentina» (75) | 78 car., sin tiendas ni precio (0 ofertas de 24 h) | nombre de la publicación | BreadcrumbList, Organization duplicada, **sin Product** | index | 92 / 73 (TBT 390 ms) |
| Ficha i5 12400F | «Intel Procesador Core i5 12400F 4.4: precios \| …» (76) | 157 car., 5 tiendas y mejor precio | nombre de la publicación | BreadcrumbList, Organization duplicada, Product con AggregateOffer | index | 92 / 62 (TBT 820 ms, TTFB 810 ms) |
| Ficha MSI RTX 5060 | «MSI Placa De Video Rtx 5060 Cyclone: precios \| …» (76) | sin precio | «Placa De Video Msi Rtx 5060 Cyclone Oc 8Gb Gddr7» | sin Product | **noindex** (menos de 2 tiendas comparables), pero está en el sitemap | — |
| Ficha combo «PC GAMER AMD RYZEN 7 7700+B650…» | 78 car. | — | — | breadcrumb «Procesadores» | index | — |
| `/guia/pc-gamer-1-millon` | «PC gamer de 1 millón: componentes y precios \| …» (75) | 144 car. | «PC Gamer de $ 1.000.000» | Article, FAQPage; **sin BreadcrumbList** aunque lo muestra | index | 92 / 87 |
| `/comparar/procesadores` | «Comparar procesadores lado a lado: AMD vs Intel \| …» (79) | 133 car. | «Comparar procesadores AMD e Intel» | FAQPage | index | 92 / 77 (TTFB 720 ms) |
| `/comparativa/rtx-4060-vs-rx-7600` | «RTX 4060 vs RX 7600: precios \| …» (60) | 131 car. | «RTX 4060 vs RX 7600» | Article, FAQPage; **sin BreadcrumbList** | index | 92 / 86 |
| `/search?q=rtx+5060` | «Búsqueda: rtx 5060 \| …» | — | — | — | noindex, follow; canónica `/search` (correcto) | 61 / 84 (TTFB 1,8 s) |
| `/ofertas` | «Bajas de precio de hardware hoy en Argentina \| …» (76) | 136 car. | «Bajas de precio de hoy» | ItemList | index | 92 / 83 (el primer pedido tardó 3,5 s en bajar 285 KB; en Lighthouse, 40 ms de TTFB) |
| `/juegos-digitales` | 63 car. | 123 car. | — | — | **noindex, nofollow** y fuera del sitemap | 61 / 80 (CLS 0,14) |

**Hallazgos transversales:**
- **Titles largos y con ruido de tienda.** Las fichas, las landings y las guías pasan de 60 caracteres por el sufijo « \| Comparador Hardware Argentina», de 31 caracteres. Lo más grave es el comienzo de las fichas: «Micro», «Placa De Video», la frecuencia, siglas mal escritas y la marca «Generica» (9 de 40 fichas de una muestra). **Arreglado en el PR #80**, que mantiene el sufijo con `SITE_NAME` como decidió Jonathan el 01/12.
- **JSON-LD:** la Organization se repetía en cada ficha, `category` publicaba el id interno y `brand` publicaba «Generica» (PR #80). Las guías y las comparativas no publicaban su breadcrumb (PR #81). FAQPage ya no da resultados enriquecidos a sitios que no son de gobierno ni de salud, pero no molesta.
- **Sitemap:** incluye fichas `noindex` y fichas que redirigen: 13 y 1 de 60 en mi muestra, y 35 (17,3 %) y 8 (4 %) de 202 en la muestra de la sesión `seo-rastreo`. La causa es que la RPC `read_indexable_sitemap_products` cuenta tiendas en SQL, mientras que la ficha decide con las reglas de identidad de TypeScript: por eso el filtro se resuelve en código y no copiándolo en SQL. El `lastmod` de las páginas fijas está clavado en 2026-09-02 y 2026-10-09, y el de las fichas va de marzo a septiembre. Las páginas del sitemap de fichas salen con `no-store` y sin copia de respaldo, de ahí el 503 en frío. **Resuelto en los PRs [#84](https://github.com/john2k2/comparador-hardware-argentina/pull/84) (última copia buena en el borde en lugar de 503), [#85](https://github.com/john2k2/comparador-hardware-argentina/pull/85) (sólo fichas indexables) y [#88](https://github.com/john2k2/comparador-hardware-argentina/pull/88) (lastmod).**
- **Enlaces internos:** cada ficha tenía unos 25 enlaces `/contacto?report=offer&…` (miles de URLs únicas que se pueden rastrear) y ningún enlace contextual a la categoría, las comparativas o las guías (PR #82 para los enlaces contextuales; los de reporte, [#86](https://github.com/john2k2/comparador-hardware-argentina/pull/86); los enlaces de guías y comparativas a la ficha canónica, [#87](https://github.com/john2k2/comparador-hardware-argentina/pull/87)). La guía de $1M enlaza `/product/cg-10535` (noindex) y 3 búsquedas noindex. La comparativa RTX 4060 vs RX 7600 enlaza `/product/netgaming-api-264135` (noindex).
- **Calidad del catálogo indexable (para la sesión de catálogo):** 1.027 de las 4.022 fichas del sitemap (26 %) son combos o equipos armados AMD/Intel clasificados fuera de «computadoras»: 295 en procesadores, 284 en periféricos, 219 en motherboards, 201 en placas de video, 20 en almacenamiento y 8 en RAM (`agrupado-procesadores-combo-…`). También hay categorías erradas en el propio id: un disco Seagate en fuentes, una RTX 5070 en periféricos, RAM Kingston en periféricos. El breadcrumb y la categoría del JSON-LD heredan ese error.
- **robots.txt:** Cloudflare antepone su bloque administrado con `Content-Signal`. Lighthouse lo marca como «directiva desconocida» (SEO 92 en lugar de 100). Google la ignora: es cosmético, y se apaga en el panel de Cloudflare si se quiere.
- **Rendimiento (para la sesión de diseño y rendimiento):** las fichas con muchas ofertas tienen TBT alto (820 ms en la del i5 12400F, con rendimiento 62). `/search` tarda 1,8 s en el primer byte y el primer pedido a `/ofertas` tardó 3,5 s. El LCP observado está entre 0,6 y 3,7 s; el de Lantern no sirve para juzgar arreglos.

## 3. Competencia: HardGamers (fuentes públicas, 03/12/2026)

El relevamiento completo, con 70 pedidos respetando su `Crawl-delay: 5`, está en las notas de la sesión. Lo esencial:

| | HardGamers | Nosotros |
|---|---|---|
| URLs en el sitemap | 47.801: 47.599 fichas (una por oferta y tienda), 60 marcas, 51 tiendas, 33 categorías y 29 notas de blog | 4.052: 4.022 fichas agrupadas por modelo, 10 categorías, 7 comparativas y 3 guías |
| Ficha | Title «{NOMBRE DEL FEED} - Precio $X en {Tienda} \| HardGamers» (91–123 car.). Canónica a la oferta de una tienda. Microdatos con una sola Offer, **sin JSON-LD**. Historial de 90 días y 6 «similares» | Agrupada entre tiendas, con AggregateOffer cuando hay precio de 24 h, historial, alertas y compatibilidad |
| Búsqueda | `noindex, nofollow` y 410 a bots | `noindex, follow` |
| Categorías | `/search?category=…` indexables, con bloque «Cómo elegir» de unas 470 palabras y 5 FAQ (sin FAQPage) | `/comparar/*`, con introducción y FAQPage |
| Tiendas y marcas | `/stores/{tienda}` y `/brands/{marca}` sin texto. Según Semrush (septiembre), son su principal entrada sin marca | No hay: `/tiendas/maximus` redirige a `/comparativa/comparar` |
| Contenido | Blog desde el 25/11: 8 guías migradas y 21 notas de «Hardy 🤖» (IA), noticias, requisitos de juegos y regalos | 3 guías de presupuesto, 7 comparativas y el armador |
| No tiene | Páginas por modelo (precio agregado), «X vs Y», «mejor X calidad precio», «qué X comprar para {CPU}», calculadora de fuente y landings de Hot Sale o Cyber Monday | Lo mismo, salvo 7 comparativas |

**Demanda en el autocompletado de Google para Argentina** (sin volúmenes, sólo señal de demanda): «rtx 5060 precio argentina», «rtx 5060 ti 16gb precio argentina», «rtx 5060 vs rx 9060 xt», «rx 9060 xt 16gb vs rtx 5060 ti 16gb», «rtx 5060 ti vs rtx 5070», «rtx 5070 vs rx 9070 xt», «ryzen 5 7600 vs 7600x», «ryzen 5 7600 vs ryzen 7 5700x», «ryzen 5 7600x vs ryzen 5 9600x», «mejor placa de video calidad precio 2026 / argentina», «mejor procesador para gaming calidad-precio / am4», «que placa de video comprar para ryzen 5 5600g / 5700x / 8600g», «que fuente necesito para una rtx 5060 / 5070», «presupuesto pc gamer 2026 / gama media», «cuanto sale armar una pc gamer argentina 2026», «fullh4rd opiniones», «mexx es confiable», «compra gamer es confiable», «grupo de ofertas hardware telegram» e «historial de precios cyber monday».

## 4. Contenido propuesto

| Página | Búsqueda objetivo (es-AR) | Evidencia | Tipo |
|---|---|---|---|
| Páginas por modelo: `/precio/rtx-5060`, `/precio/rx-9060-xt-16gb`, `/precio/ryzen-5-7600`… | «rtx 5060 precio argentina», «ryzen 5 7600x precio», «rtx 5070 precio» | 131 búsquedas de modelo con 0 clics (posición 15). HardGamers no tiene una URL indexable por modelo. La API ya trae `familyKey` (por ejemplo `cpu-family:ryzen5-7600`) | Programática, con precio en vivo, variantes, tiendas e historial |
| Comparativas nuevas: RTX 5060 vs RX 9060 XT, RTX 5060 Ti 16 GB vs RX 9060 XT 16 GB, RTX 5060 vs 5060 Ti, RTX 5070 vs RX 9070 XT, RTX 5060 Ti vs RTX 5070, Ryzen 5 7600 vs 7600X, Ryzen 5 7600 vs Ryzen 7 5700X, Ryzen 5 7600X vs 9600X | las mismas «X vs Y» | Autocompletado. Las «vs» ya suman 260 impresiones en 28 días con sólo 7 páginas. «ryzen 5 7600x vs ryzen 7 5700x» aparece en 4 variantes | Editorial con precios vivos y fuentes (plantilla existente) |
| «Mejor placa de video calidad precio (diciembre 2026)» y «Mejor procesador para gaming calidad-precio», revisadas cada mes | «mejor placa de video calidad precio 2026», «… argentina», «mejor procesador am4 para gaming» | Autocompletado. Nadie en Argentina lo cruza con precios de hoy | Guía de compra que se renueva cada mes |
| «Qué placa de video comprar para tu Ryzen 5 5600G / 5700X / 8600G / 5500» | «que placa de video comprar para ryzen …» | 9 variantes en el autocompletado | Semiprogramática: CPU, GPU, fuente y precio total |
| «Qué fuente necesito para una RTX 5060 / 5070 / RX 9060 XT» | «que fuente necesito para una rtx …», «calculadora de fuente» | Autocompletado. Sale de la potencia recomendada por el fabricante y de las fuentes en stock | Programática, sin estimar FPS ni cuellos de botella |
| Guías de presupuesto: renovar los títulos y sumar «PC gamer gama media 2026» y $1,5M | «pc de 1 millon de pesos», «presupuesto pc gamer 2026», «cuanto sale armar una pc gamer argentina 2026» | Las guías actuales están en posición 5,6–6,5 con CTR de 0,3–0,8 % | Editorial (reglas de `AGENTS.md`) |
| Páginas de tienda con datos verificables (catálogo, envíos, medios de pago, frescura) | «fullh4rd opiniones», «mexx es confiable», «venex opiniones» | Es la entrada sin marca de HardGamers. Hubo un piloto que se retiró | Programática, con indexación condicionada |
| Ofertas por Telegram (canal público de bajas, con `@ComparadorHardwareBot`) | «grupo de ofertas hardware telegram / whatsapp» | Autocompletado. El bot ya existe para las alertas | Distribución y marca |

## 5. Plan

### Mejoras rápidas

| # | Mejora | Impacto esperado | Esfuerzo | Estado |
|---|---|---|---|---|
| 1 | Títulos de ficha sin ruido, siglas correctas y sin «Generica»; JSON-LD sin Organization duplicada, categoría pública y marca omitida si es de relleno | CTR de fichas (hoy 0,7 %) y snippets más claros. El efecto grande llega cuando haya indexación (punto 4) | 0,5 día | [PR #80](https://github.com/john2k2/comparador-hardware-argentina/pull/80) |
| 2 | BreadcrumbList en guías y comparativas, igual al breadcrumb visible | Ruta en el resultado en lugar de la URL, en las 3 guías y las 7 comparativas (las dos secciones suman 2.957 impresiones en 28 días) | 0,5 día | [PR #81](https://github.com/john2k2/comparador-hardware-argentina/pull/81) |
| 3 | «Seguí comparando» en cada ficha: categoría, comparativas del modelo y guías | Las 4.022 fichas del sitemap pasan enlaces contextuales a las landings, guías y comparativas que están en posición 7–10 | 0,5 día | [PR #82](https://github.com/john2k2/comparador-hardware-argentina/pull/82) |
| 4 | Sitemap de fichas sin 503 (última copia buena o caché) y sólo con URLs indexables | Menos 5xx, más ritmo de rastreo y salida de parte de las 1.860 «descubiertas» | 1 día | [#84](https://github.com/john2k2/comparador-hardware-argentina/pull/84), [#85](https://github.com/john2k2/comparador-hardware-argentina/pull/85) y [#88](https://github.com/john2k2/comparador-hardware-argentina/pull/88) (sesión `seo-rastreo`) |
| 5 | `nofollow` o `Disallow: /contacto?` para los enlaces de reporte, y guías y comparativas que enlacen la ficha canónica | Rastreo concentrado en páginas indexables | 0,5 día | [#86](https://github.com/john2k2/comparador-hardware-argentina/pull/86) y [#87](https://github.com/john2k2/comparador-hardware-argentina/pull/87) (sesión `seo-rastreo`) |
| 6 | Después del deploy: reenviar el sitemap en Search Console y validar el arreglo de «Error de servidor (5xx)» | Google vuelve a medir antes | 10 min (Jonathan) | Pendiente |
| 7 | Títulos de guías que nombran la búsqueda real («PC gamer de 1 millón de pesos: armado y precios de diciembre») | Las 3 guías suman 1.521 impresiones en 28 días, con CTR de 0,3–0,8 % en posición 5,6–6,5: con 2–3 % serían 30–45 clics por mes en lugar de 8 | 0,5 día | Propuesta (la fecha visible exige la revisión semanal) |
| 8 | `/comparar/procesadores`: medir el título del PR #46 (desplegado alrededor del 03/12) antes de volver a tocarlo, y llevar el comparador A/B a la primera pantalla | 1.798 impresiones con CTR de 0,3 % | Medición el 01/01/2027 | Para diseño y UX |
| 9 | Logo de Organization cuadrado (hoy usa la imagen social de 1.200×630) | Logo correcto en el panel de Google | 0,2 día | Propuesta |

### Apuestas grandes

| # | Apuesta | Impacto esperado | Esfuerzo | Dueño |
|---|---|---|---|---|
| A | **Frescura guiada por la demanda:** refrescar primero las fichas con impresiones en Search Console (526) y las familias más buscadas. Hoy, 46 de 60 fichas de la muestra no tienen precio de 24 h, y por eso no publican `Product` (2 fragmentos válidos en todo el sitio) | Alto: hace elegibles los resultados enriquecidos con precio y mejora la descripción. Es la condición para que el resto rinda | Medio (la importación de Analytics ya promueve interés) | Catálogo |
| B | **Catálogo indexable limpio:** sacar del índice o reclasificar los 1.027 combos (26 % del sitemap) que están en categorías de piezas, las categorías erradas y la marca «Generica» | Alto: menos páginas pobres, breadcrumbs correctos y más presupuesto de rastreo | Medio | Catálogo |
| C | **Páginas por modelo** («RTX 5060: precio en Argentina»), que agrupan variantes y tiendas con historial y enlazan a las fichas | Alto: es la demanda más grande del mercado, hoy tenemos 0 clics y HardGamers no la cubre | Alto (2–3 semanas) | Crecimiento y catálogo |
| D | **8 comparativas actuales** (§4) con precio vivo y fuentes, y renovación de las 7 actuales | Medio: suma sobre 260 impresiones «vs» en 28 días | Medio (la verificación editorial es por página) | Crecimiento |
| E | **Guías de compra:** «mejor X calidad precio» mensual, «qué placa de video comprar para {CPU}» y «qué fuente necesito para {GPU}» | Medio a alto | Medio a alto | Crecimiento |
| F | **Páginas de tienda** con datos verificables e indexación condicionada (seis o más productos frescos) | Medio: es la entrada sin marca de HardGamers | Medio (requiere la decisión de reabrir el piloto) | Crecimiento (decide Jonathan) |
| G | **Marca y distribución:** canal de Telegram de bajas, página de Hot Sale 2027 (mayo) con historial y difusión en grupos | Medio: hoy las búsquedas de marca son prácticamente cero | Bajo a medio | Crecimiento |

**Orden recomendado:** 1→6 (ya en curso), después A y B en paralelo con el equipo de catálogo, y recién entonces C y D. Publicar páginas por modelo o comparativas mientras el 16 % del rastreo da 5xx y las fichas no tienen precio reciente desperdicia el esfuerzo.

## 6. Qué medir

- **Línea base (28 días al 01/12):** 277 clics, 10.500 impresiones, CTR 2,6 %, posición 8,5. 2.380 páginas indexadas, 1.860 descubiertas sin indexar, 16 % de 5xx en el rastreo y 2 fragmentos de producto válidos. Fichas: 11 clics y 1.509 impresiones.
- **Cada semana:** 5xx en estadísticas de rastreo (objetivo menos del 1 %), «Descubierta: actualmente sin indexar» y fragmentos de producto válidos.
- **28 días después del deploy de los PRs #80 a #82** (alrededor de principios de enero): clics y CTR por tipo de página con la misma tabla del §1. Con estas cifras, informar cantidades y no hablar de significancia estadística.

## Limitaciones

- Search Console muestra 659 consultas visibles, que suman 87 de los 277 clics. Las estadísticas de rastreo son una muestra de hasta 1.000 filas.
- Lighthouse es de laboratorio: el LCP simulado no sirve para juzgar arreglos. No hay datos de campo de Core Web Vitals.
- El autocompletado no da volúmenes. Los datos de HardGamers salen de 2 a 4 ejemplos por tipo de página, y la estimación de Semrush es de septiembre (informe `competencia-hardgamers-2026-09-21`).
- Las muestras de fichas (60 para indexación y 40 para títulos) son aleatorias, sobre el sitemap del 03/12.
