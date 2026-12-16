#!/bin/sh
# Frag16 Self-hosted Server, quick install:   curl -fsSL https://frag16.com/install.sh | sh
#
# Installs into ./frag16, or pass a directory: curl -fsSL https://frag16.com/install.sh | sh -s -- ~/frag16
# The control page on another port than 8080:  curl -fsSL https://frag16.com/install.sh | FRAG16_PORT=8081 sh
#
# Writes the compose.yaml from https://frag16.com/host/#docker into that directory and starts it with Docker Compose:
# one container with up to 8 game servers, the control page and the browser play page. Nothing else changes.
set -eu

IMAGE="ghcr.io/tautvydasderzinskas/frag16-server:latest"

fail() {
  printf '%s\n' "$*" >&2
  exit 1
}

main() {
  [ "$#" -le 1 ] || fail "Usage: sh install.sh [directory]"

  command -v docker > /dev/null 2>&1 || fail "Install Docker first: https://docs.docker.com/engine/install/"
  docker compose version > /dev/null 2>&1 \
    || fail "Install Docker's Compose plugin first: https://docs.docker.com/compose/install/linux/"
  docker info > /dev/null 2>&1 \
    || fail "Docker isn't reachable. Start Docker and check that your user may use it, or run this with sudo."

  port=${FRAG16_PORT:-8080}
  case $port in
    '' | *[!0-9]* | 0*) fail "FRAG16_PORT has to be a port number from 1 to 65535, not '$port'." ;;
  esac
  [ "$port" -le 65535 ] || fail "FRAG16_PORT has to be a port number from 1 to 65535, not '$port'."

  [ "$port" != 27023 ] || fail "Choose another FRAG16_PORT. TCP 27023 is reserved for status and downloads."

  if docker container inspect frag16-server > /dev/null 2>&1; then
    fail "A container named frag16-server is already here. Update it instead: docker compose pull && docker compose up -d in its directory, or remove it first."
  fi

  install_dir=${1:-./frag16}
  mkdir -p -- "$install_dir"
  cd -- "$install_dir"
  for existing in compose.yaml compose.yml docker-compose.yaml docker-compose.yml; do
    if [ -e "$existing" ] || [ -L "$existing" ]; then
      fail "Found $existing in $PWD. Use a new directory, or update that one: docker compose pull && docker compose up -d"
    fi
  done

  compose_tmp=$(mktemp ./frag16-compose.XXXXXX)
  trap 'rm -f -- "$compose_tmp"' EXIT
  trap 'exit 1' HUP INT TERM
  cat > "$compose_tmp" << EOF
services:
  frag16-server:
    image: $IMAGE
    container_name: frag16-server
    restart: unless-stopped
    ports:
      - "$port:8080"                   # the control page: keep it private
      - "27015-27022:27015-27022/udp" # the game servers, a port each
      - "27023:27023/udp" # browser play
      - "27023:27023/tcp" # status and downloads
    volumes:
      - frag16-server:/data
volumes:
  frag16-server:
EOF
  chmod 644 "$compose_tmp"
  docker compose -f "$compose_tmp" config --quiet
  mv -- "$compose_tmp" compose.yaml
  trap - EXIT HUP INT TERM

  arch=$(docker info --format '{{.Architecture}}' 2> /dev/null || true)
  case $arch in
    x86_64 | amd64 | '') ;;
    *) printf 'Note: the image is built for x64 (amd64). Docker on %s can only emulate it, slowly.\n' "$arch" >&2 ;;
  esac

  printf '%s\n' "Downloading Frag16 Server..."
  docker compose pull
  printf '%s\n' "Starting it..."
  docker compose up -d

  printf '\nFrag16 Server is running. Open the control page at http://localhost:%s/\n' "$port"
  printf '%s\n' "(or this machine's address from another device). On the first run it offers to download the game data."
  printf 'Keep port %s private: anyone who can open it controls your servers. https://frag16.com/host/#private\n' "$port"
  printf '%s\n' "To list a server on frag16.com, forward UDP 27015 and both TCP and UDP 27023. https://frag16.com/host/#public"
  printf 'Installed in: %s\n' "$PWD"
  printf '%s\n' "Update later with: docker compose pull && docker compose up -d (in that directory)"
  printf '%s\n' "Logs: docker compose logs -f"
}

main "$@"
