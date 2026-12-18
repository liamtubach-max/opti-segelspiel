#!/bin/bash
# Zeigt das Spiel im Vollbild. Wird beim Anmelden am Desktop gestartet (~/.config/labwc/autostart).
ENVF=${OPTI_ENVF:-/etc/opti-segelspiel.env} # OPTI_ENVF nur für Tests
PORT=80; BILD=1080
[ -r "$ENVF" ] && PORT=$(sed -n 's/^PORT=//p' "$ENVF") && BILD=$(sed -n 's/^OPTI_BILD=//p' "$ENVF")
URL="http://localhost:${PORT:-80}"
DIR="$HOME/.config/opti-kiosk"
BROWSER=$(command -v chromium || command -v chromium-browser)
exec 9>"${XDG_RUNTIME_DIR:-/tmp}/opti-kiosk.lock"; flock -n 9 || exit 0 # nur einmal

# An 4K-Fernsehern gibt der Pi oft nur 30 Bilder pro Sekunde aus, das ruckelt. Das Spiel zeichnet ohnehin in Full HD. Darum:
# Ist der Bildschirm breiter als Full HD oder langsamer als 50 Hz und kann er Full HD mit 50 bis 60 Hz, wird das eingestellt.
# Je Bildschirm nur ein Versuch. Abschalten: BILD="original" in /etc/opti-segelspiel.conf
STAND="${XDG_RUNTIME_DIR:-/tmp}/opti-bild"; VERSUCHT=" "
bildschirme() { # je eingeschaltetem Bildschirm: Anschluss Breite Höhe Hz und die beste Frequenz für Full HD (0 = kann er nicht)
  timeout 5 wlr-randr 2>/dev/null | awk '
    function aus() { if (n != "" && an == "yes" && w) print n, w, h, hz, best }
    /^[^ ]/ { aus(); n = $1; an = ""; w = 0; h = 0; hz = 0; best = 0 }
    /^  Enabled:/ { an = $2 }
    /^    [0-9]+x[0-9]+ px/ { split($1, a, "x"); f = $3 + 0
      if (a[1] == 1920 && a[2] == 1080 && f >= 49 && f <= 61 && f > best + 0) best = $3
      if ($0 ~ /current/) { w = a[1]; h = a[2]; hz = $3 + 0 } }
    END { aus() }'
}
bild() {
  local n w h hz best
  while read -r n w h hz best; do
    if [ "$BILD" != original ] && [ "$best" != 0 ] && { [ "$w" -gt 1920 ] || { [ "${hz%.*}" -gt 0 ] && [ "${hz%.*}" -lt 49 ]; }; }; then
      case "$VERSUCHT" in *" $n:$w:$h:$hz "*) ;; *)
        VERSUCHT="$VERSUCHT$n:$w:$h:$hz "
        wlr-randr --output "$n" --mode "1920x1080@$best" >/dev/null 2>&1 && sleep 1;;
      esac
    fi
  done < <(bildschirme)
  bildschirme | { read -r n w h hz best && echo "${w}x${h} $hz" > "$STAND"; } # fürs Trainer-Menü
}
if command -v wlr-randr >/dev/null; then
  bild
  ( while sleep 10 && kill -0 $$ 2>/dev/null; do bild; done ) 9>&- & # auch wenn später ein anderer Bildschirm angesteckt wird
fi

until curl -fs -m 2 -o /dev/null "$URL/info"; do sleep 0.5; done # warten, bis der Server da ist
while true; do
  # nach einem Stromausfall nicht fragen, ob Seiten wiederhergestellt werden sollen
  sed -i 's/"exited_cleanly":false/"exited_cleanly":true/; s/"exit_type":"Crashed"/"exit_type":"Normal"/' "$DIR/Default/Preferences" 2>/dev/null
  "$BROWSER" --kiosk --noerrdialogs --disable-infobars --no-first-run --start-maximized --password-store=basic \
    --autoplay-policy=no-user-gesture-required --disable-session-crashed-bubble --disable-features=Translate \
    --check-for-update-interval=31536000 --user-data-dir="$DIR" "$URL/?kiosk=1" >/dev/null 2>&1
  sleep 2 # abgestürzt oder geschlossen: neu öffnen
done
