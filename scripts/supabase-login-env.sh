#!/usr/bin/env bash
#
# Deja el token de acceso de Supabase SOLO en .envrc.secrets de este repo.
#
# Este repo no usa login global a proposito: cada carpeta lleva sus propias
# credenciales (ver .envrc), para que dos repos no se pisen y se pueda usar
# una cuenta distinta por proyecto. Pero `supabase login` guarda el token en
# un sitio global de la maquina: en macOS, `~/.supabase/access-token` (o, en
# versiones antiguas, el llavero).
#
# Este script NO usa `supabase login` para obtener el token, porque su flujo
# automatico con navegador exige una terminal (TTY) y, ademas, la CLI escribe
# el token en el fichero global antes de que nada pueda limpiarlo.
#
# El flujo es:
#   1. Muestra la URL donde se crea el token de acceso.
#   2. Lo lee de la variable SUPABASE_TOKEN o del pegado del usuario.
#   3. Lo escribe en .envrc.secrets (gitignored) sustituyendo la linea
#      `export SUPABASE_ACCESS_TOKEN=`.
#   4. Borra la credencial global que pueda haber quedado (fichero de la CLI
#      y llavero de macOS), para que el token no exista fuera de este repo.
#
# La CLI de Supabase sigue funcionando porque SUPABASE_ACCESS_TOKEN tiene
# prioridad sobre cualquier login general (comprobado: con la variable puesta
# la CLI valida el token y no pide login).
#
# Uso:
#   ./scripts/supabase-login-env.sh                    # pegado manual (con TTY oculta)
#   ./scripts/supabase-login-env.sh --from-env         # lee SUPABASE_TOKEN del entorno
#   ./scripts/supabase-login-env.sh --token sbp_...     # token como argumento
#   ./scripts/supabase-login-env.sh --login             # flujo de la CLI (exige TTY)
#   ./scripts/supabase-login-env.sh --keep-global       # no borra la config global
#   ./scripts/supabase-login-env.sh --secrets <ruta>    # otro fichero de secretos
#
# Despues hay que ejecutar una vez:  direnv allow
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SECRETS="$RAIZ/.envrc.secrets"
FORMATO_TOKEN='^sbp_[0-9a-f]{40}$'
URL_TOKENS="https://supabase.com/dashboard/account/tokens"
BORRAR_GLOBAL=1
MODO="manual"
PASAR_TOKEN=""

mostrar_ayuda() {
  sed -n '2,32p' "$0" | sed 's/^#\{1\} \{0,1\}//'
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --token) PASAR_TOKEN="${2:-}"; shift 2 ;;
    --from-env) MODO="entorno"; shift ;;
    --login) MODO="login"; shift ;;
    --keep-global) BORRAR_GLOBAL=0; shift ;;
    --secrets) SECRETS="${2:-}"; shift 2 ;;
    -h|--help) mostrar_ayuda; exit 0 ;;
    *) echo "Argumento desconocido: $1" >&2; exit 1 ;;
  esac
done

es_token_valido() { [[ "$1" =~ $FORMATO_TOKEN ]]; }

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

# Fichero de texto plano que usa la CLI cuando no hay llavero.
leer_del_fichero() {
  local fichero="${SUPABASE_HOME:-$HOME/.supabase}/access-token"
  local token
  [[ -f "$fichero" ]] || return 1
  token="$(tr -d '[:space:]' < "$fichero")"
  es_token_valido "$token" || return 1
  printf '%s' "$token"
}

obtener_token_del_entorno_o_pegado() {
  local token
  if [[ -n "${SUPABASE_TOKEN:-}" ]]; then
    printf '%s' "$SUPABASE_TOKEN"
    return 0
  fi
  # Todo esto va a stderr: la funcion se llama dentro de $(...) y stdout esta
  # reservado para el token.
  echo >&2
  echo "==> Crear un token de acceso en:" >&2
  echo "    $URL_TOKENS" >&2
  echo "    (boton 'Generate new token' -> copiar el valor sbp_...)" >&2
  echo >&2
  echo -n "==> Pega el token: " >&2
  if [[ -t 0 ]]; then
    read -rs token
    echo >&2
  else
    read -r token
  fi
  printf '%s' "$token"
}

obtener_token_de_la_cli() {
  local token
  # stderr: stdout se reserva para el token (se llama dentro de $(...)).
  echo "==> Iniciando sesion con la CLI (exige terminal)" >&2
  supabase login >&2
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

# Deja el token fuera de la config global: fichero de la CLI y llavero.
borrar_credencial_global() {
  local fallos=0
  local fichero="${SUPABASE_HOME:-$HOME/.supabase}/access-token"
  local servicio cuenta

  if [[ -f "$fichero" ]]; then
    if rm -f "$fichero" 2>/dev/null; then
      echo "    borrado: $fichero"
    else
      echo "    aviso: no se ha podido borrar $fichero" >&2
      fallos=1
    fi
  fi

  for servicio in "Supabase CLI" "supabase-cli"; do
    for cuenta in "access-token" "supabase" ""; do
      if [[ -n "$cuenta" ]]; then
        if security delete-generic-password -s "$servicio" -a "$cuenta" >/dev/null 2>&1; then
          echo "    borrado del llavero: $servicio ($cuenta)"
        fi
      else
        if security delete-generic-password -s "$servicio" >/dev/null 2>&1; then
          echo "    borrado del llavero: $servicio"
        fi
      fi
    done
  done

  # La CLI tambien puede guardar el token en su propio perfil.
  supabase logout >/dev/null 2>&1 || true

  return "$fallos"
}

main() {
  local token

  case "$MODO" in
    login)
      if ! token="$(obtener_token_de_la_cli)"; then
        echo "No se ha podido localizar el token." >&2
        echo "Comprueba que `supabase login` haya funcionado y que el llavero" >&2
        echo "sea accesible desde esta terminal." >&2
        exit 1
      fi
      ;;
    entorno)
      if [[ -z "${SUPABASE_TOKEN:-}" ]]; then
        echo "La variable SUPABASE_TOKEN no esta definida." >&2
        echo "Crea el token en $URL_TOKENS y vuelve a ejecutar." >&2
        exit 1
      fi
      token="$SUPABASE_TOKEN"
      ;;
    *)
      if [[ -n "$PASAR_TOKEN" ]]; then
        token="$PASAR_TOKEN"
      else
        token="$(obtener_token_del_entorno_o_pegado)"
      fi
      ;;
  esac

  token="$(printf '%s' "$token" | tr -d '[:space:]')"
  if ! es_token_valido "$token"; then
    echo "El token no tiene el formato esperado (sbp_ seguido de 40 hex)." >&2
    exit 1
  fi

  echo "==> Escribiendo en $SECRETS"
  escribir_en_secrets "$token"

  if [[ "$BORRAR_GLOBAL" == "1" ]]; then
    echo "==> Borrando la credencial global"
    borrar_credencial_global || echo "    aviso: revisa a mano si queda algo global" >&2
    echo
    echo "Listo. El token vive solo en $SECRETS (gitignored)."
  else
    echo
    echo "Listo. El token esta en $SECRETS (gitignored)."
  fi
  echo "Ejecuta una vez:  direnv allow"
}

main "$@"
