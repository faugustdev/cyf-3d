#!/usr/bin/env bash
#
# Inicia sesión en Supabase y deja el token SOLO en .envrc.secrets.
#
# Este repo no usa login global a propósito: cada carpeta lleva sus propias
# credenciales (ver .envrc), para que dos repos no se pisen y se pueda usar
# una cuenta distinta por proyecto. Pero `supabase login` guarda el token en
# el llavero de macOS, que es global para toda la máquina.
#
# Este script hace el ciclo completo:
#   1. `supabase login` (interactivo, o --token para no pedir nada).
#   2. Extrae el token de donde la CLI lo dejó: el llavero de macOS o, si no
#      hay llavero disponible, el fichero de texto plano ~/.supabase/access-token.
#   3. Lo escribe en .envrc.secrets (gitignored) sustituyendo la línea
#      `export SUPABASE_ACCESS_TOKEN=`.
#   4. `supabase logout`: borra la credencial global.
#
# Resultado: el token sale del llavero y vive solo en este repo. La CLI sigue
# funcionando porque SUPABASE_ACCESS_TOKEN tiene prioridad sobre el login
# global (comprobado: con la variable puesta, la CLI valida el token y no
# pide login).
#
# Uso:
#   ./scripts/supabase-login-env.sh                    # login interactivo
#   ./scripts/supabase-login-env.sh --token sbp_...    # login sin interacción
#   ./scripts/supabase-login-env.sh --skip-login       # usa la credencial ya existente
#   ./scripts/supabase-login-env.sh --keep-global      # no borra la global
#
# Después hay que ejecutar una vez:  direnv allow
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SECRETS="$RAIZ/.envrc.secrets"
FORMATO_TOKEN='^sbp_[0-9a-f]{40}$'
BORRAR_GLOBAL=1
HACER_LOGIN=1
PASAR_TOKEN=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --token) PASAR_TOKEN="${2:-}"; shift 2 ;;
    --skip-login) HACER_LOGIN=0; shift ;;
    --keep-global) BORRAR_GLOBAL=0; shift ;;
    --secrets) SECRETS="${2:-}"; shift 2 ;;
    -h|--help) sed -n '2,26p' "$0" | sed 's/^#\{1\} \{0,1\}//'; exit 0 ;;
    *) echo "Argumento desconocido: $1" >&2; exit 1 ;;
  esac
done

es_token_valido() { [[ "$1" =~ $FORMATO_TOKEN ]]; }

# La CLI guarda el token en el llavero de macOS. El servicio es "Supabase CLI"
# y la cuenta depende del perfil, así que se prueban varias y se valida el
# resultado: un valor con formato de token es el bueno, cualquier otra cosa no.
leer_del_llavero() {
  local servicio cuenta token
  for servicio in "Supabase CLI" "supabase-cli"; do
    for cuenta in "access-token" "supabase"; do
      token="$(security find-generic-password -s "$servicio" -a "$cuenta" -w 2>/dev/null || true)"
      if es_token_valido "$token"; then printf '%s' "$token"; return 0; fi
    done
    # Sin cuenta: el primer resultado del servicio.
    token="$(security find-generic-password -s "$servicio" -w 2>/dev/null || true)"
    if es_token_valido "$token"; then printf '%s' "$token"; return 0; fi
  done
  return 1
}

# Fallback de la propia CLI cuando no hay llavero disponible.
leer_del_fichero() {
  local fichero="${SUPABASE_HOME:-$HOME/.supabase}/access-token"
  local token
  [[ -f "$fichero" ]] || return 1
  token="$(tr -d '[:space:]' < "$fichero")"
  es_token_valido "$token" || return 1
  printf '%s' "$token"
}

extraer_token() {
  local token
  # $SUPABASE_TOKEN tiene prioridad: sirve para CI y para probar el script.
  if [[ -n "${SUPABASE_TOKEN:-}" ]] && es_token_valido "$SUPABASE_TOKEN"; then
    printf '%s' "$SUPABASE_TOKEN"; return 0
  fi
  token="$(leer_del_llavero || true)"
  if es_token_valido "$token"; then printf '%s' "$token"; return 0; fi
  token="$(leer_del_fichero || true)"
  if es_token_valido "$token"; then printf '%s' "$token"; return 0; fi
  return 1
}

escribir_en_secrets() {
  local token="$1"
  if [[ ! -f "$SECRETS" ]]; then
    printf 'export SUPABASE_ACCESS_TOKEN="%s"\n' "$token" > "$SECRETS"
    return 0
  fi
  if grep -q '^export SUPABASE_ACCESS_TOKEN=' "$SECRETS"; then
    # El token solo contiene [0-9a-f_]: no hay caracteres especiales que
    # puedan interpretarse al sustituir.
    if sed --version >/dev/null 2>&1; then
      sed -i "s|^export SUPABASE_ACCESS_TOKEN=.*$|export SUPABASE_ACCESS_TOKEN=\"$token\"|" "$SECRETS"
    else
      sed -i '' "s|^export SUPABASE_ACCESS_TOKEN=.*$|export SUPABASE_ACCESS_TOKEN=\"$token\"|" "$SECRETS"
    fi
  else
    printf '\nexport SUPABASE_ACCESS_TOKEN="%s"\n' "$token" >> "$SECRETS"
  fi
}

main() {
  if [[ "$HACER_LOGIN" == "1" ]]; then
    echo "==> Iniciando sesión en Supabase"
    if [[ -n "$PASAR_TOKEN" ]]; then
      supabase login --token "$PASAR_TOKEN" --no-browser
    else
      supabase login
    fi
  fi

  echo "==> Extrayendo el token"
  local token
  if ! token="$(extraer_token)"; then
    echo "No se ha podido localizar el token." >&2
    echo "Comprueba que `supabase login` haya funcionado y que el llavero" >&2
    echo "sea accesible desde esta terminal." >&2
    exit 1
  fi

  echo "==> Escribiendo en $SECRETS"
  escribir_en_secrets "$token"

  if [[ "$BORRAR_GLOBAL" == "1" ]]; then
    echo "==> Borrando la credencial global"
    if ! supabase logout; then
      echo "aviso: `supabase logout` no ha podido borrar la credencial global." >&2
      echo "Bórrala a mano:  security delete-generic-password -s \"Supabase CLI\"" >&2
    fi
    echo
    echo "Listo. El token ya no está en el llavero: vive solo en $SECRETS (gitignored)."
  else
    echo
    echo "Listo. El token está en $SECRETS (gitignored) y sigue en el llavero."
  fi
  echo "Ejecuta una vez:  direnv allow"
}

main "$@"
