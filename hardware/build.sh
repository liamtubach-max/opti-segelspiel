#!/usr/bin/env bash
# Baut alle 3D-Dateien aus den CadQuery-Skripten und packt sie in eine Zip-Datei.
# Aufruf: bash hardware/build.sh [Ziel-Zip]   (braucht Python mit cadquery: pip install cadquery)
set -euo pipefail
cd "$(dirname "$0")/cad"
ZIP=${1:-$PWD/../Opti-Fernbedienung-3D-Dateien.zip}
PY=${PYTHON:-python3}
rm -rf out out_einschmelz out_box out_kabelwickler pack
OPTI_BEFESTIGUNG=einschmelz "$PY" opti_fernbedienung.py   # ältere Bauart mit Einschmelzmuttern
rm -rf out_einschmelz && mv out out_einschmelz
"$PY" opti_fernbedienung.py
"$PY" empfaenger_box.py
"$PY" kabelwickler.py
mkdir -p pack/Fernbedienung pack/Fernbedienung_Einschmelzmuttern pack/Empfaenger pack/Kabelwickler
cp out/Opti_Rumpf.* out/Opti_Pinne.* out/Opti_Schotknopf.* out/Opti_Anschlag.* out/Opti_Deck_* out/Opti_Schotknopf_Probe*.stl pack/Fernbedienung/
cp out_einschmelz/Opti_Rumpf.* out_einschmelz/Opti_Anschlag.* out_einschmelz/Opti_Deck_* pack/Fernbedienung_Einschmelzmuttern/
cp out_box/Empfaenger_Unterteil.* out_box/Empfaenger_Deckel.stl out_box/Empfaenger_Deckel_Schrift.stl out_box/Empfaenger_Deckel_mit_Schrift.step pack/Empfaenger/
cp out_kabelwickler/Kabelwickler.stl out_kabelwickler/Kabelwickler.step pack/Kabelwickler/
cp ../LIESMICH.txt pack/
rm -f "$ZIP"
(cd pack && zip -qr "$ZIP" .)
echo "Fertig: $ZIP"
