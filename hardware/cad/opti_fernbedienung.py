"""
Opti-Fernbedienung – parametrisches Gehäuse (CadQuery)
Koordinaten: x = Bug (0) -> Heck, y = Steuerbord +, z = Druckbett (0) nach oben. Einheiten mm.
Version 13 (20.12.2026): ohne Einschmelzmuttern. Deck mit Schrauben für Kunststoff (selbstschneidend) direkt in die
Säulen, Pinnen-Anschläge von unten angeschraubt statt gesteckt (kein Presssitz mehr). Alte Bauart: BEFESTIGUNG = "einschmelz".
Bauteilmaße aus Datenblättern (ALPS RK09L1140A2U, TRU F3031N, ESP32-C3 SuperMini) – nach Lieferung nachmessen!

Aufruf:  python opti_fernbedienung.py            -> Teile mit allen Namen aus NAMES
         python opti_fernbedienung.py 1.0        -> andere Größe (SCALE)
"""
import cadquery as cq
import math, os, sys

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)

# ---------------- Parameter ----------------
SCALE    = float(sys.argv[1]) if len(sys.argv) > 1 and __name__ == "__main__" else float(os.environ.get("OPTI_SCALE", 125.0 / 105.0))  # Länge/Breite (Höhe bleibt); 17.11.: 125 mm lang
NAMES    = [n.strip() for n in os.environ.get("OPTI_NAMEN", "Opti").split(",") if n.strip()]  # Namen auf dem Deck, z. B. OPTI_NAMEN="Tim,Emma"
NAME_FS  = 9.5                 # einheitliche Schriftgröße (wird nur verkleinert, wenn ein Name nicht passt)
def _font():  # erste vorhandene Schrift (Linux, Windows, macOS)
    for f in ("/usr/share/fonts/truetype/google-fonts/Poppins-Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
              "C:/Windows/Fonts/arialbd.ttf", "/Library/Fonts/Arial Bold.ttf", "/System/Library/Fonts/Supplemental/Arial Bold.ttf"):
        if os.path.exists(f):
            return f
    return "Arial"
FONT     = os.environ.get("OPTI_SCHRIFT") or _font()
TEXT_DEPTH = 0.6               # Schrift-Einleger (2 Schichten bei 0,3 mm; eigene Farbe)

H_HULL   = 19.5    # Oberkante Rumpf (= Unterseite Deck)
T_DECK   = 2.5
T_WALL   = 1.8
T_FLOOR  = 1.8                   # = Schalendicke
CLR      = 0.7     # Abstand Deck-Lippe zur Bordwand oben; unten an der Lippe ca. 0,1 (Wand ausgestellt). 18.11.: vorher 1,0, Deck saß locker
RUB      = 0.8     # Scheuerleiste: Deck steht rundum so weit über
CHAMF_BED = 0.6    # Fase an Bettkanten

S = SCALE
L = 105.0 * S
# Rumpfform wie ein Opti (17.11.2026): Prahm mit Bug- und Heckspiegel, harte Kimm, ausgestellte Seiten,
# Sprung im Boden (Bug deutlich hoch, Heck leicht), größte Breite etwas hinter der Mitte.
HB  = 30.5 * S / (125.0 / 105.0)                   # halbe größte Breite an Deck
U_ST = [0.0, .1, .2, .35, .5, .65, .8, .9, 1.0]    # Stationen (Anteil der Länge)
HS_ST = [.58, .80, .92, .99, 1.0, .99, .95, .91, .86]   # Deckslinie (Anteil von HB)
HC_ST = [.36, .53, .65, .74, .77, .77, .74, .71, .68]   # Kimm/Boden (Anteil von HB)
ROCK_BOW, ROCK_BOW_X = 0.0, 30.0                   # Sprung am Bug: Höhe, Länge (17.11.: Trainer will unten flach)
ROCK_ST, ROCK_ST_X = 0.0, 15.0                     # Sprung am Heck
XB_BOW, XB_ST = 7.5, L - 2.5                       # Unterkante der geneigten Spiegel

def _lerp(u, arr):
    for i in range(len(U_ST) - 1):
        if U_ST[i] <= u <= U_ST[i + 1]:
            t = (u - U_ST[i]) / (U_ST[i + 1] - U_ST[i]); return arr[i] + (arr[i + 1] - arr[i]) * t
    return arr[-1] if u > 1 else arr[0]
def zb(x):
    """Unterkante Boden (Sprung) an Stelle x."""
    if x < ROCK_BOW_X: return ROCK_BOW * (1 - x / ROCK_BOW_X) ** 2
    if x > L - ROCK_ST_X: return ROCK_ST * ((x - (L - ROCK_ST_X)) / ROCK_ST_X) ** 2
    return 0.0
def x_stern(z):
    """Außenkante Heckspiegel auf Höhe z."""
    z0 = zb(XB_ST); return XB_ST + (L - XB_ST) * (z - z0) / (H_HULL - z0)

# ESP32-C3 SuperMini
ESP_L, ESP_W, ESP_T = 22.5, 18.0, 0.85        # gemessen 16.11.
USB_OVH, USB_W, USB_H = 1.4, 9.0, 3.16         # gemessen: Überstand 1,4, Höhe 3,16
ESP_H_ANT = 1.86                               # gemessen: Dicke hinten an der Antenne (inkl. Platine)
ESP_X0   = 16.8                # Vorderkante Platine – 1 cm weiter innen, davor Führung für den Stecker
# Steckerkörper LogiLink CU0255, aus dem Produktfoto gemessen (Maßstab: USB-C-Metallstecker 8,25 / 6,65 mm):
#   Steckerkörper 9,9 breit x ca. 5,8 dick (Dicke geschätzt) x 17,2 lang, Knickschutz Ø 4,9 x 7,1, Kabel Ø ca. 3,2
PLUG_W, PLUG_H, PLUG_R = 11.2, 7.0, 3.5   # Führung; Steckerkörper gemessen 18.11.: 10,7 x 6,5, Schmalseiten halbrund
_floor_bow = zb(XB_BOW) + T_FLOOR                   # Bodenoberkante am Bugspiegel (Sprung!)
ESP_ZB   = _floor_bow + 0.3 + PLUG_H / 2 - USB_H / 2 - ESP_T   # so hoch, dass die Steckeröffnung über dem Boden liegt

# Drehpoti ALPS RK09L1140A2U (stehend)
# Gehäuse liegt außermittig zur Achse: 4,85 mm zur einen, 6,5 mm zur anderen Seite (Pin-Seite) -> kurze Seite nach hinten
POT_AFT, POT_FWD, POT_W, POT_DEPTH = 4.85, 6.5, 10.7, 10.0
T_TRANSOM = 1.2                   # Heckspiegel am Poti örtlich dünner
_z_body = H_HULL - 2.5 - POT_DEPTH                     # Unterkante Potigehäuse
POT_CLR  = 1.0                   # Luft zwischen Potigehäuse und Heckspiegel (Toleranz Bauteil + Druck)
POT_X    = x_stern(_z_body) - T_TRANSOM - POT_AFT - POT_CLR   # so weit hinten wie sicher möglich
BUSH_D, BUSH_L = 9.0, 7.5        # gemessen 18.11.: Gewindehülse steht 2,5 mm übers Deck
SHAFT_D  = 6.0
D_FLAT   = 4.5
BOSS_D, BOSS_H = 13.0, 2.5
NUT_AF, NUT_T = 10.9, 2.0        # Mutter SW 10,9 (gemessen 18.11.)
SHAFT_TOP = 15.05                # Welle steht so weit übers Deck (gemessen 18.11.)
D_START = 1.0                    # Abflachung beginnt 1 mm über der Gewindehülse
SHAFT_CLR = 0.14                 # Spiel Welle in der Pinne je Seite (19.11.: vorher 0,08 rund / 0,05 Fläche, zu schwergängig)

# Schiebepoti TRU F3031N
SP_X     = 42.0                   # so weit vorn wie möglich: Pin 1 liegt gerade hinter der Steckerführung
SP_L, SP_W, SP_H = 45.0, 9.5, 6.5
SP_PINS  = 3.6
SP_HOLE  = 41.0
SP_TRAVEL = 30.0
LEVER_W, LEVER_T, LEVER_H = 4.93, 1.68, 2.5 + 7.25   # Nase gemessen 18.11.: 4,93 x 1,68, 7,25 mm übers Deck
KNOB_SX, KNOB_SY, KNOB_H = 15.0, 12.0, 11.0   # Schotknopf (17.11.: fast doppelt so groß)

# Pinne: Knopf hält 3 mm Abstand zum Schotknopf in hinterster Stellung
TIL_KNOB_R, TIL_KNOB_H = 5.0, 9.0      # Griffknopf Ø 10 (vorher Ø 7)
TIL_W0, TIL_W1, TIL_T = 8.0, 6.0, 4.0   # Pinnenarm: Breite an Nabe / am Griff, Dicke (vorher 6,8 / 4,8 / 3,2)
TIL_LEN  = 40.0                  # Pinne (Achse bis Knopfmitte)

# Elko 1000 µF liegend
ELKO_D, ELKO_L = 10.0, 16.0
ELKO_X0, ELKO_Y = 42.0, 12.0

# Befestigung Deck (v13, Wunsch Trainer 20.12.: langfristig ohne Einschmelzmuttern, dafür braucht man spezielles Werkzeug)
#   "blech":      Senkkopf-Schraube für Kunststoff ST2,9 x 13 (Blechschraube ISO 7050 / DIN 7982 oder PT-Schraube 30 x 12)
#                 schneidet ihr Gewinde selbst in die Säule. Kernloch verzeiht Drucktoleranzen.
#   "einschmelz": wie bis v12.2, M3 x 8 Senkkopf in Einschmelzmutter M3 x L4 x D5
BEFESTIGUNG = os.environ.get("OPTI_BEFESTIGUNG", "blech")
PILOT_D, PILOT_DEPTH = 2.5, 10.0       # Kernloch ST2,9 in der Säule (2,4-2,6 geht), Schraube greift ca. 8,6 mm
HEAD_R_BOT = 2.95 if BEFESTIGUNG == "blech" else 3.25   # Senkung unten im Rumpf (Kopf ST2,9 Ø 5,5 / M3 Ø 6)
# Schrauben / Einschmelzmuttern M3 x L4 x D5
SCREWS   = [(30 * S, 13 * S), (30 * S, -13 * S), (80 * S, 13 * S), (80 * S, -13 * S)]
INS_D, INS_DEPTH = 4.2, 7.0
Z_SPLIT  = 4.4                   # Trennhöhe Rumpf-Dom / Deck-Säule (ST2,9 x 13 greift ca. 8,6 mm; früher M3x8 ca. 3,6 mm)
DOME_D   = 8.0


# Namensfeld: längs auf beiden Seiten zwischen den Deckschrauben, lesbar von der jeweiligen Seite
NAME_X0 = 30 * S + 4.5
NAME_X1 = 80 * S - 4.5
NAME_YC = 13.5 * S
NAME_H  = 8.5 * S

Z_DECK_TOP = H_HULL + T_DECK

# ---------------- Hilfsfunktionen ----------------
def off(w, d, n=240):
    """Versatz als glatte geschlossene B-Spline (keine OFFSET-Kurven -> STEP-Export bleibt lesbar)."""
    o = w.offset2D(d, "arc")[0]
    z = o.Center().z
    pts = [o.positionAt(i / n) for i in range(n)]
    return cq.Wire.assembleEdges([cq.Edge.makeSpline([cq.Vector(p.x, p.y, z) for p in pts], periodic=True)])

def halfbeam_top(x):
    return _lerp(x / L, HS_ST) * HB

# ---------------- Rumpf ----------------
# Seiten als Loft durch Spanten (Kimm -> Deck, nach unten verlängert), Boden = Sprungkurve quer extrudiert
_ZLO = -4.0
def _section(xs, xc, inset=0.0, top=H_HULL, dx=0.0):
    hs = _lerp(xs / L, HS_ST) * HB; hc = _lerp(xc / L, HC_ST) * HB; z = zb(xc)
    def at(zz):
        t = (zz - z) / (H_HULL - z); return (xc + (xs - xc) * t, hc + (hs - hc) * t)
    d = inset / math.cos(math.atan2(hs - hc, H_HULL - z))
    (x0, y0), (x1, y1) = at(_ZLO), at(top)
    y0 -= d; y1 -= d
    return cq.Wire.makePolygon([cq.Vector(x0 + dx, -y0, _ZLO), cq.Vector(x0 + dx, y0, _ZLO),
                                cq.Vector(x1 + dx, y1, top), cq.Vector(x1 + dx, -y1, top)], close=True)
def _rocker(dz=0.0):
    def zz(x):
        if x < ROCK_BOW_X: return ROCK_BOW * (1 - x / ROCK_BOW_X) ** 2 + dz
        if x > L - ROCK_ST_X: return ROCK_ST * ((x - (L - ROCK_ST_X)) / ROCK_ST_X) ** 2 + dz
        return dz
    xs1 = [-3 + i * (ROCK_BOW_X + 3) / 12 for i in range(13)]
    xs2 = [L - ROCK_ST_X + i * (ROCK_ST_X + 3) / 8 for i in range(9)]
    return (cq.Workplane("XZ").moveTo(-3, 40).lineTo(-3, zz(-3))
            .spline([(x, zz(x)) for x in xs1[1:]], includeCurrent=True)
            .lineTo(L - ROCK_ST_X, dz)
            .spline([(x, zz(x)) for x in xs2[1:]], includeCurrent=True)
            .lineTo(L + 3, 40).close().extrude(60, both=True))
_stations = [(0.0, XB_BOW)] + [(x * L / 125.0, x * L / 125.0) for x in (12, 20, 30, 45, 62, 80, 100, 112)] + [(L, XB_ST)]
hull_outer = cq.Workplane().add(cq.Solid.makeLoft([_section(a_, b_) for a_, b_ in _stations], False)).intersect(_rocker())
def _sel(wp, f): return wp.newObject([e for e in wp.edges().vals() if f(e.Center())])
for _nm, _f, _r in (("Bugecken", lambda c: c.x < XB_BOW + 1.5 and abs(c.y) > 5 and 2 < c.z < 18, 2.5),
                    ("Heckecken", lambda c: c.x > XB_ST - 4 and abs(c.y) > 5 and 2 < c.z < 18, 2.5),
                    ):
    try:
        _h = _sel(hull_outer, _f).fillet(_r)
        if _h.val().isValid(): hull_outer = _h
        else: print("Hinweis", _nm, "ungültig")
    except Exception as e:
        print("Hinweis", _nm, e)
try:   # Bettkante fasen (Elefantenfuß)
    hull_outer = hull_outer.faces("<Z").edges().chamfer(CHAMF_BED)
except Exception as e:
    print("Hinweis Fase:", e)
_cav = (cq.Workplane().add(cq.Solid.makeLoft([_section(a_, b_, T_WALL, H_HULL + 3, dx=(2.0 if i == 0 else (-2.0 if i == len(_stations) - 1 else 0.0)))
                                              for i, (a_, b_) in enumerate(_stations)], False)).intersect(_rocker(T_FLOOR)))
hull = hull_outer.cut(_cav)
_ring = [f for f in hull.faces().vals() if abs(f.Center().z - H_HULL) < 1e-3 and f.normalAt().z > 0.9][0]
w_top = _ring.outerWire()
w_in_top = _ring.innerWires()[0]

# Heckspiegel am Drehpoti dünner
_z0s = zb(XB_ST); rake = math.degrees(math.atan2(L - XB_ST, H_HULL - _z0s))
_slab = (cq.Workplane("YZ", origin=(XB_ST - T_TRANSOM, 0, _z0s)).transformed(rotate=(rake, 0, 0))
         .rect(100, 100).extrude(-40))
_box = cq.Workplane("XY", origin=(L - 14, -POT_W / 2 - 1.5, T_FLOOR + 2.0)).box(20, POT_W + 3.0, H_HULL, centered=False)
hull = hull.cut(_box.intersect(_slab))

# Schraubdome: Senkkopf-Schrauben von UNTEN in die Säulen am Deck (v13 Kunststoff-Schraube, früher Einschmelzmutter) -> Deck oben ganz glatt
for (x, y) in SCREWS:
    dome = (cq.Workplane("XY", origin=(x, y, T_FLOOR - 0.5)).circle(DOME_D / 2).extrude(Z_SPLIT - T_FLOOR + 0.5)
            .faces(">Z").edges().fillet(0.4))
    hull = hull.union(dome)
    hull = hull.cut(cq.Workplane("XY", origin=(x, y, -1)).circle(1.7).extrude(Z_SPLIT + 2))
    hull = hull.cut(cq.Workplane().add(cq.Solid.makeCone(HEAD_R_BOT, 1.7, HEAD_R_BOT - 1.7 + 0.3, cq.Vector(x, y, -0.01))))

# ESP-Aufnahme
esp_x1 = ESP_X0 + ESP_L
pcb_top = ESP_ZB + ESP_T
for y in (-4.0, 4.0):
    hull = hull.union(cq.Workplane("XY", origin=(ESP_X0 + 1.5, y - 0.8, T_FLOOR - 0.2))
                      .box(ESP_L - 3, 1.6, ESP_ZB - T_FLOOR + 0.2, centered=False))
for s in (1, -1):
    y0 = s * (ESP_W / 2 + 0.2)
    hull = hull.union(cq.Workplane("XY", origin=(ESP_X0 + 3, y0 if s > 0 else y0 - 1.4, T_FLOOR - 0.2))
                      .box(ESP_L - 6, 1.4, pcb_top - T_FLOOR + 0.2, centered=False)
                      .edges("|X and >Z").fillet(0.5))
hull = hull.union(cq.Workplane("XY", origin=(esp_x1 + 0.2, -6, T_FLOOR - 0.2)).box(2.0, 12, pcb_top + 1.4 - T_FLOOR + 0.2, centered=False))

# Steckerführung vom Bugspiegel bis zum ESP (fängt den Hebel des Steckers ab); die Rückseite hält die Platine
usb_zc = pcb_top + USB_H / 2
_sl_top = usb_zc + PLUG_H / 2 + 1.6
_sleeve = (cq.Workplane("XY", origin=(1.0, -(PLUG_W / 2 + 1.6), 0)).box(ESP_X0 + 1.8 - 1.0, PLUG_W + 3.2, _sl_top, centered=False)
           .edges("|X and >Z").fillet(1.5))
hull = hull.union(_sleeve.intersect(hull_outer))
hull = hull.cut(cq.Workplane("YZ", origin=(-5, 0, usb_zc)).slot2D(PLUG_W, PLUG_H, 0).extrude(ESP_X0 + 5 - 0.3))   # Schmalseiten halbrund
hull = hull.cut(cq.Workplane("XY", origin=(ESP_X0 - USB_OVH - 0.3, -(USB_W / 2 + 0.25), pcb_top - 0.2))
                .box(USB_OVH + 0.3 + 2.0, USB_W + 0.5, USB_H + 0.35, centered=False))          # Buchse
hull = hull.cut(cq.Workplane("XY", origin=(ESP_X0 - 0.15, -(ESP_W / 2 + 0.25), ESP_ZB - 0.15))
                .box(2.2, ESP_W + 0.5, ESP_T + 0.15 + 1.0, centered=False))                      # Platinenkante + kleine Bauteile

# Elko-Sattel
for xs in (ELKO_X0 + 2.5, ELKO_X0 + ELKO_L - 4.0):
    cz = T_FLOOR + 0.3 + ELKO_D / 2
    saddle = (cq.Workplane("XY", origin=(xs, ELKO_Y - 7.0, T_FLOOR - 0.2)).box(1.6, 14.0, cz - T_FLOOR + 0.2, centered=False))
    saddle = saddle.cut(cq.Workplane("YZ", origin=(xs - 1, ELKO_Y, cz)).circle(ELKO_D / 2 + 0.2).extrude(4))
    hull = hull.union(saddle)

# ---------------- Deck (ohne Namen) ----------------
# Deckumriss als eine glatte, geschlossene Kurve (robuster für Versatz und Verrundung)
_pts = [w_top.positionAt(i / 240.0) for i in range(240)]
_w_deck = cq.Wire.assembleEdges([cq.Edge.makeSpline([cq.Vector(p.x, p.y, H_HULL) for p in _pts], periodic=True)])
deck = cq.Workplane().add(off(_w_deck, RUB)).toPending().extrude(T_DECK)
try:
    _d = deck.faces("<Z").edges().fillet(RUB)          # Scheuerleiste rund
    deck = _d if _d.val().isValid() else deck
    if not _d.val().isValid(): print("Hinweis Scheuerleiste: Verrundung ungültig")
except Exception as e:
    print("Hinweis Scheuerleiste:", e)
try:
    _d = deck.faces(">Z").edges().chamfer(CHAMF_BED)
    deck = _d if _d.val().isValid() else deck
except Exception as e:
    print("Hinweis Fase Deck:", e)
ring = (cq.Workplane().add(off(w_in_top, -CLR)).toPending().extrude(1.5)
        .cut(cq.Workplane().add(off(w_in_top, -(CLR + 1.2))).toPending().extrude(1.5))
        .translate((0, 0, -1.5)))
ring = ring.cut(cq.Workplane("XY", origin=(POT_X, 0, H_HULL - 3)).circle(BOSS_D / 2 + 0.6).extrude(4))
deck = deck.union(ring)
deck = deck.union(cq.Workplane("XY", origin=(POT_X, 0, H_HULL - BOSS_H)).circle(BOSS_D / 2).extrude(BOSS_H + 0.1)
                  .intersect(cq.Workplane("XY", origin=(L - 2.0 - 50, -20, 0)).box(50, 40, 40, centered=False)))
for s in (1, -1):
    deck = deck.union(cq.Workplane("XY", origin=(SP_X, s * (SP_W / 2 + 0.85), H_HULL - 3)).rect(SP_L - 12, 1.2).extrude(3.1))
    # Niederhalter ESP: Stütze drückt hinten auf die Platine (neben dem Schiebepoti)
    # Niederhalter in den hinteren Ecken, drückt direkt auf die Platine (Unterkante = Platinenoberseite)
    deck = deck.union(cq.Workplane("XY", origin=(esp_x1 - 1.25, s * (ESP_W / 2 - 1.25), pcb_top))
                      .rect(1.9, 1.9).extrude(H_HULL - pcb_top + 0.1).edges("|Z").fillet(0.4))
# Niederhalter Elko: zwei Stege von oben
for xs in (ELKO_X0 + 4.0, ELKO_X0 + ELKO_L - 4.0):
    zt = T_FLOOR + 0.3 + ELKO_D - 0.15
    deck = deck.union(cq.Workplane("XY", origin=(xs, ELKO_Y, zt)).rect(1.6, 6.0).extrude(H_HULL - zt + 0.1)
                      .cut(cq.Workplane("YZ", origin=(xs - 1, ELKO_Y, T_FLOOR + 0.3 + ELKO_D / 2)).circle(ELKO_D / 2 - 0.15).extrude(2)))
deck = deck.cut(cq.Workplane("XY", origin=(POT_X, 0, H_HULL - BOSS_H - 1)).circle(BUSH_D / 2 + 0.2).extrude(10))
deck = deck.cut(cq.Workplane("XY", origin=(POT_X - 6.0, 0, H_HULL - BOSS_H - 0.1)).rect(1.4, 2.4).extrude(1.2))   # Ausrichtnase zeigt nach vorn (2 mm breit)
deck = deck.cut(cq.Workplane("XY", origin=(SP_X, 0, H_HULL - 1)).slot2D(SP_TRAVEL + 5.5, 2.4, 0).extrude(5))   # Schlitz wie bis v10.1 (passt, Trainer 18.11.)
for dx in (-SP_HOLE / 2, SP_HOLE / 2):
    deck = deck.cut(cq.Workplane("XY", origin=(SP_X + dx, 0, H_HULL - 1)).circle(1.15).extrude(5))         # M2 x 4 Senkkopf
    deck = deck.cut(cq.Workplane().add(cq.Solid.makeCone(1.15, 2.05, 0.9, cq.Vector(SP_X + dx, 0, Z_DECK_TOP - 0.9 + 0.001))))
for (x, y) in SCREWS:   # Säulen: Kernloch für Kunststoff-Schraube bzw. Einschmelzmutter, von unten
    deck = deck.union(cq.Workplane("XY", origin=(x, y, Z_SPLIT)).circle(DOME_D / 2).extrude(H_HULL - Z_SPLIT + 0.1)
                      .faces("<Z").edges().chamfer(0.4))
    _hd, _hl = (PILOT_D, PILOT_DEPTH) if BEFESTIGUNG == "blech" else (INS_D, INS_DEPTH)
    deck = deck.cut(cq.Workplane("XY", origin=(x, y, Z_SPLIT - 0.1)).circle(_hd / 2).extrude(_hl + 0.1))
    deck = deck.cut(cq.Workplane().add(cq.Solid.makeCone(_hd / 2 + 0.6, _hd / 2, 0.6, cq.Vector(x, y, Z_SPLIT - 0.01))))

# Anschläge für die Pinne in den hinteren Ecken (Drehpoti dreht 300°, Pinne soll vorher anschlagen; Wunsch Trainer 18.11.)
STOP_D = 6.0
STOP_H = 5.5 if BEFESTIGUNG == "blech" else 5.0   # v13: 0,5 mm höher, damit über dem Kernloch 1 mm Deckel bleibt
STOP_X = L - 5.5
STOP_Y = halfbeam_top(STOP_X) - 5.0
# Das Deck wird mit der Oberseite aufs Bett gedruckt, darum sind die Anschläge eigene Teile.
# v13 (Trainer 20.12.: „nicht auf die 3D-Druck-Toleranzen ankommen"): von unten durchs Deck angeschraubt,
#   Senkkopf-Schraube für Kunststoff ST2,2 x 6,5 (ISO 7050). Durchgangsloch mit Luft, Kernloch im Anschlag -> kein Presssitz.
#   Die Senkung unten im Deck schneidet die Deck-Lippe dort örtlich aus (Lippe zentriert trotzdem rundum).
#   Bis v12.2: Steckstift mit Zapfen Ø 3,1 in Ø 3 (Presssitz).
PEG_D, PEG_L, PEG_FIT = 3.0, 2.3, 0.1                  # nur alte Bauart
ST_HOLE, ST_PILOT, ST_PILOT_L = 2.6, 1.8, 4.5          # Durchgang im Deck, Kernloch ST2,2 im Anschlag
ST_HEAD_R, ST_HEAD_K = 2.25, 1.15                      # Senkung für Kopf Ø 4,2 (k 1,1)
for _s in (1, -1):
    _c = (STOP_X, _s * STOP_Y)
    if BEFESTIGUNG == "blech":
        deck = deck.cut(cq.Workplane("XY", origin=(_c[0], _c[1], H_HULL - 3)).circle(ST_HOLE / 2).extrude(T_DECK + 4))
        deck = deck.cut(cq.Workplane("XY", origin=(_c[0], _c[1], H_HULL - 3)).circle(ST_HEAD_R + 0.5).extrude(3.0))   # Lippe örtlich weg
        deck = deck.cut(cq.Workplane().add(cq.Solid.makeCone(ST_HEAD_R, ST_HOLE / 2, ST_HEAD_K, cq.Vector(_c[0], _c[1], H_HULL - 0.01))))
    else:
        deck = deck.cut(cq.Workplane("XY", origin=(_c[0], _c[1], H_HULL - 3)).circle(PEG_D / 2).extrude(T_DECK + 4))   # ab H_HULL-1 schlug der Schnitt auf Steuerbord still fehl
stop_pin = (cq.Workplane("XY", origin=(STOP_X, STOP_Y, Z_DECK_TOP)).circle(STOP_D / 2).extrude(STOP_H)
            .faces(">Z").edges().chamfer(1.0))         # 1-mm-Fase statt Rundung (druckt ohne Stützen, Trainer 19.11.)
if BEFESTIGUNG == "blech":
    stop_pin = stop_pin.faces("<Z").edges().chamfer(0.3)       # Bettkante (Elefantenfuß)
    stop_pin = stop_pin.cut(cq.Workplane("XY", origin=(STOP_X, STOP_Y, Z_DECK_TOP - 0.1)).circle(ST_PILOT / 2).extrude(ST_PILOT_L + 0.1))
    stop_pin = stop_pin.cut(cq.Workplane().add(cq.Solid.makeCone(ST_PILOT / 2 + 0.4, ST_PILOT / 2, 0.4, cq.Vector(STOP_X, STOP_Y, Z_DECK_TOP - 0.01))))
else:
    stop_pin = stop_pin.union(cq.Workplane("XY", origin=(STOP_X, STOP_Y, Z_DECK_TOP - PEG_L)).circle(PEG_D / 2 + PEG_FIT / 2).extrude(PEG_L + 0.1)
                              .faces("<Z").chamfer(0.3))

def name_inlay(name):
    """Name längs auf beiden Seiten; Buchstaben-Oberkante zeigt zur Bootsmitte -> von außen lesbar."""
    xc = (NAME_X0 + NAME_X1) / 2
    def mk(fs, side):
        rot = 180 if side > 0 else 0
        return (cq.Workplane("XY", origin=(xc, side * NAME_YC, Z_DECK_TOP - TEXT_DEPTH)).transformed(rotate=(0, 0, rot))
                .text(name, fs, TEXT_DEPTH, fontPath=FONT, halign="center", valign="center"))
    bb = mk(10.0, -1).val().BoundingBox()
    fs = min(NAME_FS, 10.0 * min((NAME_X1 - NAME_X0) / bb.xlen, NAME_H / bb.ylen, 1.0))
    return mk(fs, 1).union(mk(fs, -1)), fs

def deck_for(name):
    t, fs = name_inlay(name)
    return deck.cut(t), t, fs

# ---------------- Pinne ----------------
HUB_D = 17.0
_shaft_top = Z_DECK_TOP + SHAFT_TOP
HUB_H = _shaft_top + 0.4 + 1.6 - (Z_DECK_TOP + 0.5)   # Nabe so hoch, dass die ganze Welle drin steckt (Wunsch Trainer 18.11.)
z0 = Z_DECK_TOP + 0.5               # Unterkante Nabe (über dem Poti)
z_arm = Z_DECK_TOP + 2.0            # Unterkante Arm und Griff (19.11.: vorher 0,5, Pinne schliff übers Deck)
# Grundplatte (Nabe + Arm + Griff in Armdicke) mit Kehlen, darauf Nabe und Griff hochgezogen
arm = (cq.Workplane("XY", origin=(0, 0, z_arm))
       .polyline([(POT_X, -TIL_W0 / 2), (POT_X - TIL_LEN, -TIL_W1 / 2), (POT_X - TIL_LEN, TIL_W1 / 2), (POT_X, TIL_W0 / 2)]).close().extrude(TIL_T))
tiller = (cq.Workplane("XY", origin=(POT_X, 0, z_arm)).circle(HUB_D / 2).extrude(TIL_T)
          .union(arm).union(cq.Workplane("XY", origin=(POT_X - TIL_LEN, 0, z_arm)).circle(TIL_KNOB_R).extrude(TIL_T)))
try:   # Kehlen Arm–Nabe und Arm–Griff (gegen Abbrechen)
    _t = tiller.edges("|Z").fillet(1.5)
    tiller = _t if _t.val().isValid() else tiller
except Exception as e:
    print("Hinweis Pinne Kehlen:", e)
try:
    _t = tiller.faces(">Z").edges().fillet(1.0)
    tiller = _t if _t.val().isValid() else tiller
except Exception as e:
    print("Hinweis Pinne Armkante:", e)
_top = z0 + HUB_H
for _x, _r, _zb, _zt in ((POT_X, HUB_D / 2, z0, _top), (POT_X - TIL_LEN, TIL_KNOB_R, z_arm + TIL_T - 1.0, z_arm + TIL_KNOB_H)):
    _c = (cq.Workplane("XY", origin=(_x, 0, _zb)).circle(_r).extrude(_zt - _zb)
          .faces(">Z").edges().fillet(1.5))
    tiller = tiller.union(_c)
try:   # Nabe unten leicht fasen
    _t = tiller.faces("<Z").edges("not %LINE").chamfer(0.4)
    tiller = _t if _t.val().isValid() else tiller
except Exception as e:
    pass
tiller = tiller.cut(cq.Workplane("XY", origin=(POT_X, 0, z0 - 0.1)).circle(13.6 / 2).extrude(Z_DECK_TOP + 2.5 + 0.4 - z0 + 0.1))  # Mutter + Hülse
_z_flat = Z_DECK_TOP + 2.5 + D_START
_bore = cq.Workplane("XY", origin=(POT_X, 0, z0)).circle(SHAFT_D / 2 + SHAFT_CLR).extrude(_shaft_top + 0.4 - z0)
_bore = _bore.cut(cq.Workplane("XY", origin=(POT_X - (D_FLAT - SHAFT_D / 2) - SHAFT_CLR - 5, -5, _z_flat)).box(5, 10, 30, centered=False))  # Abflachung zum Bug
tiller = tiller.cut(_bore)

# ---------------- Schot-Knopf ----------------
# Nase des Schiebepotis ist gestuft (gemessen 19.11.): obere 5 mm nur 4 mm lang, in der Mitte 2 mm lang 1,7 breit,
# vorn und hinten je 1 mm nur 1,2 breit; darunter 5 mm lang. Der Knopf sitzt nur auf dem oberen Teil (gute Führung,
# kein Wackeln); seit 19.11. abends reicht der Knopf bis 0,6 mm übers Deck (unten Platz für den unteren Teil).
NOSE_TOP_L, NOSE_TOP_D = 4.0, 5.0          # Länge und Höhe des oberen Teils
NOSE_W_MID, NOSE_L_MID, NOSE_W_END = 1.7, 2.0, 1.2
# Spiel (gesamt) am oberen Teil der Nase: v12 0,10 / 0,08 zu eng; Probe 1 (0,25 / 0,20) passte, „fast noch etwas
# fester" (Trainer 19.11. abends) -> 0,22 / 0,17. Probe-Knöpfe 1-3: 0,14 / 0,17 / 0,20 in der Breite (Mulden = Nr.).
KNOB_FIT_L, KNOB_FIT_W = 0.22, 0.17
KNOB_TEST_W = [0.14, 0.17, 0.20]           # Länge jeweils +0,05 mehr Spiel als Breite
KNOB_DECK_GAP = 0.6                         # Knopf jetzt dicht überm Deck (weniger Hebel; vorher 2,3 mm)
LOW_FIT = 0.3                               # Spiel am unteren, längeren Teil der Nase (führt nicht)
_lever_top = H_HULL + LEVER_H
_z_step = _lever_top - NOSE_TOP_D           # Stufe der Nase
kz0 = Z_DECK_TOP + KNOB_DECK_GAP            # Unterkante Knopf
_depth = _lever_top - kz0 + 0.3

def make_knob(fit_l, fit_w, dots=0):
    k = (cq.Workplane("XY", origin=(SP_X, 0, kz0)).rect(KNOB_SX, KNOB_SY).extrude(KNOB_H)
         .edges("|Z").fillet(3.0).faces(">Z").edges().fillet(2.0))
    # oben: Passung auf dem gestuften oberen Teil
    pk = (cq.Workplane("XY", origin=(SP_X, 0, kz0 - 0.1)).rect(NOSE_TOP_L + fit_l, NOSE_W_END + fit_w).extrude(_depth + 0.1)
          .union(cq.Workplane("XY", origin=(SP_X, 0, kz0 - 0.1)).rect(NOSE_L_MID + fit_l, NOSE_W_MID + fit_w).extrude(_depth + 0.1)))
    # unten: Platz für den längeren unteren Teil der Nase (bis knapp über die Stufe)
    pk = pk.union(cq.Workplane("XY", origin=(SP_X, 0, kz0 - 0.1)).rect(LEVER_W + LOW_FIT, LEVER_T + LOW_FIT)
                  .extrude(_z_step + 0.2 - kz0 + 0.1))
    # Einführfase 0,4 mm rundum an der Öffnung
    pk = pk.union(cq.Workplane("XY", origin=(SP_X, 0, kz0 - 0.1)).rect(LEVER_W + LOW_FIT + 1.0, LEVER_T + LOW_FIT + 1.0)
                  .extrude(0.5, taper=45))
    k = k.cut(pk)
    for i in range(dots):                    # Kennung: kleine Mulden an der Unterseite
        k = k.cut(cq.Workplane("XY", origin=(SP_X - 4.5 + i * 2.0, KNOB_SY / 2 - 2.5, kz0 - 0.1)).circle(0.6).extrude(0.5))
    return k

knob_s = make_knob(KNOB_FIT_L, KNOB_FIT_W)
knob_tests = [make_knob(w + 0.05, w, i + 1) for i, w in enumerate(KNOB_TEST_W)]
# ---------------- Bauteil-Dummies ----------------
esp = (cq.Workplane("XY", origin=(ESP_X0, -ESP_W / 2, ESP_ZB)).box(ESP_L, ESP_W, ESP_T, centered=False)
       .union(cq.Workplane("XY", origin=(ESP_X0 - USB_OVH, -USB_W / 2, pcb_top)).box(7.4, USB_W, USB_H, centered=False)))
pot = (cq.Workplane("XY", origin=(POT_X + (POT_AFT - POT_FWD) / 2, 0, H_HULL - BOSS_H - POT_DEPTH)).rect(POT_AFT + POT_FWD, POT_W).extrude(POT_DEPTH)
       .union(cq.Workplane("XY", origin=(POT_X, 0, H_HULL - BOSS_H)).circle(BUSH_D / 2).extrude(BUSH_L))
       .union(cq.Workplane("XY", origin=(POT_X, 0, H_HULL - BOSS_H + BUSH_L)).circle(SHAFT_D / 2).extrude(_shaft_top - (H_HULL - BOSS_H + BUSH_L))
              .cut(cq.Workplane("XY", origin=(POT_X - (D_FLAT - SHAFT_D / 2) - 5, -5, Z_DECK_TOP + 2.5 + D_START)).box(5, 10, 30, centered=False)))
       .union(cq.Workplane("XY", origin=(POT_X, 0, Z_DECK_TOP)).polygon(6, NUT_AF / math.cos(math.pi / 6)).extrude(NUT_T)))
spot = (cq.Workplane("XY", origin=(SP_X, 0, H_HULL - SP_H)).rect(SP_L, SP_W).extrude(SP_H)
        .union(cq.Workplane("XY", origin=(SP_X + SP_TRAVEL / 2, 0, H_HULL)).rect(LEVER_W, LEVER_T).extrude(LEVER_H))
        .union(cq.Workplane("XY", origin=(SP_X, 0, H_HULL - SP_H - SP_PINS)).rect(SP_L - 2, 4).extrude(SP_PINS)))
elko = cq.Workplane("YZ", origin=(ELKO_X0, ELKO_Y, T_FLOOR + 0.3 + ELKO_D / 2)).circle(ELKO_D / 2).extrude(ELKO_L)

deck0, text0, _ = deck_for(NAMES[0])
parts = {"Rumpf": hull, "Deck": deck0, "Schrift": text0, "Pinne": tiller, "Schotknopf": knob_s, "Anschlag": stop_pin}
dummies = {"ESP32C3": esp, "Drehpoti": pot, "Schiebepoti": spot, "Elko": elko}
COLORS = {"Rumpf": (0.95, 0.95, 0.95), "Deck": (0.2, 0.45, 0.85), "Schrift": (1.0, 1.0, 1.0), "Pinne": (0.85, 0.6, 0.3),
          "Schotknopf": (0.9, 0.2, 0.2), "Anschlag": (0.85, 0.6, 0.3), "Ruderblatt": (0.85, 0.6, 0.3), "ESP32C3": (0.1, 0.1, 0.1), "Drehpoti": (0.6, 0.6, 0.6),
          "Schiebepoti": (0.3, 0.3, 0.3), "Elko": (0.1, 0.2, 0.6)}

if __name__ == "__main__":
    tag = f"{SCALE:.2f}".replace(".", "_")
    print(f"SCALE {SCALE}: Länge {L:.1f}, Breite {2 * HB:.1f}, ESP_ZB {ESP_ZB:.2f}, POT_X {POT_X:.2f}, Pinne {TIL_LEN:.1f} mm")
    asm = cq.Assembly(name="Opti_Fernbedienung")
    for n, p in {**parts, **dummies}.items():
        asm.add(p, name=n, color=cq.Color(*COLORS[n]))
    asm.add(stop_pin.mirror("XZ"), name="Anschlag_2", color=cq.Color(*COLORS["Anschlag"]))
    asm.export(os.path.join(OUT, f"Opti_Baugruppe_S{tag}.step"))
    for n in ("Rumpf", "Pinne", "Schotknopf", "Anschlag"):
        cq.exporters.export(parts[n], os.path.join(OUT, f"Opti_{n}.step"))
        cq.exporters.export(parts[n], os.path.join(OUT, f"Opti_{n}.stl"), tolerance=0.02, angularTolerance=0.1)
    for i, k in enumerate(knob_tests):
        cq.exporters.export(k, os.path.join(OUT, f"Opti_Schotknopf_Probe{i + 1}.stl"), tolerance=0.01, angularTolerance=0.1)
    for nm in NAMES:
        d, t, fs = deck_for(nm)
        safe = "".join(c for c in nm if c.isalnum() or c in "-_")
        a = cq.Assembly(name=f"Deck_{safe}")       # Deck + Schrift als zwei Körper -> Farbe im Slicer zuweisen
        a.add(d, name="Deck", color=cq.Color(*COLORS["Deck"]))
        a.add(t, name="Schrift", color=cq.Color(1, 1, 1))
        a.export(os.path.join(OUT, f"Opti_Deck_{safe}.step"))
        cq.exporters.export(d, os.path.join(OUT, f"Opti_Deck_{safe}.stl"), tolerance=0.02, angularTolerance=0.1)
        cq.exporters.export(t, os.path.join(OUT, f"Opti_Deck_{safe}_Schrift.stl"), tolerance=0.01, angularTolerance=0.1)
        print(f"Deck '{nm}': Schriftgröße {fs:.1f}")
    for n, p in parts.items():
        s = p.val()
        print(f"{n:11s} gültig={s.isValid()}  Volumen={s.Volume():8.0f} mm³")
    fix = [parts["Rumpf"], parts["Deck"], stop_pin, stop_pin.mirror("XZ")]   # einzeln prüfen (vereinigt fehlte ein Anschlag still)
    for ang in (-80, -50, -30, 0, 30, 50, 80, 82, -82, 85, -85):
        mv = parts["Pinne"].rotate((POT_X, 0, 0), (POT_X, 0, 1), ang)
        v = sum(r.Volume() for f in fix for r in mv.intersect(f).vals())
        print(f"  Pinne bei {ang:+d}°: Kollision mit Rumpf/Deck {v:.2f} mm³")
    for pn in ("Rumpf", "Deck", "Pinne", "Schotknopf"):
        for dn, d in dummies.items():
            v = parts[pn].intersect(d).val().Volume()
            if v > 0.5 and not (pn == "Pinne" and dn == "Drehpoti" and v < 1):
                print(f"  KOLLISION {pn} x {dn}: {v:.1f} mm³")
    for _s in (1, -1):   # beide Löcher für die Anschläge vorhanden?
        _pr = cq.Workplane("XY", origin=(STOP_X, _s * STOP_Y, H_HULL - 0.5)).circle(1.0).extrude(T_DECK + 0.4)
        print(f"  Loch Anschlag {'Stb' if _s > 0 else 'Bb'}: Rest im Loch {_pr.intersect(parts['Deck']).val().Volume():.2f} mm³ (soll 0)")
    if BEFESTIGUNG == "blech":   # Schraubenkopf (Anschlag) frei von Rumpf? Kernlöcher vorhanden?
        for _s in (1, -1):
            _hd = cq.Workplane().add(cq.Solid.makeCone(2.1, 1.1, 1.1, cq.Vector(STOP_X, _s * STOP_Y, H_HULL)))
            print(f"  Kopf ST2,2 {'Stb' if _s > 0 else 'Bb'} x Rumpf: {_hd.intersect(parts['Rumpf']).val().Volume():.2f} mm³, x Deck: {_hd.intersect(parts['Deck']).val().Volume():.2f} mm³ (soll 0)")
        _pr = cq.Workplane("XY", origin=(STOP_X, STOP_Y, Z_DECK_TOP)).circle(0.6).extrude(ST_PILOT_L - 0.1)
        print(f"  Kernloch Anschlag: Rest {_pr.intersect(stop_pin).val().Volume():.2f} mm³ (soll 0), Deckel oben {STOP_H - ST_PILOT_L:.1f} mm")
        for (x, y) in SCREWS[:1]:
            _pr = cq.Workplane("XY", origin=(x, y, Z_SPLIT)).circle(0.8).extrude(PILOT_DEPTH - 0.1)
            print(f"  Kernloch Säule: Rest {_pr.intersect(parts['Deck']).val().Volume():.2f} mm³ (soll 0), Schraube greift {13 - Z_SPLIT:.1f} mm")
    for f in sorted(os.listdir(OUT)):   # STEP-Dateien zurücklesen: jede muss Volumenkörper enthalten
        if f.endswith(".step"):
            sl = cq.importers.importStep(os.path.join(OUT, f)).solids().vals()
            print(f"  STEP {f}: {len(sl)} Körper, max. {max([x.Volume() for x in sl] or [0]):.0f} mm³")
    print(f"  Rumpf x Deck: {parts['Rumpf'].intersect(parts['Deck']).val().Volume():.2f} mm³")
