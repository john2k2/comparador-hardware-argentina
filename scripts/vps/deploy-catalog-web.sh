#!/usr/bin/env bash
# Despliega búsqueda, fichas y guías (contenedor web del VPS) junto con sus archivos estáticos
# (Worker del catálogo, comparador-catalogo-mac). Correr desde Git Bash en la PC con la clave del VPS.
#
# Por qué existe (28/11/2026): el Worker del catálogo sirve /_next/static desde una copia propia
# (tmp/vps-cloudflare-assets). Cambiar sólo el contenedor dejó el HTML pidiendo archivos de otro
# build: 404 en los chunks y páginas sin la parte interactiva durante ~1,5 h.
#
# Orden: build en el VPS → sumar sus estáticos a la copia (sin borrar los viejos, que usan las
# páginas cacheadas) → comprobar que la copia cubre lo publicado → Worker (dry-run y deploy) →
# candidata aislada validada → cambio del contenedor validado → Chrome real sobre las páginas.
# Si la validación o la prueba con Chrome fallan, el contenedor vuelve a la imagen anterior.
#
# Uso: scripts/vps/deploy-catalog-web.sh            (despliega origin/main)
#      SKIP_WORKER=1 scripts/vps/deploy-catalog-web.sh   (sólo si los estáticos ya están publicados)
set -euo pipefail

REPO="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$REPO"
KEY_DIR="$HOME/.codex/credentials/contabo-comparador"
IP=$(grep -oE 'root@[0-9.]+' tmp/restore-contabo-access.ps1 | head -1 | cut -d@ -f2)
[ -n "$IP" ] || { echo "No encontré la IP del VPS" >&2; exit 1; }
ASSETS=tmp/vps-cloudflare-assets
[ -d "$ASSETS/_next/static" ] || { echo "Falta $ASSETS: es la copia de estáticos del Worker del catálogo" >&2; exit 1; }
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
ssh_vps() { (cd "$KEY_DIR" && ssh -i id_ed25519 -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=known_hosts root@"$IP" "$@"); }
scp_vps() { (cd "$KEY_DIR" && scp -q -i id_ed25519 -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=known_hosts "$@"); }

git fetch -q origin main
SHA=$(git rev-parse --short origin/main)
TAG="comparador-web:web-$SHA"
echo "== 1. Build $TAG en el VPS"
git archive --format=tar.gz -o "$WORK/src.tar.gz" origin/main
ssh_vps "rm -rf /root/comparador-build-$SHA && mkdir -p /root/comparador-build-$SHA"
scp_vps "$WORK/src.tar.gz" root@"$IP":/root/comparador-build-$SHA/src.tar.gz
ssh_vps "set -e; cd /root/comparador-build-$SHA && tar xzf src.tar.gz && rm src.tar.gz && nice -n 10 docker build -q -t $TAG -f scripts/vps/Dockerfile . | tail -1
  docker rm -f static-extract >/dev/null 2>&1 || true; docker create --name static-extract $TAG >/dev/null
  rm -rf /root/static-$SHA && mkdir -p /root/static-$SHA/_next && docker cp static-extract:/app/.next/static /root/static-$SHA/_next/static
  docker rm static-extract >/dev/null; tar czf /root/static-$SHA.tgz -C /root/static-$SHA _next"
scp_vps root@"$IP":/root/static-$SHA.tgz "$WORK/static.tgz"

echo "== 2. Estáticos: sumar sin borrar"
mkdir -p "$WORK/static" && tar xzf "$WORK/static.tgz" -C "$WORK/static"
before=$(find "$ASSETS" -type f | wc -l)
cp -rn "$WORK/static/_next/." "$ASSETS/_next/"
echo "archivos: $before -> $(find "$ASSETS" -type f | wc -l)"
NEW_CHUNK=$(cd "$WORK/static" && find _next/static/chunks -name '*.js' | head -1)

echo "== 3. La copia cubre lo que piden hoy las páginas publicadas"
python -I - "$ASSETS" <<'PY'
import re, sys, os, time, urllib.request
assets = sys.argv[1]
paths = set()
for p in ['/product/agrupado-procesadores-amd-ryzen-5-7600-am5-6go3j', '/search?q=rtx%205060', '/guia/pc-gamer-1-millon', '/comparativa/comparar']:
    html = urllib.request.urlopen(urllib.request.Request('https://www.comparador-hardware.com.ar' + p, headers={'User-Agent': 'Mozilla/5.0'}), timeout=40).read().decode('utf-8', 'replace')
    paths |= set(re.findall(r'/_next/static/[A-Za-z0-9_\-~]+(?:/[A-Za-z0-9_\-~.]+)*?\.(?:js|css|woff2)', html)); time.sleep(1)
missing = [p for p in sorted(paths) if not os.path.isfile(assets + p)]
print(len(paths), 'referenciados,', len(missing), 'faltan')
if missing:
    print('\n'.join(missing[:10])); sys.exit('ASSETS_INCOMPLETOS: publicar el Worker borraría archivos en uso')
PY

if [ "${SKIP_WORKER:-0}" != 1 ]; then
  echo "== 4. Worker del catálogo"
  npx wrangler deploy -c wrangler.vps-catalog.jsonc --dry-run > "$WORK/dry.txt" 2>&1 || { cat "$WORK/dry.txt"; exit 1; }
  npx wrangler deploy -c wrangler.vps-catalog.jsonc 2>&1 | grep -E 'Uploaded|Deployed|Current Version|rror'
  sleep 10
  code=$(curl -s -o /dev/null -w '%{http_code}' "https://www.comparador-hardware.com.ar/$NEW_CHUNK")
  [ "$code" = 200 ] || { echo "El chunk nuevo /$NEW_CHUNK responde $code: no cambio el contenedor" >&2; exit 1; }
  echo "chunk nuevo responde 200"
fi

echo "== 5. Candidata aislada y cambio del contenedor"
ssh_vps "bash -s" <<EOF
set -u
cd /opt/comparador-catalog
docker rm -f comparador-web-candidate >/dev/null 2>&1 || true
docker run -d --name comparador-web-candidate --memory=1536m --cpus=1.0 --pids-limit=256 --cap-drop=ALL --security-opt=no-new-privileges:true \
  --network comparador_catalog_private -v /opt/comparador-catalog/secrets/web-runtime.json:/run/private/web-runtime.json:ro \
  -v /opt/comparador-catalog/secrets/origin-token:/run/private/origin-token:ro $TAG >/dev/null
docker network connect comparador_web_egress comparador-web-candidate
CIP=\$(docker inspect -f '{{(index .NetworkSettings.Networks "comparador_catalog_private").IPAddress}}' comparador-web-candidate)
ok=\$(python3 check-private-web.py --base-url "http://\$CIP:3100" --receipt web-candidate-$SHA.json 2>&1 | tail -1 | grep -c '"status": "passed"')
docker rm -f comparador-web-candidate >/dev/null
[ "\$ok" = 1 ] || { echo CANDIDATA_FALLO; exit 3; }
cp web-compose.yaml web-compose.yaml.before-$SHA
sed -i -E 's#^(\s*image: ).*#\1$TAG#' web-compose.yaml
docker compose -f web-compose.yaml up -d web 2>&1 | tail -1
if python3 check-private-web.py --receipt web-validation-$SHA.json 2>&1 | tail -1 | grep -q '"status": "passed"'; then echo SITIO_OK; else
  cp web-compose.yaml.before-$SHA web-compose.yaml; docker compose -f web-compose.yaml up -d web 2>&1 | tail -1; echo SITIO_FALLO_REVERTIDO; exit 4; fi
EOF

echo "== 6. Chrome real sobre las páginas públicas"
sleep 15
if ! node scripts/vps/check-public-pages.mjs; then
  echo "Falla con Chrome: vuelvo el contenedor a la imagen anterior" >&2
  ssh_vps "cd /opt/comparador-catalog && cp web-compose.yaml.before-$SHA web-compose.yaml && docker compose -f web-compose.yaml up -d web 2>&1 | tail -1"
  exit 5
fi
echo "DEPLOY_OK $TAG"
