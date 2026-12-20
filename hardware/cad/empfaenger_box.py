"""
Empfänger-Box für das ESP8266-Devboard (CadQuery)
Koordinaten: x = 0 an der Platinen-Vorderkante (USB-Seite), x+ nach hinten; y+ = rechts (von oben gesehen,
USB zeigt vom Betrachter weg); z = Druckbett nach oben. Einheiten mm.
Zwei Teile: Unterteil (aufrecht drucken) und Deckel (mit der Oberseite aufs Bett). Zusammenschnappen, keine Schrauben.
"""
import cadquery as cq
import os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out_box")
os.makedirs(OUT, exist_ok=True)

# ---------------- Board (gemessen 17.11.2026) ----------------
PCB_L, PCB_W, PCB_T = 49.74, 25.9, 1.25
PIN_DOWN = 8.3            # Stiftleiste steht unten über (Spitzen stehen auf dem Boden)
TOP_H = 4.44              # höchstes Bauteil (ESP mit Blechgehäuse) ab Platinenoberseite
USB_OVH, USB_W, USB_H = 1.47, 8.95, 3.23   # Überstand, Breite, Höhe ab Platinenoberseite
LED_FROM_REAR, LED_FROM_LEFT = 6.55, 6.5
SHIELD_FROM_REAR = 7.8   # gemessen 17.11.: Blechgehäuse beginnt 7,8 mm vor der Hinterkante (mittig in der Breite)
SHIELD_X_FROM_REAR = SHIELD_FROM_REAR + 5.0   # Mitte des Niederhalters: sicher auf dem Blech, nicht an der Kante

# ---------------- Box ----------------
T_WALL, T_FLOOR, T_LID = 1.8, 1.6, 1.6
T_FRONT = 3.4             # Vorderwand (v3: ESP 1,8 mm weiter innen, Buchse endet ca. 1,9 mm hinter der Außenfläche)
CLR = 0.25                # Spiel Platine–Wand
R_OUT = 3.0               # Außenecken
OPEN_CLR = 0.25           # Spiel um die Buchse in der Öffnung (je Seite)
OPEN_R = 1.4              # Ecken der USB-Öffnung
LED_HOLE = 3.0
LIP_T, LIP_H = 1.2, 3.0   # Lippe am Deckel (innen an den Wänden)
SNAP = 0.7                # Rasthöhe (v3: vorher 0,45, Deckel war zu lose)
SNAP_LEN = 20.0
LIP_CLR = 0.08            # Spiel Lippe–Wand je Seite (v3: vorher 0,2)
CRUSH = 0.1               # Quetschrippen: so weit greifen sie in die Platine (gegen Klappern)
PRESS = 0.2               # Niederhalter drücken so weit auf Buchse/Blech (Vorspannung)

z_pcb_bot = T_FLOOR + PIN_DOWN
z_pcb_top = z_pcb_bot + PCB_T
z_top_comp = z_pcb_top + TOP_H
z_split = z_top_comp + 0.6          # Innenseite Deckel = Trennebene
H_TOTAL = z_split + T_LID

x_in0 = 0.0                          # Innenseite Vorderwand = Platinenvorderkante (Platine liegt an)
x_in1 = PCB_L + CLR
y_in = PCB_W / 2 + CLR
x_out0, x_out1 = x_in0 - T_FRONT, x_in1 + T_WALL
y_out = y_in + T_WALL
OL, OW = x_out1 - x_out0, 2 * y_out
xc = (x_out0 + x_out1) / 2

# USB-Öffnung
o_w = USB_W + 2 * OPEN_CLR
o_z0 = z_pcb_top - 0.2
o_z1 = z_pcb_top + USB_H + OPEN_CLR

# ---------------- Unterteil ----------------
base = (cq.Workplane("XY", origin=(xc, 0, 0)).rect(OL, OW).extrude(z_split)
        .edges("|Z").fillet(R_OUT))
base = base.faces("<Z").edges().chamfer(0.6)                                    # Bettkante
base = base.cut(cq.Workplane("XY", origin=((x_in0 + x_in1) / 2, 0, T_FLOOR)).rect(x_in1 - x_in0, 2 * y_in)
                .extrude(z_split).edges("|Z").fillet(0.5))
# Schlitz in der Vorderwand von oben bis zur Unterkante der Öffnung (unten gerundet), oben füllt die Zunge des Deckels
notch = (cq.Workplane("YZ", origin=(x_out0 - 1, 0, o_z0)).center(0, (z_split + 1 - o_z0) / 2)
         .rect(o_w, z_split + 1 - o_z0).extrude(T_FRONT + 2))
notch = notch.edges("|X and <Z").fillet(OPEN_R)
base = base.cut(notch)
# Rastnuten innen in den Längswänden
for s in (1, -1):
    zg = z_split - LIP_H + 0.9
    prof = (cq.Workplane("YZ", origin=(xc - SNAP_LEN / 2, 0, 0))
            .polyline([(s * y_in, zg - SNAP), (s * (y_in + SNAP), zg), (s * y_in, zg + SNAP)]).close()
            .extrude(SNAP_LEN))
    base = base.cut(prof)
# Kerbe zum Öffnen (Schraubendreher) hinten an der Trennkante
base = base.cut(cq.Workplane("XY", origin=(x_out1 - T_WALL / 2, 0, z_split - 1.0)).rect(T_WALL + 1, 6).extrude(2)
                .edges("|Z").fillet(0.5))
# Quetschrippen auf Platinenhöhe gegen Klappern: 2 je Längswand, 2 an der Rückwand (Platine liegt vorn an der Wand)
def _rib(x, y, nx, ny, gap):
    r = 0.6                                                   # Rippe als Halbzylinder, ragt gap + CRUSH aus der Wand
    c = cq.Workplane("XY", origin=(x + nx * (r - gap - CRUSH), y + ny * (r - gap - CRUSH), z_pcb_bot - 1.5)) \
          .circle(r).extrude(z_pcb_top - z_pcb_bot + 2.0)
    return c.edges(">Z").chamfer(0.4)
for s_ in (1, -1):
    for xr in (10.0, PCB_L - 10.0):
        base = base.union(_rib(xr, s_ * y_in, 0, s_, CLR))
    base = base.union(_rib(x_in1, s_ * 7.0, 1, 0, x_in1 - PCB_L))

# ---------------- Deckel ----------------
lid = (cq.Workplane("XY", origin=(xc, 0, z_split)).rect(OL, OW).extrude(T_LID)
       .edges("|Z").fillet(R_OUT))
lid = lid.faces(">Z").edges().fillet(1.2)
# Lippe innen an den Wänden
lip = (cq.Workplane("XY", origin=((x_in0 + x_in1) / 2, 0, z_split - LIP_H)).rect(x_in1 - x_in0 - 2 * LIP_CLR, 2 * y_in - 2 * LIP_CLR)
       .extrude(LIP_H + 0.1).edges("|Z").fillet(0.8))
lip = lip.cut(cq.Workplane("XY", origin=((x_in0 + x_in1) / 2, 0, z_split - LIP_H - 1))
              .rect(x_in1 - x_in0 - 2 * LIP_CLR - 2 * LIP_T, 2 * y_in - 2 * LIP_CLR - 2 * LIP_T).extrude(LIP_H + 1.2)
              .edges("|Z").fillet(0.4))
lip = lip.cut(cq.Workplane("XY", origin=(x_in0 + 3, 0, z_split - LIP_H - 1)).rect(10, o_w + 4).extrude(LIP_H + 1))  # Platz an der Buchse
lid = lid.union(lip)
# Rastnasen
for s in (1, -1):
    zg = z_split - LIP_H + 0.9
    yl = s * (y_in - LIP_CLR)
    lid = lid.union(cq.Workplane("YZ", origin=(xc - (SNAP_LEN - 1) / 2, 0, 0))
                    .polyline([(yl, zg - SNAP), (yl + s * (SNAP + LIP_CLR - 0.05), zg), (yl, zg + SNAP)]).close()
                    .extrude(SNAP_LEN - 1))
# Zunge: füllt den Schlitz über der Öffnung, unten gerundet, drückt oben auf die Buchse
tongue = (cq.Workplane("YZ", origin=(x_out0 + 0.0, 0, o_z1)).center(0, (z_split + 0.1 - o_z1) / 2)
          .rect(o_w - 0.3, z_split + 0.1 - o_z1).extrude(T_FRONT))
tongue = tongue.edges("|X and <Z").fillet(OPEN_R - 0.15)
lid = lid.union(tongue)
lid = lid.union(cq.Workplane("XY", origin=(1.5, 0, z_pcb_top + USB_H - PRESS)).rect(3.0, USB_W - 1).extrude(z_split - z_pcb_top - USB_H + PRESS + 0.1)
                .edges("|Z").fillet(0.5))                                         # Niederhalter auf der Buchse
# Niederhalter auf dem Blechgehäuse
lid = lid.union(cq.Workplane("XY", origin=(PCB_L - SHIELD_X_FROM_REAR, 0, z_top_comp - PRESS)).circle(2.5)
                .extrude(z_split - z_top_comp + PRESS + 0.1))
# LED-Fenster: entfällt (v3, Wunsch Trainer)

# Beschriftung als Einleger im Deckel (wie die Namen auf den Optis: eigener Körper, eigene Farbe, 0,6 mm tief).
# Lesbar von der Längsseite, USB-Buchse links. Text hier ändern:
LABEL_LINES = [("Opti-Empfänger", 6.5)] + ([(os.environ["OPTI_VEREIN"], 4.5)] if os.environ.get("OPTI_VEREIN") else [])  # zweite Zeile z. B. OPTI_VEREIN="SVK-Jugend"     # (Text, Schriftgröße)
def _font():  # erste vorhandene Schrift (Linux, Windows, macOS)
    for f in ("/usr/share/fonts/truetype/google-fonts/Poppins-Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
              "C:/Windows/Fonts/arialbd.ttf", "/Library/Fonts/Arial Bold.ttf", "/System/Library/Fonts/Supplemental/Arial Bold.ttf"):
        if os.path.exists(f):
            return f
    return "Arial"
LABEL_FONT = os.environ.get("OPTI_SCHRIFT") or _font()
LABEL_DEPTH = 0.6
LABEL_MAXW = OL - 2 * (R_OUT + 2.0)
def _label():
    out, y, gap = None, 0.0, 1.6
    hs = [fs for _, fs in LABEL_LINES]
    ytop = (sum(hs) + gap * (len(hs) - 1)) / 2
    for txt, fs in LABEL_LINES:
        t = cq.Workplane("XY").text(txt, fs, LABEL_DEPTH, fontPath=LABEL_FONT, halign="center", valign="center")
        w = t.val().BoundingBox().xlen
        if w > LABEL_MAXW:
            fs = fs * LABEL_MAXW / w
            t = cq.Workplane("XY").text(txt, fs, LABEL_DEPTH, fontPath=LABEL_FONT, halign="center", valign="center")
        yc = ytop - fs / 2
        t = t.translate((xc, yc, H_TOTAL - LABEL_DEPTH))
        out = t if out is None else out.union(t)
        ytop -= fs + gap
    return out
label = _label()
lid = lid.cut(label)

# ---------------- Dummy ----------------
board = (cq.Workplane("XY", origin=(0, -PCB_W / 2, z_pcb_bot)).box(PCB_L, PCB_W, PCB_T, centered=False)
         .union(cq.Workplane("XY", origin=(-USB_OVH, -USB_W / 2, z_pcb_top)).box(7.3, USB_W, USB_H, centered=False))
         .union(cq.Workplane("XY", origin=(PCB_L - SHIELD_FROM_REAR - 15, -6, z_pcb_top)).box(15, 12, TOP_H, centered=False))
         .union(cq.Workplane("XY", origin=(5, -PCB_W / 2 + 0.6, T_FLOOR)).box(38.1, 1.3, PIN_DOWN, centered=False))
         .union(cq.Workplane("XY", origin=(5, PCB_W / 2 - 1.9, T_FLOOR)).box(38.1, 1.3, PIN_DOWN, centered=False)))

if __name__ == "__main__":
    print(f"Außen {OL:.1f} x {OW:.1f} x {H_TOTAL:.1f} mm, Öffnung {o_w:.2f} x {o_z1 - o_z0:.2f}")
    cq.exporters.export(label, os.path.join(OUT, "Empfaenger_Deckel_Schrift.stl"), tolerance=0.01, angularTolerance=0.1)
    _a = cq.Assembly(name="Empfaenger_Deckel")          # Deckel + Schrift als zwei Körper -> Farbe im Slicer zuweisen
    _a.add(lid, name="Deckel", color=cq.Color(0.2, 0.45, 0.85)); _a.add(label, name="Schrift", color=cq.Color(1, 1, 1))
    _a.export(os.path.join(OUT, "Empfaenger_Deckel_mit_Schrift.step"))
    for n, p in (("Unterteil", base), ("Deckel", lid)):
        print(n, "gültig", p.val().isValid(), round(p.val().Volume()))
        cq.exporters.export(p, os.path.join(OUT, f"Empfaenger_{n}.step"))
        cq.exporters.export(p, os.path.join(OUT, f"Empfaenger_{n}.stl"), tolerance=0.02, angularTolerance=0.1)
    asm = cq.Assembly(name="Empfaenger_Box")
    asm.add(base, name="Unterteil", color=cq.Color(0.95, 0.95, 0.95))
    asm.add(lid, name="Deckel", color=cq.Color(0.2, 0.45, 0.85))
    asm.add(label, name="Schrift", color=cq.Color(1, 1, 1))
    asm.add(board, name="ESP8266", color=cq.Color(0.1, 0.3, 0.15))
    asm.export(os.path.join(OUT, "Empfaenger_Baugruppe.step"))
    print("Unterteil x Deckel", round(base.intersect(lid).val().Volume(), 2))
    print("Board x Unterteil", round(board.intersect(base).val().Volume(), 2), " Board x Deckel", round(board.intersect(lid).val().Volume(), 2))
    for f in sorted(os.listdir(OUT)):
        if f.endswith(".step"):
            print("STEP", f, len(cq.importers.importStep(os.path.join(OUT, f)).solids().vals()), "Körper")
