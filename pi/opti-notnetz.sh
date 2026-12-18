#!/bin/bash
# Findet der Pi kein bekanntes WLAN, macht er ein eigenes auf, damit Trainer-Menü und Handys trotzdem gehen (Dienst opti-notnetz).
#
#   Ohne Netz (kein WLAN, kein Kabel) 60 s lang:  eigenes WLAN an. Name, Passwort und Adresse stehen am Beamer.
#   Trainer trägt ein WLAN ein (opti-wlan):       gleich dorthin wechseln; klappt es nicht, kommt das eigene WLAN wieder.
#   Niemand im eigenen WLAN:                      nach 3 min, danach alle 5 min nach bekannten WLANs sehen (z. B. Router startet
#                                                 langsamer als der Pi). Solange ein Handy verbunden ist, bleibt es an.
#   Netzwerkkabel steckt und niemand verbunden:   eigenes WLAN aus.
#
# Nur mit HOTSPOT="nein" in /etc/opti-segelspiel.conf. "ja": dauernd eigenes WLAN (pi/install.sh), "nie": gar keins.
# Stand für das Spiel: /run/opti-netz/stand (JSON). Auftrag von opti-wlan: /run/opti-netz/neu
set -u
CONF=${OPTI_CONF:-/etc/opti-segelspiel.conf}
# shellcheck disable=SC1090
. "$CONF"
[ "${HOTSPOT:-nein}" = nein ] || { echo "HOTSPOT=$HOTSPOT: nichts zu tun"; exit 0; }
DIR=${OPTI_NETZ:-/run/opti-netz}
AP=opti-notnetz
SSID=${HOTSPOT_SSID:-Opti-Segelspiel}; PASS=${HOTSPOT_PASS:-optisegeln}; IP=${HOTSPOT_IP:-10.42.0.1}
BAND=${HOTSPOT_BAND:-a}; KANAL=${HOTSPOT_CHANNEL:-36}
TAKT=${TAKT:-3} WARTEN=${WARTEN:-60} ERSTER=${ERSTER:-180} WIEDER=${WIEDER:-300} # Sekunden
mkdir -p "$DIR"

jetzt() { cut -d. -f1 /proc/uptime; } # läuft auch richtig, wenn die Uhrzeit nach dem Einschalten springt
js() { printf '%s' "$1" | tr -d '\000-\037' | sed 's/\\/\\\\/g; s/"/\\"/g'; }
stand() { # stand <1 = eigenes WLAN an> <Meldung>
  printf '{"ap":%s,"ssid":"%s","pass":"%s","ip":"%s","msg":"%s"}\n' "$1" "$(js "$SSID")" "$(js "$PASS")" "$IP" "$(js "$2")" > "$DIR/stand.neu"
  chmod 644 "$DIR/stand.neu"; mv -f "$DIR/stand.neu" "$DIR/stand"; [ -z "$2" ] || echo "$2"
}
# Geräte: „Typ:Zustand:Verbindung“
geraete() { nmcli -e no -t -f TYPE,STATE,CONNECTION device 2>/dev/null; }
kabel() { geraete | grep -q '^ethernet:connected:'; }
wlan_da() { geraete | grep '^wifi:connected:' | grep -qvx "wifi:connected:$AP"; }
ap_da() { geraete | grep -qx "wifi:connected:$AP"; }
gaeste() { iw dev wlan0 station dump 2>/dev/null | grep -c '^Station'; }

ap_an() { # ap_an <Meldung>
  nmcli connection delete "$AP" >/dev/null 2>&1
  nmcli connection add type wifi con-name "$AP" ifname wlan0 autoconnect no ssid "$SSID" \
    802-11-wireless.mode ap 802-11-wireless.band "$BAND" 802-11-wireless.channel "$KANAL" \
    802-11-wireless.powersave 2 wifi-sec.key-mgmt wpa-psk wifi-sec.proto rsn wifi-sec.pairwise ccmp wifi-sec.group ccmp wifi-sec.pmf 1 \
    wifi-sec.psk "$PASS" ipv4.method shared ipv4.addresses "$IP/24" ipv6.method disabled >/dev/null || return 1
  if ! nmcli --wait 25 connection up "$AP" >/dev/null 2>&1; then
    # 5 GHz geht nicht (z. B. Land nicht eingestellt): 2,4 GHz, weit weg vom Kanal 1 der Fernbedienungen
    nmcli connection modify "$AP" 802-11-wireless.band bg 802-11-wireless.channel 11 >/dev/null 2>&1
    nmcli --wait 25 connection up "$AP" >/dev/null 2>&1 || { echo "Eigenes WLAN startet nicht"; stand 0 ""; return 1; }
  fi
  stand 1 "$1"; SEIT=$(jetzt)
}
ap_aus() { nmcli connection down "$AP" >/dev/null 2>&1; }
# alle gespeicherten WLANs durchgehen, die gerade zu sehen sind, zuletzt benutzte zuerst
bekannte() {
  local sicht name ssid
  nmcli device wifi rescan >/dev/null 2>&1; sleep "$TAKT"; sleep "$TAKT"
  sicht=$(nmcli -e no -t -f SSID device wifi list 2>/dev/null)
  while IFS= read -r name; do
    [ -n "$name" ] && [ "$name" != "$AP" ] || continue
    ssid=$(nmcli -e no -g 802-11-wireless.ssid connection show "$name" 2>/dev/null)
    [ -n "$ssid" ] && printf '%s\n' "$sicht" | grep -qxF -- "$ssid" || continue
    nmcli --wait 30 connection up "$name" >/dev/null 2>&1 && return 0
  done < <(nmcli -e no -t -f TIMESTAMP,TYPE,NAME connection show 2>/dev/null | sort -t: -k1,1nr | sed -n 's/^[0-9]*:802-11-wireless://p')
  return 1
}

LEER=$(jetzt); SEIT=$LEER; PAUSE=$ERSTER; AN=0
if ap_da; then AN=1; stand 1 ""; else stand 0 ""; fi # nach einem Update kann das eigene WLAN noch an sein
[ "$AN" = 1 ] || rm -f "$DIR/neu"
while :; do
  sleep "$TAKT"
  if [ "$AN" = 0 ]; then
    rm -f "$DIR/neu" # ohne eigenes WLAN verbindet sich der Pi von selbst
    if kabel || wlan_da; then LEER=$(jetzt); continue; fi
    [ $(( $(jetzt) - LEER )) -ge "$WARTEN" ] || continue
    if ap_an "Kein bekanntes WLAN gefunden."; then AN=1; PAUSE=$ERSTER; else LEER=$(jetzt); fi
    continue
  fi
  if [ -f "$DIR/neu" ]; then # Trainer hat ein WLAN eingetragen
    NAME=$(head -1 "$DIR/neu"); rm -f "$DIR/neu"
    stand 1 "Der Pi verbindet sich mit „$NAME“ …"; sleep "$TAKT" # die Meldung soll noch auf dem Handy ankommen
    ap_aus; nmcli device wifi rescan >/dev/null 2>&1; sleep "$TAKT"; sleep "$TAKT"
    if nmcli --wait 40 connection up opti-internet >/dev/null 2>&1; then AN=0; LEER=$(jetzt); stand 0 "Verbunden mit „$NAME“."
    else ap_an "„$NAME“ geht nicht. Stimmen Name und Passwort?" || { AN=0; LEER=$(jetzt); }; fi
    continue
  fi
  if ! ap_da; then AN=0; LEER=$(jetzt); stand 0 ""; continue; fi # von Hand ausgeschaltet oder abgestürzt
  if [ "$(gaeste)" -gt 0 ]; then SEIT=$(jetzt); PAUSE=$WIEDER; continue; fi
  if kabel; then ap_aus; AN=0; stand 0 ""; continue; fi
  [ $(( $(jetzt) - SEIT )) -ge "$PAUSE" ] || continue
  PAUSE=$WIEDER; ap_aus
  if bekannte; then AN=0; LEER=$(jetzt); stand 0 ""; else ap_an "" || { AN=0; LEER=$(jetzt); }; fi
done
