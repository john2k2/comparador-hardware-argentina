#!/bin/sh
# Un único productor y recibos privados. Se instala detenido hasta el corte.
set -eu
umask 077
mode=${1:-}
case "$mode" in adaptive|guides|priority|requested|offers) ;; *) exit 64 ;; esac
root=/opt/comparador-catalog
test -f "$root/updater-enabled"
# Ofertas sólo lee el catálogo y publica su propia entrada de caché. No ocupa
# el candado, la imagen ni el nombre de contenedor del barrido de tiendas.
job=comparador-refresh
image=comparador-web:runner
if [ "$mode" = offers ]; then
  job=comparador-offers
  image=comparador-web:offers
fi
exec 9>"/run/lock/$job.lock"
flock -n -E 75 9
# Imagen del barrido: tag fijo que apunta a una imagen web ya desplegada y verificada (04/12/2026).
# Actualizar = docker tag comparador-web:web-<sha> comparador-web:runner (conservar la anterior con
# un tag de fecha para volver atrás). deploy-catalog-web.sh no lo cambia: sólo construye la web.
# En minúsculas: catalog-runner.mjs sólo acepta /receipts/[a-z0-9_-]+.json.
stamp=$(date -u +%Y%m%dt%H%M%Sz)
name="${mode}-${stamp}"
docker run --rm --name "${job}-job" --memory=1536m --cpus=1.5 --pids-limit=256 \
  --cap-drop=ALL --security-opt=no-new-privileges:true \
  --network=comparador_web_egress --network=comparador_catalog_private \
  --log-driver=json-file --log-opt=max-size=10m --log-opt=max-file=2 \
  --mount "type=bind,src=$root/secrets/runner-runtime.json,dst=/run/private/runner-runtime.json,readonly" \
  --mount "type=bind,src=$root/receipts,dst=/receipts" \
  "$image" node scripts/vps/catalog-runner.mjs "$mode" "/receipts/$name.json"
