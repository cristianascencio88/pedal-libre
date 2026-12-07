#!/usr/bin/env bash
# =====================================================================
# Pedal Libre: instala todo y levanta la app con un solo comando.
#
# Sirve en tu VM de Ubuntu o en un servidor de AWS (Ubuntu, x86_64).
#   bash scripts/deploy.sh                 # dentro del repo: usa la rama actual
#   bash scripts/deploy.sh uat             # usa otra rama
#   MODO=imagen bash scripts/deploy.sh dev # servidores: baja la imagen publicada
#
# Dos modos:
#   construir (por defecto): construye la imagen aquí con tu código (tu VM)
#   imagen: baja la imagen que publicó GitHub Actions (AWS)
#
# Qué hace:
#   1. Instala Git, Docker y Docker Compose si faltan
#   2. Clona el repo, o lo actualiza si ya existe
#   3. Crea el archivo .env con claves aleatorias (solo la primera vez)
#   4. Construye (o baja) las imágenes y levanta los contenedores
#   5. Espera a que la app responda y muestra la dirección
#   6. Si es una instalación nueva, muestra la contraseña temporal de "admin"
#      (el sistema obliga a cambiarla en el primer login)
#
# Se puede correr las veces que quieras: lo que ya está hecho, lo salta.
# =====================================================================
set -euo pipefail

RAMA_PEDIDA="${1:-${RAMA:-}}"
REPO_URL="${REPO_URL:-https://github.com/cristianascencio88/pedal-libre.git}"
MODO="${MODO:-construir}"

paso()  { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
ok()    { printf '\033[1;32m[ok]\033[0m %s\n' "$*"; }
aviso() { printf '\033[1;33m[!]\033[0m %s\n' "$*"; }
falla() { printf '\033[1;31m[error]\033[0m %s\n' "$*" >&2; exit 1; }

# sudo solo si no somos root (en AWS, el "user data" corre como root)
if [ "$(id -u)" -eq 0 ]; then SUDO=""; else SUDO="sudo"; fi
USUARIO="${USER:-$(id -un)}"

# ---------- 0. Revisiones ----------
paso "Revisando la máquina"
command -v apt-get >/dev/null || falla "Este script es para Ubuntu o Debian."
case "$MODO" in
  construir|imagen) ok "Modo: $MODO" ;;
  *) falla "MODO debe ser 'construir' o 'imagen'." ;;
esac
[ "$(uname -m)" = "x86_64" ] || falla "SQL Server necesita un procesador x86_64. En AWS no uses instancias Graviton (ARM)."

MEMORIA_MB=$(awk '/MemTotal/ {print int($2 / 1024)}' /proc/meminfo)
if [ "$MEMORIA_MB" -lt 3500 ]; then
  aviso "La máquina tiene ${MEMORIA_MB} MB de RAM. SQL Server necesita unos 4 GB: puede no arrancar."
else
  ok "Memoria: ${MEMORIA_MB} MB"
fi

# ---------- 1. Programas ----------
paso "Instalando Git, Docker y Docker Compose (si faltan)"
FALTAN=()
command -v git     >/dev/null || FALTAN+=(git)
command -v curl    >/dev/null || FALTAN+=(curl)
command -v openssl >/dev/null || FALTAN+=(openssl)
command -v docker  >/dev/null || FALTAN+=(docker.io)
docker compose version >/dev/null 2>&1 || FALTAN+=(docker-compose-v2)

if [ "${#FALTAN[@]}" -gt 0 ]; then
  $SUDO apt-get update -qq
  $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "${FALTAN[@]}"
fi
$SUDO systemctl enable --now docker >/dev/null 2>&1 || true
docker compose version >/dev/null 2>&1 || falla "No se pudo instalar Docker Compose."
ok "$(git --version) · $(docker --version | cut -d, -f1)"

# Si el usuario aún no puede usar docker sin sudo, este script usa sudo
if docker info >/dev/null 2>&1; then DOCKER="docker"; else DOCKER="$SUDO docker"; fi
if [ -n "$SUDO" ] && ! id -nG "$USUARIO" | grep -qw docker; then
  $SUDO usermod -aG docker "$USUARIO"
  aviso "Te agregué al grupo docker: cierra sesión y vuelve a entrar para usar docker sin sudo."
fi

# ---------- 2. Código ----------
# Si el script está dentro del repo, trabaja ahí; si no, clona en DIR
CARPETA_SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RAIZ_REPO="$(git -C "$CARPETA_SCRIPT" rev-parse --show-toplevel 2>/dev/null || true)"
if [ -n "$RAIZ_REPO" ] && [ -f "$RAIZ_REPO/docker-compose.yml" ]; then
  DIR="$RAIZ_REPO"
else
  DIR="${DIR:-${HOME:-/root}/pedal-libre}"
fi

if [ -d "$DIR/.git" ]; then
  cd "$DIR"
  RAMA="${RAMA_PEDIDA:-$(git branch --show-current)}"
  paso "Actualizando el código (rama $RAMA)"
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    aviso "Tienes cambios sin commit: no actualizo, pruebo el código tal como está."
  else
    git fetch -q origin "$RAMA"
    git checkout -q "$RAMA"
    if git pull -q --ff-only origin "$RAMA"; then
      ok "Código al día: $(git log -1 --format='%h %s')"
    else
      aviso "Tu rama y la de GitHub tienen cambios distintos: pruebo tu código local."
    fi
  fi
else
  RAMA="${RAMA_PEDIDA:-dev}"
  paso "Clonando el repo (rama $RAMA)"
  git clone -q -b "$RAMA" "$REPO_URL" "$DIR"
  cd "$DIR"
  ok "Repo clonado en $DIR"
fi

# ---------- 3. Archivo .env ----------
paso "Revisando el archivo .env"
if [ -f .env ]; then
  ok ".env ya existe: no lo toco"
else
  [ -f .env.example ] || falla "No encuentro .env.example en el repo."
  # Clave con mayúsculas, minúsculas, números y símbolo, como pide SQL Server
  CLAVE_BD="Pl$(openssl rand -hex 12)-9A"
  SECRETO_JWT="$(openssl rand -hex 32)"
  sed -e "s|^MSSQL_SA_PASSWORD=.*|MSSQL_SA_PASSWORD=${CLAVE_BD}|" \
      -e "s|^JWT_SECRETO=.*|JWT_SECRETO=${SECRETO_JWT}|" \
      .env.example > .env
  chmod 600 .env
  ok ".env creado con claves aleatorias. No lo borres: ahí está la clave de la base."
fi
git check-ignore -q .env || aviso ".env NO está en .gitignore: no hagas push hasta agregarlo."

PUERTO="$(grep -E '^PUERTO=' .env | cut -d= -f2 | tr -d '[:space:]' || true)"
PUERTO="${PUERTO:-3000}"

# ---------- Comando de docker compose según el modo ----------
# En modo imagen se usa docker-compose.prod.yml y la etiqueta de la rama
# (feature/x se publica como feature-x). "env" pasa la etiqueta aunque se use sudo.
IMAGEN_ETIQUETA="${IMAGEN_ETIQUETA:-${RAMA//\//-}}"
if [ "$MODO" = "imagen" ]; then
  [ -f docker-compose.prod.yml ] || falla "No encuentro docker-compose.prod.yml en el repo."
  ARCHIVO_COMPOSE="-f docker-compose.prod.yml"
else
  ARCHIVO_COMPOSE=""
fi
if [ "$DOCKER" = "docker" ]; then PREFIJO=""; else PREFIJO="$SUDO"; fi
# VERSION_COMMIT: commit del código, para mostrar la versión en la esquina de la UI
VERSION_COMMIT="$(git rev-parse --short=7 HEAD 2>/dev/null || true)"
COMPOSE="$PREFIJO env IMAGEN_ETIQUETA=$IMAGEN_ETIQUETA VERSION_COMMIT=$VERSION_COMMIT docker compose $ARCHIVO_COMPOSE"
COMPOSE_TEXTO="docker compose${ARCHIVO_COMPOSE:+ $ARCHIVO_COMPOSE}"   # para las instrucciones finales

# ---------- 4. Contenedores ----------
# Momento de inicio: luego solo se leen los registros de este despliegue
INICIO_DESPLIEGUE="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
if [ "$MODO" = "imagen" ]; then
  paso "Bajando las imágenes publicadas (etiqueta $IMAGEN_ETIQUETA)"
  $COMPOSE pull || falla "No pude bajar la imagen. ¿GitHub Actions ya la publicó para '$IMAGEN_ETIQUETA' y el paquete es público?"
  paso "Levantando los contenedores"
  $COMPOSE up -d
else
  paso "Construyendo y levantando los contenedores (la primera vez tarda varios minutos)"
  $COMPOSE up -d --build
fi

# ---------- 5. Esperar a que responda ----------
paso "Esperando a que la app responda en el puerto $PUERTO"
for intento in $(seq 1 60); do
  if curl -fsS "http://localhost:${PUERTO}/api/salud" >/dev/null 2>&1; then
    break
  fi
  if [ "$intento" -eq 60 ]; then
    $COMPOSE ps
    $COMPOSE logs --tail 40 app
    falla "La app no respondió en 5 minutos. Revisa los mensajes de arriba."
  fi
  sleep 5
done

IP_LOCAL="$(hostname -I 2>/dev/null | awk '{print $1}')"
printf '\n\033[1;32mPedal Libre está corriendo\033[0m\n'
echo "  En esta máquina:  http://localhost:${PUERTO}"
if [ -n "$IP_LOCAL" ]; then
  echo "  En tu red:        http://${IP_LOCAL}:${PUERTO}"
fi
echo "  En AWS:           http://IP_PUBLICA_DE_LA_INSTANCIA:${PUERTO}"
echo
echo "  Ver logs:  cd $DIR && $COMPOSE_TEXTO logs -f app"
echo "  Apagar:    cd $DIR && $COMPOSE_TEXTO down"

# ---------- 6. Contraseña temporal del admin ----------
# En una instalación nueva la app crea "admin" con una contraseña aleatoria y
# la escribe en su registro como "[admin-temporal] usuario=admin clave=...".
# Solo se leen los registros de este despliegue para no mostrar una clave vieja.
CLAVE_ADMIN="$($COMPOSE logs --no-color --no-log-prefix --since "$INICIO_DESPLIEGUE" app 2>/dev/null \
  | sed -n 's/.*\[admin-temporal\] usuario=admin clave=\([A-Za-z0-9]*\).*/\1/p' | tail -n 1)"

echo
# OCULTAR_CLAVE=1: no imprime la clave (GitHub Actions la dejaría en un registro público)
if [ -n "$CLAVE_ADMIN" ] && [ "${OCULTAR_CLAVE:-0}" = "1" ]; then
  aviso "Instalación nueva: se creó admin con una contraseña temporal."
  echo "  Por seguridad no la muestro aquí. Míralo en el servidor:"
  echo "  cd $DIR && $COMPOSE_TEXTO logs app | grep admin-temporal"
elif [ -n "$CLAVE_ADMIN" ]; then
  printf '\033[1;33m╔══════════════════════════════════════════════════════════╗\033[0m\n'
  printf '\033[1;33m║\033[0m  \033[1mINSTALACIÓN NUEVA · acceso del administrador\033[0m            \033[1;33m║\033[0m\n'
  printf '\033[1;33m║\033[0m                                                          \033[1;33m║\033[0m\n'
  printf '\033[1;33m║\033[0m    Usuario:              \033[1madmin\033[0m                           \033[1;33m║\033[0m\n'
  printf '\033[1;33m║\033[0m    Contraseña temporal:  \033[1;32m%-30s\033[0m  \033[1;33m║\033[0m\n' "$CLAVE_ADMIN"
  printf '\033[1;33m║\033[0m                                                          \033[1;33m║\033[0m\n'
  printf '\033[1;33m║\033[0m  Al entrar, el sistema te pedirá cambiarla.              \033[1;33m║\033[0m\n'
  printf '\033[1;33m║\033[0m  Guárdala ahora: no se vuelve a mostrar.                 \033[1;33m║\033[0m\n'
  printf '\033[1;33m╚══════════════════════════════════════════════════════════╝\033[0m\n'
else
  ok "El usuario admin ya existía: entra con su contraseña actual."
  echo "  ¿La olvidaste?  cd $DIR && $COMPOSE_TEXTO exec app node scripts/crear-usuario.js admin administrador \"Administrador\""
  echo "                  (genera una contraseña temporal nueva)"
fi
