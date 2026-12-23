# Lectura de Ofertas

El Worker principal pide una sola fila privada de `api_cache_entries` con la clave `offers:canonical-v1`. El proceso Node del VPS conserva la selección de hasta 150 candidatos y el cálculo por ficha de #155. Guarda los datos de presentación de las bajas válidas y, si cabe, el fragmento autenticado de las primeras 60. La página toma las primeras 60 después de retirar las que perdieron el mínimo vigente o la segunda tienda en las últimas 24 horas.

Cada cinco minutos, el trabajo `offers` lee el catálogo existente y actualiza la fila al terminar todos los lotes. Tiene un límite de 90 segundos y usa su propio candado e imagen. No consulta comercios ni renueva observaciones. Puede haber diferencias con la ficha si cambian precio o stock entre cortes. El documento público conserva su caché de 60 segundos.

Si el trabajo falla, la última muestra vence a los 15 minutos de su generación. Una fila ausente, dañada o vencida muestra el aviso de indisponibilidad. Una muestra válida sin resultados muestra el mensaje de cero bajas. El lector jamás repite el cálculo en Cloudflare.

## Orden de activación para una publicación futura

1. Antes de fusionar, comprobar que el VPS conserva las funciones de #155 y que el Worker principal tiene el cliente privado del catálogo. Usar una imagen del commit revisado construida con `scripts/vps/Dockerfile` y etiquetada `comparador-web:offers`. Conservar las imágenes web y de barrido actuales.
2. Instalar la versión del PR de `scripts/vps/run-catalog-job.sh` en `/usr/local/sbin/comparador-catalog-job` y el nuevo `scripts/vps/comparador-offers.timer` junto a la plantilla existente `comparador-refresh@.service`. Recargar systemd. El proceso usa el montaje privado del runner existente.
3. Ejecutar `comparador-refresh@offers.service` una vez. Revisar el recibo `offers-*.json` y comprobar en la base la clave, el vencimiento y los importes. Habilitar el timer y verificar que el siguiente corte avanza. Sin muestra válida, mantener el Worker estable.
4. Luego de la publicación, contrastar las fichas finales y sus tiendas. Medir al menos tres ciclos completos de caché de /ofertas, registrar estado, contenido y tiempos de servidor y caché. Un HTTP 200 con aviso de indisponibilidad no acredita éxito.
5. Ante una regresión, restaurar la versión estable del Worker anterior a #155. Detener el timer de Ofertas si corresponde. La fila vence sola. No hace falta retirar funciones SQL ni alterar los otros procesos.

## Corte de comprobación del 19/12/2026 a las 21:15 de Argentina

Lectura de catálogo e historial de producción sin escrituras. Se reprodujeron localmente 101 candidatos, 1.617 filas relacionadas y 1.211 publicaciones con 97 referencias. De 74 bajas, las primeras 60 coincidieron en orden y contenido con #155. El 7900X a $620.000 quedó en el puesto 45 frente a un típico de $684.689,67. El 7600X a $360.191 superó los $358.999,12 típicos y quedó fuera.

En el ensayo local, los JSON de candidatos y relacionados sumaron 4.730.093 bytes antes de contar las RPC. El nuevo payload ocupó 31.993 bytes. Con un servidor HTTP local que reprodujo las respuestas y recibió la escritura en memoria, el productor hizo nueve lecturas y una escritura. El lector hizo una consulta por visita en 25 repeticiones. Estas medidas excluyen la red de producción y el render de Next.js.

## Documento de Ofertas con caché fría

El 19/12/2026, después de fusionar #156 y #157, la muestra seguía vigente pero Cloudflare registró `exceededCpu` al servir HTML. Se restauró el Worker anterior a #155 y se deshabilitó el timer de Ofertas. Antes de una próxima publicación comprobar la versión de la imagen y retomar los pasos de activación anteriores. No hay cambios de esquema. El campo opcional `prepared` conserva la compatibilidad con los lectores que sólo consumen `cards`.

El build genera `__public-documents/ofertas.json` con el diseño de Next, sus recursos y su política CSP, sin consultar precios. Verifica que haya un único espacio para la lista. En el Worker, GET y HEAD de los dominios públicos comparten una clave por host y versión. Las consultas con UTM y la navegación de Next también reciben el documento público. Al cambiar el contenido para personalizarlo o añadir filtros habrá que revisar esta clave. Las cabeceras de sesión y los parámetros del visitante nunca se envían al catálogo.

Wrangler incluye el JSON generado en el paquete del Worker. Al iniciar cada instancia se valida y se divide la plantilla una vez. En un fallo de caché sólo se solicita una fila de PostgREST. Sólo después de validar las fechas, las tiendas y los enlaces se generan las primeras 60 tarjetas y el ItemList de hasta 30 elementos. Cada respuesta renueva el nonce del documento. La caché interna dura hasta 60 segundos y se acorta si antes vence la muestra, el mínimo o su segunda tienda. Sin muestra utilizable se entrega el aviso sin guardarlo. Si falta el JSON, el empaquetado falla. Una plantilla inválida devuelve 502 sin caché. Ningún caso deriva a un render completo de Next en el Worker de producción.

### Fragmento preparado en el productor

La tarea de Ofertas arma las tarjetas y el ItemList sólo después de validar la muestra. Autentica el fragmento y sus dos fechas con HMAC-SHA256, derivando una clave específica de la versión desde el secreto privado del catálogo. La verificación ocurre antes de insertar el contenido en la plantilla. El script se abre con el nonce de la plantilla y cada respuesta lo renueva. El HTML preparado nunca incluye la clave, la firma ni un nonce de autorización.

Antes de una publicación futura hay que reconstruir la imagen de Ofertas con este cambio. Verificar que productor y Worker usen el mismo secreto de servicio sin exponer su valor. Comprobar la renovación de la fila y `X-Comparador-Offers: prepared` con bajas reales. El productor anterior sigue funcionando, pero no aporta la mejora completa de CPU. Al cambiar el formato de las tarjetas, actualizar la versión en la derivación de la clave.

Si la firma no coincide, falta el campo, se rota la clave o vence una observación, el Worker descarta el fragmento y vuelve a validar las tarjetas de la misma fila. El encabezado indica `snapshot` en este caso y para la lista vacía, o `unavailable` sin una muestra válida. El productor omite el fragmento si la fila supera 220.000 caracteres serializados, dejando margen para la respuesta de PostgREST. La reversión puede usar el lector anterior sin borrar la muestra.

### Ensayo aislado del 19/12/2026 a las 22:46 de Argentina

Se usaron consultas de sólo lectura al catálogo y al historial. Con 99 candidatos, 1.581 filas relacionadas y 1.184 publicaciones se obtuvieron 71 bajas. Un servidor HTTP local reprodujo la fila de 30.387 bytes de payload sin modificar los importes ni las fechas. El 7900X figuró a $620.000 frente a $684.689,67 típicos. El 7600X quedó fuera de las bajas. Se compararon el texto, fecha, precio y enlaces de las 60 tarjetas y las 30 entradas de datos estructurados con main en ef585c9.

| Ejecución local | CPU media del proceso por lectura | Mediana HTTP local | HTML descargado |
|---|---:|---:|---:|
| main, parámetro sin caché | 24,4 ms | 32,2 ms | 358.811 bytes |
| Plantilla, clave nueva en cada solicitud | 8,1 ms | 10,0 ms | 193.942 bytes |
| Plantilla, documento en caché | 4,5 ms | 7,9 ms | 193.942 bytes |

Cada fila mide 100 solicitudes en serie a Wrangler local después de dos lecturas de preparación. Para provocar fallos de caché se envolvió el Worker sólo en el ensayo con una versión aleatoria en CF_VERSION_METADATA.id por petición. Se comprobaron las 100 lecturas del catálogo y las cero lecturas del tramo caliente. La CPU es la diferencia en tiempo de usuario y sistema del proceso workerd de la aplicación en /proc, dividida por 100. Se excluyó el proceso auxiliar de Wrangler.

En otro ensayo, 15 procesos nuevos de workerd ejecutaron el paquete de producción compilado en seco. Se simuló ASSETS con la plantilla del build, sin clave de versión ni caché compartida, y se leyó la misma fila por HTTP local. El tiempo de CPU del hilo principal para la primera petición, medido con schedstat, tuvo mediana de 4,9 ms y máximo de 9,27 ms. En una iteración previa hubo un pico de 14,74 ms. Estas mediciones locales no equivalen a la CPU facturada por Cloudflare. Al publicar, contrastar los registros del Worker, el número de tarjetas y la URL habitual sin caché y con parámetros durante varios vencimientos. Un promedio bajo por sí solo no descarta errores 1102.

### Ajuste de CPU del 19/12/2026 a las 23:21 de Argentina

Se repitió la prueba de primera solicitud del hilo principal con un proceso workerd nuevo por pedido. La muestra real de las 23:12:41 tenía 102 candidatos y 72 bajas vigentes. Se usó el mismo contenido sin renovar las fechas. Antes del ajuste, 3 de 20 lecturas superaron los 10 ms, con mediana de 8,45 ms y máximo de 13,68 ms. Una versión intermedia todavía llegó a 17,29 ms.

Se evitó pasar por manejadores ajenos a Ofertas, repetir la comprobación de alta de una misma tienda y procesar parámetros en enlaces simples. La salida de precios positivos y fechas recientes de Argentina se arma sin inicializar formateadores regionales por petición. Se mantiene la validación de cada destino, la condición de frescura y el nonce individual.

| Primera solicitud tras el ajuste | Procesos | Mediana CPU | Máximo CPU |
|---|---:|---:|---:|
| /ofertas | 12 | 5,78 ms | 7,21 ms |
| /ofertas?utm_source=instagram&utm_campaign=ofertas | 12 | 5,49 ms | 8,69 ms |

Los 24 documentos devolvieron HTTP 200 y coincidieron con la versión anterior en texto, importes, fechas y enlaces de 60 tarjetas y 30 entradas de ItemList. La medición aislada usa la plantilla del build y un adaptador HTTP local, sin caché compartida. No incluye el servicio de caché real de Cloudflare ni acredita un máximo futuro.

### Primera solicitud con escritura en caché

Al incluir una Cache API simulada con versión, fallo de lectura y consumo completo del cuerpo de la escritura en waitUntil, 4 de 20 procesos de la revisión fb59be7 superaron los 10 ms, con un máximo de 17,83 ms. Se pasaron las utilidades repetidas a clases CSS de Ofertas y se reutilizó el ID codificado en cada tarjeta. En la misma plantilla y muestra el documento pasó de 193.942 a 151.323 bytes.

Al repetir el ensayo ampliado, 10 procesos sin parámetros midieron 5,84 ms de mediana y 8,62 ms de máximo. Otros 10 con UTM midieron 5,92 ms de mediana y 6,71 ms de máximo. Los 20 dieron HTTP 200 con la misma información y los mismos destinos. Se comprobó una consulta a la caché y una escritura con cuerpo por proceso. Estos valores incluyen el adaptador local de la prueba. Verificar la CPU real y los resultados de la caché en Cloudflare cuando se autorice publicar.
