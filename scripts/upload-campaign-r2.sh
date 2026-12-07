#!/usr/bin/env bash
# Sube los assets de la campaña Juntos a Seúl a Cloudflare R2.
#
# Requisitos:
#   1. wrangler autenticado:  wrangler login
#   2. Bucket creado:          wrangler r2 bucket create cyf-campaign
#   3. Ejecutar:               ./scripts/upload-campaign-r2.sh
#
# Tras subir, define VITE_CAMPAIGN_ASSET_BASE en Vercel apuntando al dominio
# público del bucket, p.ej. https://cdn.cyfcustom.site (Custom Domain en R2).
#
# Las subidas usan `--remote` a propósito: sin ese flag, wrangler 4 escribe
# en el store local (.wrangler/state/v3/r2/) y sale con código 0 sin subir
# nada a la nube.
set -euo pipefail

BUCKET="${R2_CAMPAIGN_BUCKET:-cyf-campaign}"
DIR="$(cd "$(dirname "$0")/.." && pwd)/public/campaign"

command -v wrangler >/dev/null 2>&1 || {
  echo "wrangler no está instalado. Instálalo con: npm i -g wrangler" >&2
  exit 1
}

[ -f "$DIR/model.glb" ] || { echo "Falta $DIR/model.glb" >&2; exit 1; }
[ -f "$DIR/logo.png" ] || { echo "Falta $DIR/logo.png" >&2; exit 1; }

echo "Subiendo assets a r2://$BUCKET ..."

# `--remote` es obligatorio: en wrangler 4 el default es el modo LOCAL, que
# escribe los blobs bajo `.wrangler/state/v3/r2/` y sale con código 0 sin
# subir nada a la nube. Sin este flag, el script "tiene éxito" y el bucket
# remoto sigue vacío.
wrangler r2 object put "$BUCKET/model.glb" \
  --file "$DIR/model.glb" \
  --content-type model/gltf-binary \
  --cache-control "public, max-age=604800" \
  --remote

wrangler r2 object put "$BUCKET/logo.png" \
  --file "$DIR/logo.png" \
  --content-type image/png \
  --cache-control "public, max-age=604800" \
  --remote

echo "Listo. Luego configura VITE_CAMPAIGN_ASSET_BASE en Vercel."