#!/bin/sh
# Puts Inkstone on this machine, with Docker. Run it again in the same place to update.
#
#   curl -fsSL https://raw.githubusercontent.com/TuuHub/inkstone/main/install.sh | sh
#   curl -fsSL https://raw.githubusercontent.com/TuuHub/inkstone/main/install.sh | sh -s -- write.example.com
#
# It makes a folder named inkstone where you are, with compose.yaml and .env in it. INKSTONE_HOME names another.
# What you write is in a volume of Docker's, which this never touches.
set -eu

FROM=https://raw.githubusercontent.com/TuuHub/inkstone/main
MANUAL=https://inkstone.tuuhub.com/docs/install

say() { printf '%s\n' "$@"; }
fail() { printf '%s\n' "$*" >&2; exit 1; }

# The script itself comes in where answers would, so they are read from the terminal. Without one there are none.
ask() {
  answer=
  if (: < /dev/tty) 2> /dev/null; then
    printf '%s ' "$1" > /dev/tty
    IFS= read -r answer < /dev/tty || answer=
  fi
}

need_docker() {
  if ! command -v docker > /dev/null; then
    [ "$(uname)" = Linux ] || fail 'Install Docker first: https://docs.docker.com/get-started/get-docker/'
    [ "$(id -u)" = 0 ] || fail 'Docker is missing. Install it (https://docs.docker.com/engine/install/), or run this as root to have it installed.'
    ask 'Docker is missing. Install it with the script from get.docker.com? [y/N]'
    case $answer in [yY]*) ;; *) fail 'Install Docker first: https://docs.docker.com/engine/install/' ;; esac
    curl -fsSL https://get.docker.com | sh
  fi
  docker info > /dev/null 2>&1 || fail 'Docker does not answer. Start it, or run this as somebody who may use it, such as root.'
  docker compose version > /dev/null 2>&1 || fail 'Docker Compose is missing: https://docs.docker.com/compose/install/'
}

# Turns what was typed into ORIGIN and the bare name.
read_address() {
  origin=${1%/}
  case $origin in
    '') host=; return ;;
    http://* | https://*) ;;
    localhost* | *[0-9].[0-9]*.[0-9]*.[0-9]*) origin=http://$origin ;;
    *) origin=https://$origin ;;
  esac
  host=${origin#*://}
  case $host in
    */* | *' '* | *'?'* | *@* | '') fail "Inkstone needs an address of its own, without a path, such as write.example.com. It is $1" ;;
  esac
}

# Curl says 7 when nobody is there.
is_taken() {
  code=0
  curl -s -m 3 --noproxy '*' -o /dev/null "http://127.0.0.1:$1" || code=$?
  [ $code != 7 ]
}

main() {
  need_docker
  folder=${INKSTONE_HOME:-inkstone}

  if [ -f "$folder/compose.yaml" ]; then
    cd "$folder"
    say "Updating Inkstone in $(pwd)"
    # Where there is no image to be had, `up` goes on with the one that is here.
    docker compose pull --quiet --ignore-pull-failures
    docker compose up -d --wait
    say 'Done.'
    return
  fi

  if [ $# = 0 ]; then
    ask 'Address people will open, such as write.example.com (Enter: only on this machine):'
    set -- "$answer"
  fi
  read_address "$1"

  mkdir -p "$folder"
  # It is there only once it is whole, or the next try would take it for an Inkstone that runs.
  curl -fsSL "$FROM/compose.yaml" -o "$folder/compose.yaml.new"
  cd "$folder"
  behind=
  {
    [ -z "$origin" ] || say "ORIGIN=$origin"
    [ -z "${INKSTONE_VERSION:-}" ] || say "INKSTONE_VERSION=$INKSTONE_VERSION"
  } > .env
  case $origin in
    https://*)
      if is_taken 80 || is_taken 443; then behind=yes; else say 'COMPOSE_PROFILES=https' >> .env; fi ;;
    http://localhost* | http://127.* | '') ;;
    http://*:*) say "LISTEN=${host##*:}" >> .env ;;
    http://*) say 'LISTEN=80' >> .env ;;
  esac
  mv compose.yaml.new compose.yaml
  docker compose up -d --wait

  if [ -n "$behind" ]; then
    say '' "Something on this machine already answers on port 80 or 443, so it has to pass $host on to 127.0.0.1:4680, with WebSockets. How: $MANUAL"
  elif [ "${origin#https}" != "$origin" ]; then
    say '' "Waiting for HTTPS on $host"
    tries=0
    until curl -fsS -m 5 -o /dev/null "$origin/health" 2> /dev/null; do
      tries=$((tries + 1))
      if [ $tries = 20 ]; then
        say "It does not answer yet. Point $host at this machine and let ports 80 and 443 through. HTTPS then comes by itself."
        break
      fi
      sleep 3
    done
  fi
  say '' 'Inkstone runs. Open this link to make your account:' ''
  docker compose exec -T inkstone bun build/server/link.js 60
  say '' "For another link, in $(pwd): docker compose exec inkstone bun build/server/link.js"
}

# Only once all of it is here.
main "$@"
