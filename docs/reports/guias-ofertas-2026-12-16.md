# Revisión de las guías del 16 de diciembre de 2026

Corte de las 19:02 a las 19:07 de Argentina. Las tres páginas públicas mostraron armados incompletos. La propuesta de $3 millones alcanzó siete ofertas en una prueba local con 16 GB de RAM. La guía publicada sigue indicando 32 GB. Antes de cambiar esa recomendación hay que decidir si conviene reducir la memoria y volver a validar las siete ofertas guardadas en el catálogo.

| Guía | Producción | Prueba local con alternativas | Margen disponible hasta el tope editorial |
|---|---:|---:|---:|
| [1 millón](https://www.comparador-hardware.com.ar/guia/pc-gamer-1-millon) | 3/7 · $630.248 | 6/7 · $903.947 | $196.053 para RAM |
| [2 millones](https://www.comparador-hardware.com.ar/guia/pc-gamer-2-millones) | 5/7 · $2.067.868 | 6/7 · $1.986.877 | $213.123 para RAM |
| [3 millones](https://www.comparador-hardware.com.ar/guia/pc-gamer-3-millones) | 5/7 · $2.270.148 | 7/7 · $2.912.035 | $387.965 |

Los importes son ARS. Solo se sumaron piezas aceptadas. El margen del 10 % se aplica a las guías editoriales. Envío, armado, licencia y periféricos quedan aparte. Las seis comprobaciones en Chrome a 390 y 1366 px dieron HTTP 200, con tantos enlaces de compra como piezas informadas, sin desborde horizontal ni excepciones de JavaScript.

## Por qué faltan piezas

- La [corrida de las 18:11](https://github.com/john2k2/comparador-hardware-argentina/actions/runs/49905917218) señaló ocho faltantes. En las tres guías faltaban RAM y gabinete. En la de $1 millón faltaban también fuente y SSD.
- El [catálogo de CompraGamer](https://static.compragamer.com/productos) devolvió 1.542 registros. La Mancer Vant S 21515 figuraba con stock cero. No aparecieron el Antec VX310 18607, la fuente Antec 18257, el SSD 17143, la memoria outlet 22848 ni el kit KLEVV 21565. La ausencia en el feed no acredita agotamiento. El [SSD anterior](https://www.comparador-hardware.com.ar/api/products?id=cg-17143) tenía una observación sin stock del 15/12.
- La [Hiksemi Hiker de Gaming Point](https://gamingpoint.com.ar/componentes-de-pc/memorias-ram/memoria-ram-hiksemi-hiker-16gb-ddr4-udimm-3200mhz-44221.html) figuró a $192.753 con stock a las 19:04:36. Tanto la [ficha del catálogo](https://www.comparador-hardware.com.ar/api/products?id=gamingpoint-api-44221) como la revisión local dejaron la identidad pendiente (`needs-review`, `provider-unavailable`). El código HSC416U32Z1 16G coincide, pero el título no acredita todos los atributos del módulo. Queda fuera de ambos subtotales. No encontré otra DDR4 de 16 GB validada dentro del margen en la muestra consultada.
- El [gabinete de Aura Gamer](https://auragamer.com.ar/producto/gabinete-gamer-gigabyte-c102g-m-atx-white/) usado el 12/12 marcó sin stock. Space informó una sola unidad. Conviene incluir su referencia `spacevideojuegos-475307-gabinete-gigabyte-c102g-glass-m-atx-mid-tower-white-ice-x2-fan` en la próxima revisión y comprobar que el planificador alcance la publicación.

## Prueba de sustituciones

Partí del [borrador local del 12/12](guias-ofertas-2026-12-12.md). Para 1 y 2 millones probé en memoria el Patriot P210 de 512 GB (`noxie-api-26816`), la Hiksemi y el C102G blanco. En la segunda guía esto reduce el almacenamiento de 1 TB NVMe a 512 GB SATA. Mantener el NV3 y sumar el gabinete de Space deja solo $51.132 para la RAM. En la tercera usé el kit Corsair del borrador. Con las otras seis piezas, un kit de 32 GB tendría que costar hasta $948.852. Las opciones vigentes de 32 GB consultadas superaban ese límite.

Las lecturas con `fetchKnownOffer` y la revisión de identidad con `reviewProductOffers` alimentaron `resolveLiveGuideSlots` sin escribir en la base. Se conservaron los horarios de las ofertas, la ventana de tres horas, los controles de variante, stock y compatibilidad y el límite de cada guía. No se publicaron selecciones ni se disparó una actualización.

| Guías | Pieza y tienda | Referencia observada | ARS | Condición | Hora argentina |
|---|---|---|---:|---|---|
| 1 M | [Ryzen 5 5500 con Wraith Stealth · BLACK](https://black.com.ar/procesadores/procesadores-amd/procesador-amd-ryzen-5-5500-4.2ghz-turbo-am4-+-wraith-stealth-cooler-197389.html) | 100-100000457BOX | 235.649 | Especial | 19:04:07 |
| 2 M | [Ryzen 7 5700 con Wraith Stealth · CompraGamer](https://compragamer.com/producto/Procesador_AMD_Ryzen_7_5700_4_6GHz_Turbo_AM4_Wraith_Stealth_Cooler_15474) | 100-100000743SBX | 250.306 | Depósito o transferencia | 19:04:06 |
| 3 M | [Ryzen 5 7600 con Wraith Stealth · CompraGamer](https://compragamer.com/producto/Procesador_AMD_Ryzen_5_7600_5_1GHz_Turbo_AM5_Wraith_Stealth_Cooler_14309) | 100-100001015BOX | 364.177 | Depósito o transferencia | 19:04:06 |
| 1 M | [ASRock Arc A380 Challenger ITX OC 6 GB · Mexx](https://www.mexx.com.ar/productos-rubro/placas-de-video/51272-placa-de-video-intel-arc-a380-6gb-asrock-challenger-itx-oc.html) | A380 CLI 6GO | 269.999 | Mejor precio publicado | 19:04:13 |
| 2 M, 3 M | [ASRock RX 9060 XT Challenger OC 16 GB · CompraGamer](https://compragamer.com/producto/Placa_de_Video_Asrock_Radeon_RX_9060_XT_16GB_GDDR6_Challenger_OC_17960) | RX 9060XT CL 16GO | 1.259.990 | Depósito o transferencia | 19:04:06 |
| 3 M | [Corsair Vengeance DDR5 5200 CL40, 2 × 8 GB · Gaming Point](https://gamingpoint.com.ar/componentes-de-pc/memorias-ram/memoria-ram-udimm-corsair-vengeance-16gb-ddr5-5200mhz-cl40-1.25v-2-x-8gb-amd-expo-grey-44446.html) | CMK16GX5M2B5200Z40 | 560.887 | Especial, poco stock | 19:04:39 |
| 1 M, 2 M | [Patriot P210 SATA 512 GB · Noxie Store](https://noxiestore.com/almacenamiento/ssd/disco-solido-ssd-512gb-patriot-p210-sata-26816.html) | 9SE00098-P210S512G25 | 126.999 | Especial | 19:05:06 |
| 3 M | [Kingston NV3 M.2 NVMe 1 TB · SCP Hardstore](https://www.scphardstore.com/producto/disco-ssd-m-2-kingston-1tb-nv3-snv3s-nvme-gen4/) | SM242 de tienda | 288.990 | Efectivo, depósito o transferencia | 19:04:25 |
| 1 M, 2 M | [ASRock B550M-HDV · CompraGamer](https://compragamer.com/producto/Mother_Asrock_B550M_HDV_DDR4_AM4_10535) | B550M-HDV | 124.600 | Depósito o transferencia | 19:04:06 |
| 3 M | [MSI B650M Gaming WiFi · BracaTech](https://bracatech.com.ar/componentes-pc/motherboards/mother-msi-b650m-gaming-wifi-ddr5-am5-serie-7000-8000-2157-179291.html) | B650M GAMING WIFI DDR5 | 213.009 | Especial | 19:04:33 |
| 1 M | [Raptor Volt 650 W Bronze · MyM Computación](https://mymcomputacion.com/fuente/certificada/fuente-certificada-raptor-volt-650w-80-plus-bronze-zu-atx65xy-190662.html) | ZU-ATX65XY | 65.700 | Efectivo, transferencia o depósito | 19:05:03 |
| 2 M, 3 M | [ASRock Steel Legend 750 W Gold · CompraGamer](https://compragamer.com/producto/Fuente_Asrock_750W_80_Plus_Gold_Steel_Legend_Full_Modular_ATX_3_1_PCIe_5_1_Cybenetics_Platinum_18173) | SL-750G | 143.982 | Depósito o transferencia | 19:04:06 |
| 1 M, 2 M, 3 M | [Gigabyte C102G Glass White Ice con dos ventiladores · Space](https://spacegamer.com.ar/475307-componentes-de-pc-gigabyte-gabinete-c102g-glass-m-atx-mid-tower-white-ice) | 475307 de tienda | 81.000 | Efectivo o transferencia, última unidad | 19:05:54 |

El precio especial puede depender del medio de pago. En Space se verificó en Chrome el precio de contado y el aviso de última unidad. En SCP se observó el precio especial y el código de tienda SM242. Los códigos de tienda no sustituyen los del fabricante.

## Compatibilidad a confirmar antes de publicar

- Los dos equipos AM4 requieren DDR4 de escritorio, cooler incluido, BIOS compatible de la [B550M-HDV](https://www.asrock.com/mb/AMD/B550M-HDV/index.asp#CPU), cable de datos y alimentación SATA. Para la Arc A380 verificar [Resizable BAR](https://www.intel.com/content/www/us/en/support/articles/000091128/graphics/intel-arc-dedicated-graphics-family.html) y el conector de 8 pines de la Raptor. Para el Ryzen 7 5700 comprobar [BIOS P2.10 o posterior](https://www.asrock.com/support/cpu.asp?s=AM4&u=693).
- En AM5, el kit de 2 × 8 GB ocupa ambas ranuras de la [MSI B650M Gaming WiFi](https://www.msi.com/Motherboard/B650M-GAMING-WIFI/Specification). Revisar BIOS y estabilidad antes de EXPO. No se acredita QVL para ninguna selección.
- El [C102 Glass Ice](https://www.gigabyte.com/PC-Case/GB-C102GI-GLOBAL/sp) admite mATX, GPU de hasta 410 mm y fuente de hasta 200 mm. La [RX 9060 XT Challenger OC](https://www.asrock.com/Graphics-Card/AMD/Radeon%20RX%209060%20XT%20Challenger%2016GB%20OC/) de 249 mm usa un conector de 8 pines. La [SL-750G](https://www.asrock.com/Power-Supply/SteelLegend/SL-750G/) de 150 mm aporta PCIe 6+2 y EPS 4+4. Verificar el cable de 220 V por separado.
