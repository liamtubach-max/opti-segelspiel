#!/bin/bash
# Zeigt das Spiel im Vollbild. Wird beim Anmelden am Desktop gestartet (~/.config/labwc/autostart).
PORT=80
[ -r /etc/opti-segelspiel.env ] && PORT=$(sed -n 's/^PORT=//p' /etc/opti-segelspiel.env)
URL="http://localhost:${PORT:-80}"
DIR="$HOME/.config/opti-kiosk"
BROWSER=$(command -v chromium || command -v chromium-browser)
exec 9>"${XDG_RUNTIME_DIR:-/tmp}/opti-kiosk.lock"; flock -n 9 || exit 0 # nur einmal
until curl -fs -m 2 -o /dev/null "$URL/info"; do sleep 0.5; done # warten, bis der Server da ist
while true; do
  # nach einem Stromausfall nicht fragen, ob Seiten wiederhergestellt werden sollen
  sed -i 's/"exited_cleanly":false/"exited_cleanly":true/; s/"exit_type":"Crashed"/"exit_type":"Normal"/' "$DIR/Default/Preferences" 2>/dev/null
  "$BROWSER" --kiosk --noerrdialogs --disable-infobars --no-first-run --start-maximized --password-store=basic \
    --autoplay-policy=no-user-gesture-required --disable-session-crashed-bubble --disable-features=Translate \
    --check-for-update-interval=31536000 --user-data-dir="$DIR" "$URL/?kiosk=1" >/dev/null 2>&1
  sleep 2 # abgestürzt oder geschlossen: neu öffnen
done
