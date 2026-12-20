# Lectura de Ofertas

El Worker principal pide una sola fila privada de `api_cache_entries` con la clave `offers:canonical-v1`. El proceso Node del VPS conserva la selección de hasta 150 candidatos y el cálculo por ficha de #155. Guarda sólo los datos de presentación de las bajas válidas. La página toma las primeras 60 después de retirar las que perdieron el mínimo vigente o la segunda tienda en las últimas 24 horas.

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
