#!/bin/bash
# Opti-Segelspiel auf einem Raspberry Pi 4 oder 5 einrichten. Braucht „Raspberry Pi OS (64-bit)“ MIT Desktop und einmal Internet.
#
#   curl -fsSL https://raw.githubusercontent.com/liamtubach-max/opti-segelspiel/main/pi/install.sh | sudo bash
#
# oder aus dem entpackten Spiel-Ordner:   sudo bash pi/install.sh
# Darf mehrmals laufen. Einstellungen stehen danach in /etc/opti-segelspiel.conf.
set -eu
fail() { echo; echo "FEHLER: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || fail "Bitte mit sudo starten."
[ "$(dpkg --print-architecture)" = arm64 ] || [ -n "${OPTI_ANY_ARCH:-}" ] || fail "Bitte „Raspberry Pi OS (64-bit)“ nehmen."
APP_USER=${SUDO_USER:-}
[ -n "$APP_USER" ] && [ "$APP_USER" != root ] || APP_USER=$(getent passwd 1000 | cut -d: -f1)
[ -n "$APP_USER" ] || fail "Kein normaler Benutzer gefunden."
command -v nmcli >/dev/null || fail "NetworkManager fehlt. Bitte ein aktuelles Raspberry Pi OS nehmen."
command -v labwc >/dev/null || fail "Der Desktop fehlt. Bitte „Raspberry Pi OS (64-bit)“ mit Desktop nehmen, nicht „Lite“."

CONF=/etc/opti-segelspiel.conf
if [ ! -f "$CONF" ]; then
  cat > "$CONF" <<E
# Opti-Segelspiel – Einstellungen. Danach: sudo bash /opt/opti-segelspiel/aktuell/pi/install.sh
REPO="${REPO:-liamtubach-max/opti-segelspiel}"   # GitHub-Ordner mit dem Spiel
BRANCH="main"
APP_USER="$APP_USER"
PORT="80"
HOTSPOT="${HOTSPOT:-nein}"                 # nein: Pi (WLAN oder Kabel) und Handys sind zusammen im Vereinsnetz
                                #       findet der Pi kein bekanntes WLAN, macht er so lange ein eigenes auf
                                # ja: der Pi bleibt immer in seinem eigenen WLAN;  nie: macht nie ein eigenes auf
# die nächsten Zeilen gelten für das eigene WLAN
HOTSPOT_SSID="${HOTSPOT_SSID:-Opti-Segelspiel}"
HOTSPOT_PASS="${HOTSPOT_PASS:-optisegeln}"       # mindestens 8 Zeichen, ohne \$, \" und \\; steht auch am Beamer
HOTSPOT_IP="10.42.0.1"
# 5 GHz (a, 36): stört die Opti-Fernbedienungen nicht, die funken auf 2,4 GHz Kanal 1.
# Nur wenn ein altes Handy das WLAN nicht sieht: HOTSPOT_BAND="bg" und HOTSPOT_CHANNEL="11"
HOTSPOT_BAND="a"
HOTSPOT_CHANNEL="36"
WIFI_COUNTRY="DE"
E
fi
# shellcheck disable=SC1090
. "$CONF"
[ ${#HOTSPOT_PASS} -ge 8 ] || fail "HOTSPOT_PASS braucht mindestens 8 Zeichen."
BASE=/opt/opti-segelspiel DATA=/var/lib/opti-segelspiel

echo "== 1/5 Programme"
P=""
command -v node >/dev/null || P="$P nodejs"
command -v curl >/dev/null || P="$P curl"
command -v python3 >/dev/null || P="$P python3"
command -v nft >/dev/null || [ -x /usr/sbin/nft ] || P="$P nftables"
command -v dnsmasq >/dev/null || [ -x /usr/sbin/dnsmasq ] || P="$P dnsmasq-base"
command -v chromium >/dev/null || command -v chromium-browser >/dev/null || P="$P chromium"
[ -z "$P" ] || { apt-get update -q; DEBIAN_FRONTEND=noninteractive apt-get install -yq --no-install-recommends $P; }
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 18 ] || fail "Node.js ist zu alt. Bitte ein aktuelles Raspberry Pi OS nehmen."

echo "== 2/5 Spiel"
mkdir -p "$BASE/versionen" "$DATA"
HERE=$(cd "$(dirname "${BASH_SOURCE[0]:-/nix/da}")" 2>/dev/null && cd .. && pwd || true)
SRC=
if [ -n "$HERE" ] && [ -f "$HERE/server.js" ] && [ -f "$HERE/pi/system.sh" ]; then SRC=$HERE
else
  SRC=$(mktemp -d)
  curl -fsSL "https://codeload.github.com/$REPO/tar.gz/refs/heads/$BRANCH" | tar -xz -C "$SRC" --strip-components=1 || fail "Das Spiel ließ sich nicht von github.com/$REPO laden."
fi
V=$(sed -n 's/^ *"version": *"\([0-9A-Za-z.-]*\)".*/\1/p' "$SRC/package.json" | head -1)
[ -n "$V" ] || fail "Keine Versionsnummer in package.json."
[ -d "$SRC/node_modules/serialport" ] || fail "Der Ordner node_modules fehlt."
if [ "$(readlink -f "$SRC")" != "$(readlink -f "$BASE/versionen/$V")" ]; then
  rm -rf "$BASE/versionen/$V"; mkdir -p "$BASE/versionen/$V"
  tar -C "$SRC" --exclude=.git --exclude='opti-diagnose*' --exclude='opti-rohwerte*' -cf - . | tar -C "$BASE/versionen/$V" -xf - --no-same-owner
fi
# Kalibrierung vom Laptop mitnehmen, wenn noch keine da ist
[ -f "$DATA/optis.json" ] || [ ! -f "$SRC/optis.json" ] || cp "$SRC/optis.json" "$DATA/optis.json"
chown -R root:root "$BASE"; chmod -R u=rwX,go=rX "$BASE"; chown -R "$APP_USER:" "$DATA"
ln -sfn "versionen/$V" "$BASE/aktuell.neu" && mv -Tf "$BASE/aktuell.neu" "$BASE/aktuell"

echo "== 3/5 Dienste und Autostart"
bash "$BASE/aktuell/pi/system.sh"
if command -v raspi-config >/dev/null; then
  raspi-config nonint do_boot_behaviour B4 || true   # ohne Passwort bis zum Desktop starten
  raspi-config nonint do_blanking 1 || true          # Bildschirm nie abschalten
  raspi-config nonint do_wifi_country "$WIFI_COUNTRY" || true
fi

echo "== 4/5 WLAN"
nmcli connection delete opti-hotspot >/dev/null 2>&1 || true
if [ "${HOTSPOT:-nein}" != ja ]; then
  echo "   der Pi bleibt im vorhandenen Netz; ein eigenes WLAN gibt es nur, wenn er kein bekanntes findet"
  nmcli -t -f NAME,TYPE connection show | sed -n 's/:802-11-wireless$//p' | grep -vx opti-notnetz | while IFS= read -r c; do
    nmcli connection modify "$c" connection.autoconnect yes || true
  done
else
# das WLAN, über das der Pi jetzt im Internet ist, künftig nur noch für Updates nehmen
NOW=$(nmcli -t -f NAME,TYPE connection show --active | sed -n 's/:802-11-wireless$//p' | grep -vx opti-hotspot | head -1 || true)
if [ -n "$NOW" ] && ! nmcli -t -f NAME connection show | grep -qx opti-internet; then
  nmcli connection clone "$NOW" opti-internet >/dev/null && nmcli connection modify opti-internet connection.autoconnect no
fi
nmcli -t -f NAME,TYPE connection show | sed -n 's/:802-11-wireless$//p' | grep -vx -e opti-hotspot -e opti-internet | while IFS= read -r c; do
  nmcli connection modify "$c" connection.autoconnect no || true
done
nmcli connection add type wifi con-name opti-hotspot ifname wlan0 autoconnect yes ssid "$HOTSPOT_SSID" \
  802-11-wireless.mode ap 802-11-wireless.band "$HOTSPOT_BAND" 802-11-wireless.channel "$HOTSPOT_CHANNEL" \
  802-11-wireless.powersave 2 wifi-sec.key-mgmt wpa-psk wifi-sec.proto rsn wifi-sec.pairwise ccmp wifi-sec.group ccmp wifi-sec.pmf 1 \
  wifi-sec.psk "$HOTSPOT_PASS" ipv4.method shared ipv4.addresses "$HOTSPOT_IP/24" ipv6.method disabled \
  connection.autoconnect-priority 100 connection.autoconnect-retries 0 >/dev/null
fi

echo "== 5/5 Probe"
systemctl restart opti-spiel.service
for _ in $(seq 1 20); do sleep 1; curl -fsS -m 2 "http://127.0.0.1:$PORT/info" 2>/dev/null | grep -q "\"version\":\"$V\"" && OK=1 && break; done
[ -n "${OK:-}" ] || fail "Das Spiel startet nicht. Grund:  journalctl -u opti-spiel -n 30"
echo
echo "Fertig. Version $V läuft."
if [ "${HOTSPOT:-nein}" != ja ]; then
  echo "Nach dem Neustart zeigt der Pi das Spiel im Vollbild. Trainer-Menü am Handy: http://$(hostname).local/t"
else
  echo "Nach dem Neustart zeigt der Pi das Spiel im Vollbild und macht das WLAN „$HOTSPOT_SSID“ auf (Passwort: $HOTSPOT_PASS)."
  echo "Trainer-Menü: http://$HOTSPOT_IP/t"
fi
echo "Jetzt neu starten:  sudo reboot"
