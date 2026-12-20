"""
Kabelwickler für die USB-Kabel (LogiLink CU0255, 3 m, Ø 3,75 mm) des Opti-Segelspiels (CadQuery)
Flacher H-Wickler; optional nummeriert 1–10 (NUMMERN, 0,6 mm Einleger in zweiter Farbe auf der Bettseite).
Stapel: 10 Wickler übereinander mit 0,4 mm PLA-Trennschicht (PETG/PLA haften kaum aneinander).
Koordinaten: x = Länge, y = Breite, z = Dicke; z = 0 ist das Druckbett (= sichtbare Vorderseite mit Nummer).
Kabel läuft in Längsrichtung um den Wickler, durch die Kerben an den Enden.
Kabelenden: je ein Klemmschlitz in einem Horn (diagonal gegenüber), Kabel wird hineingedrückt.
"""
import cadquery as cq
import os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out_kabelwickler")
os.makedirs(OUT, exist_ok=True)

# ---------------- Hauptmaße ----------------
L, W, T = 115.0, 48.0, 2.4        # Außenmaße, Dicke (2,4 = 12 Schichten à 0,2)
R_OUT = 6.0                       # Außenecken
NOTCH_W, NOTCH_D, NOTCH_R = 26.0, 12.0, 3.0   # Kerben an den Enden (fassen ca. 15 Windungen)
RAIL = 6.0                        # Stege längs
WIN_X0, WIN_X1 = 18.0, 45.0       # Fenster links (rechts gespiegelt) – spart Filament
WIN_R = 4.0
CABLE_D = 3.75
CLAMP_SLOT = 3.0                  # Schlitzbreite (Kabel wird leicht gequetscht)
CLAMP_HOLE = 3.6                  # Kabel sitzt im Loch am Schlitzende
CLAMP_X = 5.0                     # Mitte Klemmschlitz ab Stirnseite
CLAMP_Y = 19.0                    # Lochmitte ab Mittellinie
NUMMERN = False                   # Nummern-Einleger (Trainer 22.11.: braucht er nicht)
INLAY_T = 0.6
SEP_T = 0.4                       # PLA-Trennschicht im Stapel (2 Schichten à 0,2)
TEXT_H = 15.0
def _font():  # erste vorhandene Schrift (Linux, Windows, macOS)
    for f in ("/usr/share/fonts/truetype/google-fonts/Poppins-Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
              "C:/Windows/Fonts/arialbd.ttf", "/Library/Fonts/Arial Bold.ttf", "/System/Library/Fonts/Supplemental/Arial Bold.ttf"):
        if os.path.exists(f):
            return f
    return "Arial"
FONT = os.environ.get("OPTI_SCHRIFT") or _font()


def body():
    b = cq.Workplane("XY").box(L, W, T, centered=(True, True, False))
    # Kerben an beiden Enden
    for s in (1, -1):
        b = b.cut(cq.Workplane("XY", origin=(s * (L / 2 - NOTCH_D / 2 + 1), 0, -1))
                  .rect(NOTCH_D + 2, NOTCH_W).extrude(T + 2))
    # Fenster
    win_w = W - 2 * RAIL
    for s in (1, -1):
        xc = s * (L / 2 - (WIN_X0 + WIN_X1) / 2)
        b = b.cut(cq.Workplane("XY", origin=(xc, 0, -1)).rect(WIN_X1 - WIN_X0, win_w).extrude(T + 2)
                  .edges("|Z").fillet(WIN_R))
    # Klemmschlitze (diagonal gegenüber), vom Kerbenrand ins Horn
    for sx, sy in ((-1, 1), (1, -1)):
        xc = sx * (L / 2 - CLAMP_X)
        y0 = sy * NOTCH_W / 2
        y1 = sy * CLAMP_Y
        slot = (cq.Workplane("XY", origin=(xc, (y0 + y1) / 2 - sy * 0.5, -1))
                .rect(CLAMP_SLOT, abs(y1 - y0) + 1).extrude(T + 2))
        hole = cq.Workplane("XY", origin=(xc, y1, -1)).circle(CLAMP_HOLE / 2).extrude(T + 2)
        b = b.cut(slot).cut(hole)
    return b


base0 = body()
# große Außenradien zuerst (nur die 4 Ecken bei |x| = L/2, |y| = W/2)
corner_edges = [e for e in base0.edges("|Z").vals()
                if abs(abs(e.Center().x) - L / 2) < 0.01 and abs(abs(e.Center().y) - W / 2) < 0.01]
base0 = base0.newObject(corner_edges).fillet(R_OUT)
# Kerbengrund-Radien
notch_edges = [e for e in base0.edges("|Z").vals()
               if abs(abs(e.Center().x) - (L / 2 - NOTCH_D)) < 0.01 and abs(abs(e.Center().y) - NOTCH_W / 2) < 0.01]
base0 = base0.newObject(notch_edges).fillet(NOTCH_R)
# Kerbenmund-Kanten etwas rund (Kabel schonen) – mit Klemmschlitz nahe dran, daher 2 mm
mouth_edges = [e for e in base0.edges("|Z").vals()
               if abs(abs(e.Center().x) - L / 2) < 0.01 and abs(abs(e.Center().y) - NOTCH_W / 2) < 0.01]
base0 = base0.newObject(mouth_edges).fillet(2.0)
# Klemmschlitz-Mund verrunden (Einführhilfe)
slot_mouth = [e for e in base0.edges("|Z").vals()
              if abs(abs(e.Center().y) - NOTCH_W / 2) < 0.01
              and abs(abs(e.Center().x) - (L / 2 - CLAMP_X)) < CLAMP_SLOT / 2 + 0.01]
base0 = base0.newObject(slot_mouth).fillet(0.8)

try:
    base0 = base0.faces(">Z").edges().fillet(0.8)
except Exception as e:
    print("Oberkante nicht verrundet:", e)
try:
    base0 = base0.faces("<Z").edges().chamfer(0.3)
except Exception as e:
    print("Bettfase nicht möglich:", e)

vol_base = base0.val().Volume()
print(f"Volumen Wickler: {vol_base / 1000:.2f} cm³  (~{vol_base / 1000 * 1.27:.1f} g PETG bei 100 %)")

stack_w, stack_n, stack_sep = [], [], []
for n in range(1, 11):
    txt = (cq.Workplane("XY").text(str(n), TEXT_H, INLAY_T, font="", fontPath=FONT,
                                   halign="center", valign="center", combine=False))
    # Bettseite = Vorderseite → Text spiegeln, damit er von vorn richtig lesbar ist
    txt = txt.mirror("YZ")
    inlay = txt.val()
    dz = (n - 1) * (T + SEP_T)
    if not NUMMERN:
        stack_w.append(base0.val().translate(cq.Vector(0, 0, dz)))
        continue
    wickler = base0.cut(cq.Workplane().add(inlay))
    name = f"Kabelwickler_{n:02d}"
    cq.exporters.export(wickler, os.path.join(OUT, f"{name}.stl"), tolerance=0.02, angularTolerance=0.1)
    cq.exporters.export(cq.Workplane().add(inlay), os.path.join(OUT, f"{name}_Nummer.stl"),
                        tolerance=0.02, angularTolerance=0.1)
    asm = cq.Assembly()
    asm.add(wickler, name="Wickler", color=cq.Color(0.1, 0.3, 0.8))
    asm.add(cq.Workplane().add(inlay), name="Nummer", color=cq.Color(1, 1, 1))
    asm.save(os.path.join(OUT, f"{name}.step"))
    stack_w.append(wickler.val().translate(cq.Vector(0, 0, dz)))
    stack_n.append(inlay.translate(cq.Vector(0, 0, dz)))

if not NUMMERN:   # ein einzelner Wickler ohne Nummer
    cq.exporters.export(base0, os.path.join(OUT, "Kabelwickler.stl"), tolerance=0.02, angularTolerance=0.1)
    cq.exporters.export(base0, os.path.join(OUT, "Kabelwickler.step"))

# ---------------- Stapel: 10 Wickler übereinander, dazwischen PLA-Trennschicht ----------------
# Trennschicht = Umriss des Wicklers (Schnitt in halber Höhe), so dass Fenster frei bleiben
foot = base0.section(T / 2).val()
sep0 = cq.Workplane().add(foot).toPending().extrude(SEP_T).translate((0, 0, -T / 2))
for n in range(1, 10):
    stack_sep.append(sep0.val().translate(cq.Vector(0, 0, n * T + (n - 1) * SEP_T)))
SD = os.path.join(OUT, "Stapel")
os.makedirs(SD, exist_ok=True)
for nm, objs in (("Stapel_Wickler_PETG", stack_w), ("Stapel_Nummern", stack_n), ("Stapel_Trennschicht_PLA", stack_sep)):
    if not objs:
        continue
    cq.exporters.export(cq.Workplane().add(cq.Compound.makeCompound(objs)), os.path.join(SD, nm + ".stl"),
                        tolerance=0.02, angularTolerance=0.1)
asm = cq.Assembly()
asm.add(cq.Compound.makeCompound(stack_w), name="Wickler_PETG", color=cq.Color(0.1, 0.3, 0.8))
if stack_n:
    asm.add(cq.Compound.makeCompound(stack_n), name="Nummern", color=cq.Color(1, 1, 1))
asm.add(cq.Compound.makeCompound(stack_sep), name="Trennschicht_PLA", color=cq.Color(0.9, 0.6, 0.1))
asm.save(os.path.join(SD, "Stapel_Kabelwickler.step"))
bb = cq.Compound.makeCompound(stack_w + stack_sep).BoundingBox()
print(f"Stapelhöhe {bb.zlen:.1f} mm, Trennschichten zusammen {sum(o.Volume() for o in stack_sep)/1000:.1f} cm³")
print("fertig:", OUT)
