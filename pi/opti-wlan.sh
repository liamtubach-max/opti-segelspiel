#!/bin/bash
# Speichert ein WLAN. Ohne eigenen Hotspot verbindet sich der Pi künftig von selbst damit, mit Hotspot nimmt er es nur für
# Updates. Name und Passwort kommen über die Standardeingabe (2 Zeilen), vom Trainer-Handy.
set -eu
IFS= read -r SSID
IFS= read -r PASS || true
[ -n "$SSID" ] || exit 1
nmcli connection delete opti-internet >/dev/null 2>&1 || true
HOTSPOT=$(sed -n 's/^HOTSPOT="\([a-z]*\)".*/\1/p' /etc/opti-segelspiel.conf 2>/dev/null || true)
AUTO=yes; [ "$HOTSPOT" != ja ] || AUTO=no
set -- connection add type wifi con-name opti-internet ifname wlan0 autoconnect $AUTO ssid "$SSID"
[ -z "${PASS:-}" ] || set -- "$@" wifi-sec.key-mgmt wpa-psk wifi-sec.psk "$PASS"
nmcli "$@" >/dev/null
