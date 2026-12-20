/*
 * Opti-Segelspiel – Physik
 * Vereinfachtes, aber "ehrliches" Segelmodell. Läuft im Browser (window.Sim)
 * und in Node (require) für die Tests.
 *
 * Konventionen:
 *   Kurs hdg:   0 = nach oben (Nord), im Uhrzeigersinn positiv, in rad
 *   wind.dir:   Richtung, AUS der der Wind kommt (0 = von oben)
 *   rudder:     Stellung der PINNE, -1 = 45° nach Backbord (links) ... +1 = 45° nach Steuerbord = volle
 *               Ruderwirkung. Die Opti-Fernbedienung geht bis 80° (±rudderMax); darüber dreht das Boot noch
 *               schneller, bremst aber stark (Ruderblatt steht quer), so dass das Drehen schnell nachlässt
 *               Pinne nach links -> Boot dreht nach rechts (wie im echten Boot)
 *   sheet:      0 = Schot ganz dicht ... 1 = Schot ganz auf
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Sim = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var D = Math.PI / 180;
  var WORLD = { w: 1920, h: 1080 };

  // ---- Stellschrauben -----------------------------------------------------
  var TUNE = {
    V0: 80, // Höchstfahrt bei 10 kn Wind (Welt-Einheiten pro Sekunde)
    noGo: 30, // Grad: darunter steht das Boot im Wind
    boomMin: 8, // Baumwinkel bei ganz dichter Schot (Grad)
    boomMax: 90, // Baumwinkel bei ganz offener Schot
    turnRate: 1.7, // rad/s bei voller Fahrt und voller Pinne
    backRudder: 2.5, // rückwärts wirkt das Ruder bei wenig Fahrt stärker (leichtes Boot, Ruder angeströmt von hinten)
    accelTau: 2.6, // s, wie träge das Boot beschleunigt
    decelTau: 2.4, // s, wie schnell es Fahrt verliert
    rudderDrag: 0.2, // Bremswirkung bei viel Ruder (bis 45°)
    rudderMax: 80 / 45, // Pinne der Fernbedienung bis 80° (1 = 45°)
    overBrake: 0.8, // pro Sekunde: zusätzliches Bremsen bei 80° Pinne (ab 45° quadratisch ansteigend)
    overTurn: 1.7, // Drehwirkung bei 80° im Verhältnis zu 45°: mit viel Fahrt dreht ganz eingeschlagen schnell,
    //               die Fahrt geht aber schnell verloren und damit auch das Drehen (Wunsch Trainer 18.11.)
    fallOff: 0.13, // rad/s: Hilfe für Anfänger, im Wind stehend fällt der Bug langsam ab
    // Wricken: Pinne kräftig hin und her schlagen. Drehwirkung = scull · ω·|ω| (ω = Tempo der Pinne in rad/s), also
    // schnell rüber und langsam zurück dreht das Boot; gleich schnell hin und her hebt sich auf. Wirkt nur langsam
    // (unter 30 % Fahrt) und nur höher als am Wind (wie Wettfahrtregel 42.3(d)); vorwärts treibt es nicht.
    scull: 0.023,
    scullMaxRate: 12, // rad/s: schneller kann man die Pinne nicht schlagen (begrenzt Sprünge in den Werten)
    scullAngle: 55, // Grad zum Wind: darüber (ab Am-Wind-Kurs) wirkt Wricken nicht mehr, ab 45° voll
    fallOffAssist: true, // Anfänger-Hilfe an (nur wenn nicht gesteuert wird)
    ironsRudder: 0, // leichte Wende: im Wind wirkt das Ruder auch ohne Fahrt so stark wie bei diesem Anteil der Fahrt
    slowRudder: 1, // im Wind und knapp daneben: Ruderwirkung bei Fahrt voraus = (Fahrt/V0) hoch diesem Wert; unter 1
    //                wirkt es schon bei wenig Fahrt kräftiger (echte Wende: weniger Schwung nötig); rückwärts unverändert
    ironsGlide: 1, // im Wind verliert das Boot so viel langsamer Fahrt (Faktor auf decelTau), es gleitet weiter durch
    //                 (0 = aus; das Spiel stellt es im Modus „leicht" ein)
    gybeNeedsTug: false, // true: der Baum kommt bei der Halse erst nach einem kurzen Zug an der Schot rüber
    tugSize: 0.12, // so weit muss die Schot kurz dichter genommen werden (Anteil des Schotwegs)
    tugDecay: 0.3, // pro Sekunde: langsames Dichtholen zählt nicht als Zug
    byLeeEff: 0.85, // Fahrt, solange der Baum noch auf der alten Seite steht
    gybeCrash: 145, // dreht man ohne Zug weiter, kommt der Baum unkontrolliert rüber (Patenthalse)
    crashLoss: 0.35, // so viel Fahrt kostet die Patenthalse (Anteil) ...
    crashTime: 0.6, // ... verteilt über diese Zeit in s (vorher 60 % auf einen Schlag: fühlte sich wie Stehenbleiben an)
    gustEase: 8, // Grad: in der Böe muss die Schot so viel weiter auf
  };

  // Bootsklassen (17.12.2026, Wunsch Trainer: der Trainer kann von Optis auf ILCAs umstellen).
  //   polar: [Winkel zum Wind in Grad, Anteil der Höchstfahrt]
  //   V0: Höchstfahrt bei 10 kn; turn: Drehrate; accel/decel: Trägheit in s
  // Der ILCA ist rund ein Viertel schneller, läuft etwas höher am Wind, dreht in größerem Bogen und gleitet länger.
  var CLASSES = {
    opti: { V0: 80, turn: 1.8, accel: 2.6, decel: 3.0,
      polar: [[0, 0], [30, 0], [42, 0.62], [52, 0.8], [90, 1.0], [120, 1.0], [150, 0.88], [180, 0.75]] },
    ilca: { V0: 100, turn: 1.55, accel: 3.0, decel: 3.8,
      polar: [[0, 0], [30, 0], [40, 0.62], [48, 0.8], [90, 1.0], [120, 1.04], [150, 0.9], [180, 0.74]] },
  };
  var POLAR = CLASSES.opti.polar;
  function setClass(k) {
    var c = CLASSES[k] || CLASSES.opti;
    POLAR = c.polar; TUNE.V0 = c.V0; TUNE.turnRate = c.turn; TUNE.accelTau = c.accel; TUNE.decelTau = c.decel;
    return c;
  }

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function wrap(a) {
    while (a > Math.PI) a -= 2 * Math.PI;
    while (a < -Math.PI) a += 2 * Math.PI;
    return a;
  }
  function polar(deg) {
    deg = clamp(deg, 0, 180);
    for (var i = 1; i < POLAR.length; i++) {
      if (deg <= POLAR[i][0]) {
        var a = POLAR[i - 1], b = POLAR[i];
        return a[1] + ((b[1] - a[1]) * (deg - a[0])) / (b[0] - a[0]);
      }
    }
    return POLAR[POLAR.length - 1][1];
  }
  /** Bester Baumwinkel (Grad) für einen Winkel zum Wind (Grad). */
  function optimalBoom(a, gust) {
    return clamp(0.55 * a - 12, TUNE.boomMin, TUNE.boomMax) + TUNE.gustEase * (gust || 0);
  }
  function courseName(a) {
    if (a < 33) return 'Im Wind';
    if (a < 68) return 'Am Wind';
    if (a < 112) return 'Halbwind';
    if (a < 160) return 'Raumschots';
    return 'Vorm Wind';
  }

  function createBoat(id, name, color) {
    return {
      id: id, name: name, color: color,
      x: WORLD.w / 2, y: WORLD.h / 2,
      hdg: 90 * D, v: 0,
      rudder: 0, sheet: 0.5, overT: 0,
      boom: 0, // gezeichneter Baumwinkel in Grad, + = Baum an Steuerbord
      trim: { state: 'good', eff: 1, angle: 90, course: 'Halbwind', hint: '', ok: true, side: 1 },
    };
  }

  /**
   * Einen Zeitschritt rechnen.
   * wind = { dir (rad), speed (kn), gust (0..1, Stärke der Böe am Boot) }
   */
  function stepBoat(b, wind, dt) {
    var rel = wrap(b.hdg - wind.dir); // 0 = Bug zeigt genau in den Wind
    var a = Math.abs(rel) / D; // Winkel zum Wind in Grad
    var side = rel >= 0 ? 1 : -1; // +1: Wind von Backbord, Baum an Steuerbord
    var gust = wind.gust || 0;

    // --- Auf welcher Seite steht der Baum? Bei der Wende kommt er immer rüber.
    // Bei der Halse mit "gybeNeedsTug" erst nach einem kurzen Zug an der Schot.
    if (b.boomSide == null) b.boomSide = side;
    // kurzer Zug an der Schot: die Schot ist schneller dichter gekommen, als die Referenz nachläuft
    var sh = clamp(b.sheet, 0, 1);
    b.sRef = Math.max(sh, (b.sRef == null ? sh : b.sRef) - TUNE.tugDecay * dt);
    if (b.sRef - sh >= TUNE.tugSize) { b.tugT = 1.0; b.sRef = sh; }
    b.tugT = Math.max(0, (b.tugT || 0) - dt);
    var byLee = false;
    if (side !== b.boomSide) {
      if (!TUNE.gybeNeedsTug || Math.abs(rel) / D < 100 || b.tugT > 0) { b.boomSide = side; b.tugT = 0; }
      else if (Math.abs(rel) / D < TUNE.gybeCrash) { b.boomSide = side; b.crashT = 2.5; b.crashBrake = TUNE.crashTime; } // Patenthalse
      else byLee = true;
    }
    b.crashT = Math.max(0, (b.crashT || 0) - dt);
    // Patenthalse bremst gleichmäßig über crashTime statt auf einen Schlag
    if (b.crashBrake > 0) {
      var cb = Math.min(dt, b.crashBrake);
      b.v *= Math.exp(Math.log(1 - TUNE.crashLoss) * cb / TUNE.crashTime);
      b.crashBrake -= dt;
    }

    // --- Segel: Die Schot begrenzt nur, wie weit der Baum auswehen kann.
    var boomLimit = TUNE.boomMin + clamp(b.sheet, 0, 1) * (TUNE.boomMax - TUNE.boomMin);
    var opt = Math.min(optimalBoom(a, gust), TUNE.boomMax);
    var inIrons = a < TUNE.noGo;
    var beta, eff, state;
    if (boomLimit >= a) {
      // Schot so lose, dass das Segel wie eine Fahne im Wind steht: es killt
      beta = a; eff = 0; state = 'luff';
    } else {
      beta = boomLimit;
      var d = beta - opt;
      if (d >= 0) {
        var span = Math.max(a - opt, 6);
        eff = Math.max(0, 1 - Math.pow(d / span, 1.3));
        state = eff < 0.8 ? 'loose' : 'good';
      } else {
        eff = Math.max(0.4, 1 - 0.6 * (-d / 45));
        state = eff < 0.8 ? 'tight' : 'good';
      }
    }
    if (inIrons) state = 'irons';
    if (byLee) { eff = Math.min(eff, TUNE.byLeeEff); state = 'bylee'; beta = Math.min(boomLimit, TUNE.boomMax); } // Baum steht noch auf der alten Seite

    // --- Fahrt
    var vmax = TUNE.V0 * Math.pow(clamp(wind.speed, 2, 30) / 10, 0.6) * (b.boost || 1);
    var vt = inIrons ? -0.08 * vmax : polar(a) * eff * vmax;
    var tau = vt > b.v ? TUNE.accelTau : TUNE.decelTau * (inIrons && b.v > 0 ? TUNE.ironsGlide : 1);
    b.v += (vt - b.v) * (1 - Math.exp(-dt / tau));
    // Ruder bremst: bis 45° wenig, darüber stark (das Ruderblatt steht quer)
    var rr = clamp(b.rudder, -TUNE.rudderMax, TUNE.rudderMax), ar = Math.abs(rr);
    var over = ar > 1 ? (ar - 1) / (TUNE.rudderMax - 1) : 0; // 0 bis 45°, 1 bei 80°
    var rEff = (ar > 1 ? 1 - (1 - TUNE.overTurn) * over : ar) * (rr < 0 ? -1 : 1);
    var ad = Math.min(ar, 1);
    b.v -= b.v * (TUNE.rudderDrag * ad * ad + TUNE.overBrake * over * over) * dt;
    b.overT = over > 0.15 ? (b.overT || 0) + dt : 0;

    // --- Steuern: Ruder wirkt nur mit Fahrt
    // Ruder wirkt nur, wenn Wasser vorbeiströmt: ohne Fahrt gar nicht, rückwärts andersherum
    var vf = clamp(Math.abs(b.v) / TUNE.V0, 0, 1.2);
    if (b.v < 0) vf = Math.min(vf * TUNE.backRudder, 0.6);
    else if (TUNE.slowRudder !== 1 && vf < 1 && a < TUNE.noGo + 15) vf = Math.pow(vf, TUNE.slowRudder); // nur rund um die Wende
    var dir = b.v < 0 ? -1 : 1;
    // leichte Wende: im Wind (und knapp daneben) wirkt das Ruder auch ohne Fahrt, und zwar wie bei Fahrt voraus
    if (TUNE.ironsRudder > 0 && a < TUNE.noGo + 15 && vf * dir < TUNE.ironsRudder) { vf = TUNE.ironsRudder; dir = 1; }
    b.hdg = wrap(b.hdg - dir * rEff * TUNE.turnRate * vf * dt);
    if (TUNE.fallOffAssist && a < TUNE.noGo + 15 && b.v < 0.15 * TUNE.V0 && Math.abs(b.rudder) < 0.3) b.hdg = wrap(b.hdg + side * TUNE.fallOff * dt);

    // --- Wricken: das Ruderblatt wird wie ein Paddel quer durchs Wasser geschlagen und drückt das Heck zur Seite.
    // Schlägt man die Pinne schnell nach rechts, dreht der Bug nach links (wie beim normalen Steuern).
    var th = rr * Math.PI / 4;
    if (b.thPrev != null && !b.noScull && dt > 0) {
      var om = clamp((th - b.thPrev) / dt, -TUNE.scullMaxRate, TUNE.scullMaxRate);
      var slow = clamp(1 - Math.abs(b.v) / (0.3 * TUNE.V0), 0, 1), high = clamp((TUNE.scullAngle - a) / 10, 0, 1);
      var sc = TUNE.scull * om * Math.abs(om) * slow * high;
      b.hdg = wrap(b.hdg - sc * dt);
      b.scullT = Math.abs(sc) > 0.5 ? 0.8 : Math.max(0, (b.scullT || 0) - dt); // für den Hinweis
    }
    b.thPrev = th;

    // --- Bewegung + Abdrift nach Lee
    b.x += Math.sin(b.hdg) * b.v * dt;
    b.y -= Math.cos(b.hdg) * b.v * dt;
    var lee = 3 + 9 * (1 - clamp(b.v / vmax, 0, 1));
    b.x += -Math.sin(wind.dir) * lee * dt;
    b.y += Math.cos(wind.dir) * lee * dt;

    // --- Baum weich nachführen (bei der Halse schwingt er sichtbar über)
    // auf derselben Seite folgt der Baum der Schot schnell (sonst fühlt sich die Schot träge an),
    // beim Überschwingen auf die andere Seite (Halse, Wende) langsamer, damit man es sieht
    var target = b.boomSide * beta;
    var sameSide = target * b.boom > 0 || Math.abs(b.boom) < 3;
    b.boom += (target - b.boom) * (1 - Math.exp(-dt / (sameSide ? 0.06 : 0.18)));

    // --- Rückmeldung
    var hint, ok = false;
    if (b.crashT > 0) hint = 'Patenthalse! Vorher kurz an der Schot ziehen';
    else if (state === 'bylee') hint = 'Halse: kurz an der Schot ziehen';
    else if (b.scullT > 0 && a < TUNE.scullAngle) hint = 'Wricken: schnell rüber, langsam zurück';
    else if (state === 'irons') hint = b.v < -1 && !(TUNE.ironsRudder > 0) ? 'Im Wind: rückwärts gegensteuern' : 'Im Wind! Abfallen'; // bei „leicht“ wirkt das Ruder im Wind wie vorwärts
    else if (b.overT > 0.4 && Math.abs(b.v) > 5) hint = 'Zu viel Ruder: bremst';
    else if (state === 'luff') hint = 'Segel killt: Schot dichter';
    else if (state === 'loose') hint = 'Schot dichter';
    else if (state === 'tight') hint = gust > 0.3 ? 'Böe: Schot fieren' : 'Schot fieren';
    else { hint = 'Gut getrimmt'; ok = true; }
    var t = b.trim;
    t.state = state; t.eff = eff; t.angle = a; t.side = side;
    t.course = courseName(a); t.hint = hint; t.ok = ok;
    t.speed = clamp(b.v / TUNE.V0, 0, 1.3);
    return b;
  }

  return {
    D: D, WORLD: WORLD, TUNE: TUNE, CLASSES: CLASSES, setClass: setClass,
    clamp: clamp, wrap: wrap, polar: polar, optimalBoom: optimalBoom, courseName: courseName,
    createBoat: createBoat, stepBoat: stepBoat,
  };
});
