#!/bin/bash
# Opti-Segelspiel – Updates auf dem Raspberry Pi (läuft als root über den Dienst opti-update@<Aufgabe>)
#
#   check     nach einer neuen Version sehen, sie laden und prüfen (installiert noch nichts)
#   auto      wie check, aber nur wenn der Pi ohnehin Internet hat (Netzwerkkabel); lässt den Hotspot in Ruhe
#   install   auf die geladene Version umschalten; startet sie nicht sauber, geht es zurück zur alten
#   rollback  zurück zur vorigen Version
#
# Neu ist eine Version, wenn die Nummer in package.json auf GitHub höher ist als die installierte.
# Aufbau:  /opt/opti-segelspiel/versionen/<Nummer>/   jede Version ein eigener Ordner
#          /opt/opti-segelspiel/aktuell               zeigt auf die laufende Version
#          /var/lib/opti-segelspiel/                  Kalibrierung und Stand (überlebt jedes Update)
set -u
CONF=${OPTI_CONF:-/etc/opti-segelspiel.conf}
# shellcheck disable=SC1090
. "$CONF"
BASE=${BASE:-/opt/opti-segelspiel}
DATA=${DATA:-/var/lib/opti-segelspiel}
REPO=${REPO:-}
BRANCH=${BRANCH:-main}
PORT=${PORT:-80}
APP_USER=${APP_USER:-pi}
RAW_URL=${RAW_URL:-https://raw.githubusercontent.com/$REPO/$BRANCH/package.json}
TGZ_URL=${TGZ_URL:-https://codeload.github.com/$REPO/tar.gz/refs/heads/$BRANCH}
NET_URL=${NET_URL:-https://raw.githubusercontent.com}
AP_CON=opti-hotspot
UPD_WLAN=opti-internet
JOB=${1:-check}
STATUS=$DATA/update-status.json
NEW_DIR=$BASE/versionen

# nie zwei Aufgaben gleichzeitig
exec 9>"$DATA/.update.lock"
flock -n 9 || exit 0

ver_of() { sed -n 's/^ *"version": *"\([0-9A-Za-z.-]*\)".*/\1/p' "$1" 2>/dev/null | head -1; }
newer() { [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | tail -1)" = "$1" ]; }
CUR=$(ver_of "$BASE/aktuell/package.json")
READY=$(cat "$DATA/bereit" 2>/dev/null)
PREV=$(cat "$DATA/vorige" 2>/dev/null)
[ -n "$READY" ] && { [ -f "$NEW_DIR/$READY/server.js" ] && newer "$READY" "$CUR"; } || READY=
[ -n "$PREV" ] && [ "$PREV" != "$CUR" ] && [ -f "$NEW_DIR/$PREV/server.js" ] || PREV=

LAST=
BOOT=$(cat /proc/sys/kernel/random/boot_id 2>/dev/null)
say() { # Zustand, Meldung: für das Trainer-Handy und den Beamer
  echo "$1: $2"; LAST=$1
  printf '{"state":"%s","msg":"%s","ready":"%s","prev":"%s","boot":"%s"}\n' "$1" "$2" "$READY" "$PREV" "$BOOT" > "$STATUS.neu"
  chmod 644 "$STATUS.neu"; mv -f "$STATUS.neu" "$STATUS"
}
online() { curl -fsS -o /dev/null -m 8 "$NET_URL" 2>/dev/null; }

SWITCHED=
back_to_hotspot() {
  [ -n "$SWITCHED" ] || return 0
  SWITCHED=
  nmcli connection down "$UPD_WLAN" >/dev/null 2>&1
  for _ in 1 2 3 4 5; do nmcli connection up "$AP_CON" >/dev/null 2>&1 && return 0; sleep 3; done
}
finish() { back_to_hotspot; [ "$LAST" != busy ] || say error "Das Update wurde abgebrochen. Version $CUR läuft weiter."; }
trap finish EXIT
trap 'exit 1' TERM INT

get_online() { # sorgt für Internet; 1 = geht nicht (Meldung steht dann schon da)
  online && return 0
  if [ "${HOTSPOT:-nein}" != ja ]; then
    say error "Kein Internet. Ist der Pi im Vereins-WLAN oder am Netzwerkkabel?"; return 1
  fi
  if ! nmcli -t -f NAME connection show 2>/dev/null | grep -qx "$UPD_WLAN"; then
    say error "Kein Internet. Netzwerkkabel einstecken oder unten ein WLAN für Updates eintragen."; return 1
  fi
  say busy "Der Pi geht kurz ins WLAN für Updates, die Handys sind solange getrennt."
  sleep 2 # damit die Meldung noch auf den Handys ankommt
  SWITCHED=1
  nmcli connection down "$AP_CON" >/dev/null 2>&1
  nmcli device wifi rescan >/dev/null 2>&1; sleep 4
  if ! nmcli --wait 40 connection up "$UPD_WLAN" >/dev/null 2>&1; then
    back_to_hotspot; say error "Das WLAN für Updates ist nicht erreichbar oder das Passwort stimmt nicht."; return 1
  fi
  for _ in $(seq 1 10); do online && return 0; sleep 2; done
  back_to_hotspot; say error "Das WLAN für Updates hat kein Internet."; return 1
}

selftest() { # neue Version in ihrem Ordner ausprobieren, auf einem anderen Port und mit simulierten Fernbedienungen
  local dir=$1 tmp pid ok='' p=18080
  tmp=$(mktemp -d) && chown "$APP_USER" "$tmp"
  runuser -u "$APP_USER" -- node "$dir/test/sim-test.js" > "$tmp/test.txt" 2>&1 || { tail -3 "$tmp/test.txt"; rm -rf "$tmp"; return 1; }
  ( cd "$dir" && exec runuser -u "$APP_USER" -- env PORT=$p OPTI_SIM=2 OPTI_DATA="$tmp" OPTI_LOGS="$tmp" OPTI_PI=0 node server.js ) > "$tmp/server.txt" 2>&1 &
  pid=$!
  for _ in $(seq 1 20); do
    sleep 0.5
    if curl -fsS -m 3 "http://127.0.0.1:$p/info" 2>/dev/null | grep -q "\"version\":\"$2\""; then ok=1; break; fi
  done
  if [ -n "$ok" ]; then
    for f in / /c /t /game.js /sim.js; do curl -fsS -m 3 -o /dev/null "http://127.0.0.1:$p$f" || ok=; done
  fi
  pkill -P $pid 2>/dev/null; kill $pid 2>/dev/null; wait $pid 2>/dev/null
  [ -n "$ok" ] || tail -5 "$tmp/server.txt"
  rm -rf "$tmp"
  [ -n "$ok" ]
}

running() { # läuft Version $1 wirklich? (bis zu 30 s warten)
  for _ in $(seq 1 30); do
    sleep 1
    curl -fsS -m 3 "http://127.0.0.1:$PORT/info" 2>/dev/null | grep -q "\"version\":\"$1\"" && return 0
  done
  return 1
}
switch_to() { # umschalten (in einem Schritt, auch bei Stromausfall nie halb) und neu starten
  ln -sfn "versionen/$1" "$BASE/aktuell.neu" && mv -Tf "$BASE/aktuell.neu" "$BASE/aktuell" && sync || return 1
  OPTI_CONF="$CONF" bash "$BASE/aktuell/pi/system.sh" || return 1
  systemctl restart opti-spiel.service
}

do_check() {
  [ -n "$REPO" ] || { say error "Es ist noch kein GitHub-Ordner eingetragen (REPO in $CONF)."; return 1; }
  if [ "$JOB" = auto ]; then online || return 0; else say busy "Suche nach Updates."; get_online || return 1; fi
  local tmp want got
  tmp=$(mktemp -d "$BASE/.laden.XXXXXX") || { say error "Kein Platz auf der SD-Karte."; return 1; }
  if ! curl -fsSL --retry 3 -m 30 -o "$tmp/package.json" "$RAW_URL"; then
    rm -rf "$tmp"; back_to_hotspot; say error "GitHub antwortet nicht. Später noch einmal versuchen."; return 1
  fi
  want=$(ver_of "$tmp/package.json")
  if [ -z "$want" ] || ! newer "$want" "$CUR"; then
    rm -rf "$tmp"; back_to_hotspot; say idle "Version $CUR ist die neueste."; return 0
  fi
  if [ "$want" = "$READY" ]; then
    rm -rf "$tmp"; back_to_hotspot; say ready "Version $READY ist geladen und geprüft."; return 0
  fi
  if [ "$want" = "$(cat "$DATA/kaputt" 2>/dev/null)" ] && [ "$JOB" = auto ]; then rm -rf "$tmp"; return 0; fi
  say busy "Lade Version $want."
  mkdir "$tmp/neu"
  if ! curl -fsSL --retry 3 -m 300 -o "$tmp/neu.tgz" "$TGZ_URL" || ! tar -xzf "$tmp/neu.tgz" -C "$tmp/neu" --strip-components=1 --no-same-owner; then
    rm -rf "$tmp"; back_to_hotspot; say error "Das Laden hat nicht geklappt. Noch einmal versuchen."; return 1
  fi
  back_to_hotspot # ab hier ohne Internet
  got=$(ver_of "$tmp/neu/package.json")
  if [ -z "$got" ] || ! newer "$got" "$CUR" || [ ! -f "$tmp/neu/server.js" ] || [ ! -f "$tmp/neu/pi/system.sh" ]; then
    rm -rf "$tmp"; say error "Das geladene Update ist unvollständig."; return 1
  fi
  say busy "Prüfe Version $got."
  chmod -R u=rwX,go=rX "$tmp" ; chown -R root:root "$tmp/neu"
  if ! selftest "$tmp/neu" "$got"; then
    echo "$got" > "$DATA/kaputt"; rm -rf "$tmp"; say error "Version $got läuft auf diesem Pi nicht. Es bleibt bei Version $CUR."; return 1
  fi
  mkdir -p "$NEW_DIR"; rm -rf "${NEW_DIR:?}/$got"; mv "$tmp/neu" "$NEW_DIR/$got"; rm -rf "$tmp"; sync
  READY=$got; echo "$got" > "$DATA/bereit"
  say ready "Version $got ist geladen und geprüft."
}

do_install() {
  local to=$1 old=$CUR
  [ -n "$to" ] || { say error "Es ist keine andere Version da."; return 1; }
  say busy "Version $to wird installiert."
  sleep 1
  if switch_to "$to" && running "$to"; then
    echo "$old" > "$DATA/vorige"; rm -f "$DATA/bereit"; CUR=$to; PREV=$old; READY=
    # alte Versionen aufräumen: die laufende und die vorige bleiben
    for d in "$NEW_DIR"/*/; do d=$(basename "$d"); [ "$d" = "$CUR" ] || [ "$d" = "$PREV" ] || rm -rf "${NEW_DIR:?}/$d"; done
    say idle "Version $to läuft."
  else
    switch_to "$old"; running "$old"
    echo "$to" > "$DATA/kaputt"; rm -f "$DATA/bereit"; READY=
    say error "Version $to ist nicht gestartet. Version $old läuft wieder."; return 1
  fi
}

case $JOB in
  check | auto) do_check ;;
  install) do_install "$READY" ;;
  rollback) do_install "$PREV" ;;
  *) echo "unbekannte Aufgabe: $JOB"; exit 2 ;;
esac
