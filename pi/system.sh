#!/bin/bash
# Richtet Dienste, Rechte und Autostart für die aktuelle Version ein. Läuft bei der Einrichtung und nach jedem Update,
# darf also beliebig oft laufen.
set -eu
CONF=${OPTI_CONF:-/etc/opti-segelspiel.conf}
# shellcheck disable=SC1090
. "$CONF"
BASE=${BASE:-/opt/opti-segelspiel}
DATA=${DATA:-/var/lib/opti-segelspiel}
ROOT=${ROOT:-} # nur für Tests
HERE=$(cd "$(dirname "$0")" && pwd)

put() { # Datei nur schreiben, wenn sich der Inhalt ändert: put <Datei> <Rechte>
  local tmp; tmp=$(mktemp); cat > "$tmp"
  mkdir -p "$(dirname "$ROOT$1")"
  cmp -s "$tmp" "$ROOT$1" || install -m "$2" "$tmp" "$ROOT$1"
  chmod "$2" "$ROOT$1"; rm -f "$tmp"
}

{
  echo "PORT=${PORT:-80}"
  echo "OPTI_PI=1"
  echo "OPTI_BILD=${BILD:-1080}"
  echo "OPTI_DATA=$DATA"
  echo "OPTI_LOGS=/run/opti-segelspiel"
  if [ "${HOTSPOT:-nein}" = ja ]; then
    echo "OPTI_ADDR=${HOTSPOT_IP:-10.42.0.1}"
    echo "OPTI_WIFI_SSID=\"${HOTSPOT_SSID:-Opti-Segelspiel}\""
    echo "OPTI_WIFI_PASS=\"${HOTSPOT_PASS:-}\""
  fi
} | put /etc/opti-segelspiel.env 644

# WLAN nie schlafen legen: sonst kommen die Eingaben der Handys gebündelt und verspätet an
put /etc/NetworkManager/conf.d/opti-segelspiel.conf 644 <<E
[connection]
wifi.powersave=2
E

# Nur fürs eigene WLAN wichtig, sonst ohne Wirkung: Hängt der Pi dabei mit dem Kabel im Vereinsnetz, steht das Passwort
# vom Spiel-WLAN trotzdem für alle am Beamer. Deshalb kommen Geräte aus dem Spiel-WLAN nur bis zum Pi und nicht weiter ins Vereinsnetz (NetworkManager würde sie sonst durchlassen).
put /etc/opti-segelspiel.nft 644 <<E
table inet opti_segelspiel
delete table inet opti_segelspiel
table inet opti_segelspiel {
  chain weiterleiten {
    type filter hook forward priority -5; policy accept;
    iifname "wlan0" drop
  }
}
E
put /etc/systemd/system/opti-netz.service 644 <<E
[Unit]
Description=Opti-Segelspiel: Spiel-WLAN vom Vereinsnetz trennen
DefaultDependencies=no
After=local-fs.target
Before=network-pre.target NetworkManager.service
Wants=network-pre.target

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=$(command -v nft || echo /usr/sbin/nft) -f /etc/opti-segelspiel.nft

[Install]
WantedBy=multi-user.target
E

put /etc/systemd/system/opti-spiel.service 644 <<E
[Unit]
Description=Opti-Segelspiel
After=network.target
StartLimitIntervalSec=0

[Service]
User=$APP_USER
SupplementaryGroups=dialout
EnvironmentFile=/etc/opti-segelspiel.env
WorkingDirectory=$BASE/aktuell
ExecStart=$(command -v node) server.js
AmbientCapabilities=CAP_NET_BIND_SERVICE
RuntimeDirectory=opti-segelspiel
RuntimeDirectoryPreserve=yes
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
E

put /etc/systemd/system/opti-update@.service 644 <<E
[Unit]
Description=Opti-Segelspiel: Update (%i)

[Service]
Type=oneshot
ExecStart=/bin/bash $BASE/aktuell/pi/update.sh %i
TimeoutStartSec=15min
E

put /etc/systemd/system/opti-update.timer 644 <<E
[Unit]
Description=Opti-Segelspiel: mit Netzwerkkabel von selbst nach Updates sehen (lädt nur, installiert nicht)

[Timer]
OnBootSec=3min
OnUnitActiveSec=12h
Unit=opti-update@auto.service

[Install]
WantedBy=timers.target
E

put /etc/systemd/system/opti-knopf.service 644 <<E
[Unit]
Description=Opti-Segelspiel: ein Druck auf den Einschaltknopf schaltet den Pi sauber aus

[Service]
ExecStart=/usr/bin/python3 $BASE/aktuell/pi/opti-knopf.py
Restart=always
RestartSec=5
ProtectSystem=strict
ProtectHome=yes
PrivateNetwork=yes

[Install]
WantedBy=multi-user.target
E

put /etc/systemd/system/opti-notnetz.service 644 <<E
[Unit]
Description=Opti-Segelspiel: eigenes WLAN, wenn der Pi kein bekanntes findet
After=NetworkManager.service
Wants=NetworkManager.service
ConditionPathExists=$BASE/aktuell/pi/opti-notnetz.sh

[Service]
ExecStart=/bin/bash $BASE/aktuell/pi/opti-notnetz.sh
RuntimeDirectory=opti-netz
RuntimeDirectoryPreserve=yes
Restart=on-failure
RestartSec=10

[Install]
WantedBy=multi-user.target
E

# genau diese Befehle darf das Spiel als root ausführen, sonst nichts
put /etc/sudoers.d/opti-segelspiel 440 <<E
$APP_USER ALL=(root) NOPASSWD: /usr/bin/systemctl start --no-block opti-update@check.service, /usr/bin/systemctl start --no-block opti-update@install.service, /usr/bin/systemctl start --no-block opti-update@rollback.service, /usr/bin/systemctl poweroff, /usr/bin/systemctl reboot, /usr/local/sbin/opti-wlan ""
E
[ -n "$ROOT" ] || visudo -cqf /etc/sudoers.d/opti-segelspiel || { rm -f /etc/sudoers.d/opti-segelspiel; echo "sudoers fehlerhaft"; exit 1; }
put /usr/local/sbin/opti-wlan 755 < "$HERE/opti-wlan.sh"

# Protokolle des Systems nur im Arbeitsspeicher, schont die SD-Karte
put /etc/systemd/journald.conf.d/opti.conf 644 <<E
[Journal]
Storage=volatile
RuntimeMaxUse=32M
E

# Chromium soll nicht fragen, ob es die Seite übersetzen soll (die Seiten sind deutsch, das System meist englisch)
for d in /etc/chromium /etc/chromium-browser; do
  echo '{ "TranslateEnabled": false }' | put $d/policies/managed/opti-segelspiel.json 644
done

# Autostart des Vollbilds
H=$(getent passwd "$APP_USER" | cut -d: -f6); A="$ROOT$H/.config/labwc/autostart"
if ! grep -q 'aktuell/pi/kiosk.sh' "$A" 2>/dev/null; then
  mkdir -p "$(dirname "$A")"; echo "bash $BASE/aktuell/pi/kiosk.sh &" >> "$A"
  chown "$APP_USER:" "$ROOT$H/.config" "$(dirname "$A")" "$A"
fi

mkdir -p "$DATA"; chown "$APP_USER:" "$DATA"
systemctl daemon-reload
systemctl enable opti-netz.service opti-notnetz.service opti-knopf.service opti-spiel.service opti-update.timer >/dev/null 2>&1
systemctl start opti-netz.service
# verteilt im eigenen WLAN die Adressen; ist auf dem Raspberry Pi OS normalerweise schon da
[ -n "$ROOT" ] || command -v dnsmasq >/dev/null || [ -x /usr/sbin/dnsmasq ] || DEBIAN_FRONTEND=noninteractive apt-get install -yq --no-install-recommends dnsmasq-base >/dev/null 2>&1 || true
systemctl restart opti-notnetz.service || echo "Der Dienst für das eigene WLAN startet nicht (journalctl -u opti-notnetz)."
systemctl restart opti-knopf.service || echo "Der Einschaltknopf-Dienst startet nicht (journalctl -u opti-knopf)."
