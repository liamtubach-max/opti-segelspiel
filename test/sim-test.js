'use strict';
// Physik-Tests:  node test/sim-test.js
const Sim = require('../public/sim.js');
const D = Sim.D;
let fails = 0;
function check(name, cond, info) {
  console.log((cond ? '  ok   ' : '  FAIL ') + name + (info ? '  (' + info + ')' : ''));
  if (!cond) fails++;
}
const wind = { dir: 0, speed: 10, gust: 0 };
function run(b, secs, fn) {
  const dt = 1 / 60;
  for (let t = 0; t < secs; t += dt) {
    if (fn) fn(b, t);
    Sim.stepBoat(b, wind, dt);
  }
  return b;
}
function boat(hdgDeg, sheet, v) {
  const b = Sim.createBoat('t', 't', '#fff');
  b.hdg = hdgDeg * D; b.sheet = sheet; b.v = v || 0;
  return b;
}
const sheetFor = (a) => (Sim.optimalBoom(a) - Sim.TUNE.boomMin) / (Sim.TUNE.boomMax - Sim.TUNE.boomMin);
const V0 = Sim.TUNE.V0;

// 1. Halbwind, gut getrimmt -> volle Fahrt
let b = run(boat(90, sheetFor(90)), 12);
check('Halbwind gut getrimmt läuft schnell', b.v > 0.9 * V0 && b.trim.ok, 'v=' + b.v.toFixed(1));
check('Baum liegt in Lee (Steuerbord bei Wind von Backbord)', b.boom > 20, 'boom=' + b.boom.toFixed(1));

// 2. Halbwind, Schot ganz auf -> Segel killt, Boot bleibt stehen
b = run(boat(90, 1), 12);
check('Schot ganz auf: Segel killt, keine Fahrt', b.v < 0.1 * V0 && b.trim.state === 'luff', 'v=' + b.v.toFixed(1));

// 3. Halbwind, Schot ganz dicht -> langsamer, Hinweis "fieren"
b = run(boat(90, 0), 12);
check('Schot zu dicht: langsamer + Hinweis fieren', b.v < 0.75 * V0 && b.v > 0.3 * V0 && b.trim.state === 'tight', 'v=' + b.v.toFixed(1));

// 4. Im Wind -> steht und treibt zurück
b = boat(5, 0.1);
run(b, 4);
check('Im Wind: keine Fahrt voraus, treibt zurück', b.v < 0, 'v=' + b.v.toFixed(1));
// 4a. Anfänger-Hilfe: ohne Steuern fällt der Bug von selbst ab
run(b, 25);
check('Mit Anfänger-Hilfe: Bug fällt ab, Boot fährt wieder', b.trim.angle > 30 && b.v > 5, 'a=' + b.trim.angle.toFixed(0) + ' v=' + b.v.toFixed(1));
// 4b. Ohne Hilfe: ohne Fahrt wirkt das Ruder nicht, rückwärts treibend kommt man in beide Richtungen raus
Sim.TUNE.fallOffAssist = false;
b = boat(0, 0.1); b.v = 0;
const hStill = b.hdg; b.rudder = 1; Sim.stepBoat(b, wind, 1 / 60);
check('Ohne Fahrt dreht das Ruder (fast) nicht', Math.abs(Sim.wrap(b.hdg - hStill)) < 1e-3);
for (const r of [1, -1]) {
  const bb = boat(0, 0.1); bb.v = 0;
  // rückwärts treibend mit r steuern, sobald es vorwärts geht weiter abfallen
  run(bb, 14, (x) => { x.rudder = x.trim.angle > 50 ? 0 : x.v < 0 ? r : -r; });
  check('Rückwärts gegensteuern (' + (r > 0 ? 'eine' : 'andere') + ' Seite): aus dem Wind raus', bb.trim.angle > 40 && Math.sign(Sim.wrap(bb.hdg)) === r && bb.v > 10, 'a=' + bb.trim.angle.toFixed(0) + ' hdg=' + (Sim.wrap(bb.hdg) / D).toFixed(0));
}
run(b, 25);
check('Ohne Hilfe und ohne Steuern bleibt das Boot im Wind', b.trim.angle < 35, 'a=' + b.trim.angle.toFixed(0));
Sim.TUNE.fallOffAssist = true;

// 5. Am Wind langsamer als Halbwind, vorm Wind auch
const vAm = run(boat(45, sheetFor(45)), 12).v;
const vVor = run(boat(180, sheetFor(180)), 12).v;
check('Am Wind langsamer als Halbwind', vAm < 0.8 * V0 && vAm > 0.5 * V0, 'v=' + vAm.toFixed(1));
check('Vorm Wind fährt', vVor > 0.6 * V0, 'v=' + vVor.toFixed(1));

// 6. Wende mit Fahrt gelingt (Pinne nach Lee = rechts, Bug dreht nach links durch den Wind)
b = run(boat(45, sheetFor(45)), 12);
run(b, 6, (bb) => { bb.rudder = Sim.wrap(bb.hdg) > -45 * D ? 1 : 0; });
check('Wende mit voller Fahrt gelingt', Sim.wrap(b.hdg) / D < -35, 'hdg=' + (b.hdg / D).toFixed(0) + ' v=' + b.v.toFixed(1));

// 7. Wende ohne Fahrt verhungert (zumindest die ersten Sekunden)
b = boat(45, sheetFor(45), 0.12 * V0);
run(b, 2.5, (bb) => { bb.rudder = 1; });
check('Wende ohne Fahrt verhungert', Sim.wrap(b.hdg) / D > -25, 'hdg=' + (b.hdg / D).toFixed(0) + ' v=' + b.v.toFixed(1));

// 8. Pinne links -> Boot dreht nach rechts
b = run(boat(90, sheetFor(90)), 6);
const h0 = b.hdg;
run(b, 0.5, (bb) => { bb.rudder = -1; });
check('Pinne nach links: Boot dreht nach rechts', Sim.wrap(b.hdg - h0) > 0);

// 9. Halse: Baum wechselt die Seite
b = run(boat(170, sheetFor(170)), 6);
const boomBefore = b.boom;
run(b, 3, (bb) => { bb.rudder = Sim.wrap(bb.hdg) > 0 ? -0.6 : 0; }); // weiter nach rechts über 180° hinaus
run(b, 1);
check('Halse: Baum kommt über', boomBefore > 0 && b.boom < 0, boomBefore.toFixed(0) + ' -> ' + b.boom.toFixed(0));

// 10. Böe: gleicher Trimm ist in der Böe zu dicht
b = boat(90, sheetFor(90) - 0.12);
wind.gust = 1; run(b, 3); wind.gust = 0;
check('In der Böe muss gefiert werden', b.trim.state === 'tight', b.trim.hint);

// 11. Rückwärts wirkt das Ruder andersherum
b = boat(90, 1); b.v = -20;
const h1 = b.hdg; Sim.stepBoat(Object.assign(b, { rudder: -1 }), wind, 0.2);
check('Rückwärts: Pinne links dreht das Boot nach links', Sim.wrap(b.hdg - h1) < 0);

// 12. Halse mit "echt": ohne Zug bleibt der Baum drüben (kaum langsamer), ein kurzer Zug holt ihn rüber
function gybe(tug) {
  Sim.TUNE.gybeNeedsTug = true;
  const g = run(boat(160, sheetFor(160)), 8);
  const v0 = g.v;
  let byLee = false, vMin = 1e9, pulled = false;
  run(g, 3.5, (bb) => {
    const h = Sim.wrap(bb.hdg) / D;
    bb.rudder = h > 0 && h < 186 && h > 90 || h < -174 ? -0.35 : 0; // langsam über 180° hinaus drehen bis ca. 186°
    if (bb.trim.state === 'bylee') { byLee = true; vMin = Math.min(vMin, bb.v); if (tug && !pulled) { bb.sheet -= 0.2; pulled = true; } }
  });
  Sim.TUNE.gybeNeedsTug = false;
  return { boom: g.boom, byLee, keep: (byLee ? vMin : g.v) / v0, v: g.v / v0 };
}
const noTug = gybe(false), withTug = gybe(true);
check('Halse ohne Zug: Baum bleibt drüben, kaum Fahrtverlust', noTug.byLee && noTug.boom > 0 && noTug.keep > 0.75, 'Baum ' + noTug.boom.toFixed(0) + ', Fahrt ' + (noTug.keep * 100).toFixed(0) + ' %');
check('Halse mit kurzem Zug: Baum kommt rüber, Fahrt bleibt', withTug.boom < 0 && withTug.v > 0.75, 'Baum ' + withTug.boom.toFixed(0) + ', Fahrt ' + (withTug.v * 100).toFixed(0) + ' %');

// 13. Fernbedienung: Pinne über 45° (abfallen aus Halbwind): dreht mit viel Fahrt erst schneller, bremst aber stark
function steer(r, secs) {
  const g = run(boat(90, sheetFor(90)), 12);
  const v0 = g.v, h0 = g.hdg;
  run(g, secs || 0.5, (bb) => { bb.rudder = -r; });
  return { turn: Math.abs(Sim.wrap(g.hdg - h0)) / D, v: g.v / v0, hint: g.trim.hint };
}
const r45 = steer(1), r60 = steer(60 / 45), r80 = steer(80 / 45), r30 = steer(30 / 45);
check('Pinne 80° mit voller Fahrt: dreht anfangs schneller als 45°', r80.turn > r45.turn + 10, 'in 0,5 s: 45° ' + r45.turn.toFixed(0) + '°, 60° ' + r60.turn.toFixed(0) + '°, 80° ' + r80.turn.toFixed(0) + '°');
check('Pinne 80° bremst deutlich mehr als 45°', r80.v < r45.v - 0.15, 'Fahrt nach 0,5 s: 30° ' + (r30.v * 100).toFixed(0) + ' %, 45° ' + (r45.v * 100).toFixed(0) +
  ' %, 60° ' + (r60.v * 100).toFixed(0) + ' %, 80° ' + (r80.v * 100).toFixed(0) + ' %');
check('Hinweis bei zu viel Ruder', r80.hint === 'Zu viel Ruder: bremst' && r45.hint !== r80.hint, r80.hint);
// nur die Bremswirkung: 5 s mit Ruder, Kurs wird dabei festgehalten (Halbwind)
function hold(r) { const g = run(boat(90, sheetFor(90)), 12); const v0 = g.v; run(g, 5, (bb) => { bb.rudder = r; bb.hdg = 90 * D; }); return g.v / v0; }
const h45 = hold(1), h60 = hold(60 / 45), h80 = hold(80 / 45);
check('Dauerhaft 80° Pinne bremst stark', h80 < 0.35 && h80 < h45 - 0.3, 'Fahrt mit 45°: ' + (h45 * 100).toFixed(0) + ' %, 60°: ' + (h60 * 100).toFixed(0) + ' %, 80°: ' + (h80 * 100).toFixed(0) + ' %');

// 14. Wricken: aus dem Wind stehend mit Pinnenschlägen (schnell rüber, langsam zurück) herausdrehen
function scullRun(pattern, secs, setup) {
  const save = Sim.TUNE.fallOffAssist; Sim.TUNE.fallOffAssist = false;
  const g = boat(0, 0.5); g.v = 0; if (setup) setup(g);
  const h0 = g.hdg; let t = 0;
  for (; t < secs; t += 1 / 60) { g.rudder = pattern(t); g.sheet = 0.5; Sim.stepBoat(g, wind, 1 / 60); }
  Sim.TUNE.fallOffAssist = save;
  return { turn: Sim.wrap(g.hdg - h0) / D, a: Math.abs(Sim.wrap(g.hdg - wind.dir)) / D, v: g.v, hint: g.trim.hint };
}
const R80 = 80 / 45;
// ein Schlag: in 0,15 s von 0 auf 80°, in 0,5 s zurück
const stroke = (t) => { const p = t % 0.65; return p < 0.15 ? R80 * p / 0.15 : R80 * (1 - (p - 0.15) / 0.5); };
const symm = (t) => R80 * Math.sin(2 * Math.PI * t / 0.4); // gleich schnell hin und her
const sc1 = scullRun(stroke, 4), sc0 = scullRun(() => 0, 4), scS = scullRun(symm, 4);
check('Wricken: kommt aus dem Wind heraus', Math.abs(sc1.turn) > 40 && sc1.a > Sim.TUNE.noGo,
  'nach 4 s: ' + Math.abs(sc1.turn).toFixed(0) + '° gedreht, ' + sc1.a.toFixed(0) + '° zum Wind; ohne Wricken ' + Math.abs(sc0.turn).toFixed(0) + '°');
check('Wricken: Pinne schnell nach rechts dreht den Bug nach links', sc1.turn < 0, sc1.turn.toFixed(0) + '°');
check('Gleich schnell hin und her dreht kaum', Math.abs(scS.turn) < 10, Math.abs(scS.turn).toFixed(1) + '°');
check('Wricken treibt nicht vorwärts', sc1.v < 0.15 * Sim.TUNE.V0, 'Fahrt ' + sc1.v.toFixed(1));
// mit voller Fahrt: Wricken hat keine Wirkung (gleiches Ergebnis wie ohne Wricken)
function fastRun(noScull) { const g = run(boat(45, sheetFor(45)), 12); g.noScull = noScull; const h0 = g.hdg; run(g, 1, (bb) => { bb.rudder = stroke(bb.tt = (bb.tt || 0) + 1 / 60); }); return Sim.wrap(g.hdg - h0) / D; }
const fA = fastRun(false), fB = fastRun(true);
check('Mit Fahrt wirkt Wricken nicht', Math.abs(fA - fB) < 0.5, 'Unterschied ' + Math.abs(fA - fB).toFixed(2) + '°');
// tiefer als am Wind (Halbwind, langsam): wirkt nicht (Regel 42.3(d))
const scLow = scullRun(stroke, 2, (g) => { g.hdg = 90 * D; }), scLow0 = scullRun(stroke, 2, (g) => { g.hdg = 90 * D; g.noScull = true; });
check('Wricken nur höher als am Wind', Math.abs(scLow.turn - scLow0.turn) < 1, 'Unterschied ' + Math.abs(scLow.turn - scLow0.turn).toFixed(2) + '°');

// 15. Wenden-Stufen wie im Spiel (applyTack in game.js): 'leicht' kommt deutlich einfacher durch den Wind
function tackMode(easy) {
  const T = Sim.TUNE, keep = {};
  ['turnRate', 'decelTau', 'rudderDrag', 'fallOffAssist', 'fallOff', 'ironsRudder', 'gybeNeedsTug', 'slowRudder', 'ironsGlide'].forEach((k) => { keep[k] = T[k]; });
  T.turnRate = 1.8; T.decelTau = 3.0; T.rudderDrag = 0.15; T.fallOffAssist = true;
  T.fallOff = easy ? 0.3 : 0.13; T.ironsRudder = easy ? 0.45 : 0; T.gybeNeedsTug = !easy;
  T.slowRudder = easy ? 1 : 0.6; T.ironsGlide = easy ? 1 : 1.5;
  return () => Object.assign(T, keep);
}
function slowTack(easy, secs, frac) {
  const undo = tackMode(easy);
  const g = run(boat(45, sheetFor(45), (frac || 0.12) * V0), secs, (bb) => { bb.rudder = 1; });
  undo();
  return Sim.wrap(g.hdg) / D;
}
const tE = slowTack(true, 3), tH = slowTack(false, 3, 0.04), tH12 = slowTack(false, 6);
check('Wende leicht: auch mit wenig Fahrt in 3 s durch den Wind', tE < -40, 'hdg ' + tE.toFixed(0) + '°');
check('Wende echt: mit ganz wenig Fahrt (4 % von V0) bleibt man hängen', tH > -25, 'hdg ' + tH.toFixed(0) + '°');
check('Wende echt: mit 12 % von V0 kommt man in 6 s durch (vorher hängen)', tH12 < -35, 'hdg ' + tH12.toFixed(0) + '°');
// echt seit 27.11.: mit 40 % Fahrt kommt man durch (vorher erst mit fast voller Fahrt)
function midTack(frac) {
  const undo = tackMode(false);
  const g = run(boat(45, sheetFor(45)), 8); g.v *= frac;
  run(g, 4, (bb) => { bb.rudder = Sim.wrap(bb.hdg) / D > -40 ? 1 : 0; });
  undo();
  return Sim.wrap(g.hdg) / D;
}
const m40 = midTack(0.4);
check('Wende echt: mit 40 % Fahrt kommt man durch', m40 < -35, 'hdg ' + m40.toFixed(0) + '°');
// echt: rückwärts wirkt das Ruder weiter andersherum
{
  const undo = tackMode(false);
  const g = run(boat(5, 0.5, -0.08 * V0), 3, (bb) => { bb.rudder = 1; });
  undo();
  const h = Sim.wrap(g.hdg) / D;
  check('Wende echt: rückwärts treibend dreht die Pinne andersherum', h > 20, 'Pinne rechts → ' + h.toFixed(0) + '°');
}
// leicht: genau im Wind stehend, Pinne rüber -> kommt raus (in die gesteuerte Richtung)
function deadIrons(easy, r) {
  const undo = tackMode(easy);
  const g = run(boat(0, 0.5, 0), 3, (bb) => { bb.rudder = r; });
  undo();
  return Sim.wrap(g.hdg) / D;
}
const dL = deadIrons(true, 1), dR = deadIrons(true, -1);
check('Wende leicht: im Wind stehend dreht die Pinne das Boot raus', dL < -(Sim.TUNE.noGo + 5) && dR > Sim.TUNE.noGo + 5, 'Pinne rechts ' + dL.toFixed(0) + '°, links ' + dR.toFixed(0) + '°');
// leicht: ohne Steuern fällt der Bug schneller ab als bei echt
function drift(easy) { const undo = tackMode(easy); const g = run(boat(10, 0.5, 0), 2); undo(); return Sim.wrap(g.hdg) / D; }
const fE = drift(true), fH = drift(false);
check('Wende leicht: Bug fällt von selbst schneller ab', fE > fH + 12 && fE > Sim.TUNE.noGo, 'leicht ' + fE.toFixed(0) + '°, echt ' + fH.toFixed(0) + '°');

// 16. Patenthalse (echt, ohne Zug weiter abdrehen): bremst spürbar, aber gleichmäßig statt auf einen Schlag
{
  const undo = tackMode(false);
  const g = run(boat(160, sheetFor(160)), 8);
  const v0 = g.v; let crash = false, worst = 1, vMin = 1e9; const hist = [];
  run(g, 4, (bb) => {
    const h = Sim.wrap(bb.hdg) / D;
    bb.rudder = (h > 90 || h < -140) ? -0.5 : 0; // stetig weiter über 180° hinaus bis ca. 140° auf dem anderen Bug
    if (bb.crashT > 0) crash = true;
    hist.push(bb.v); vMin = Math.min(vMin, bb.v);
    if (hist.length > 6) worst = Math.min(worst, bb.v / hist[hist.length - 7]); // Verlust in 0,1 s
  });
  undo();
  check('Patenthalse passiert ohne Zug', crash);
  check('Patenthalse: kein plötzliches Stehenbleiben', worst > 0.9 && vMin > 0.45 * v0, 'stärkster Abfall in 0,1 s: ' + ((1 - worst) * 100).toFixed(0) + ' %, tiefste Fahrt ' + (vMin / v0 * 100).toFixed(0) + ' %');
}

// 17. Bootsklassen: der ILCA ist schneller, läuft höher am Wind, dreht in größerem Bogen und kommt durch die Wende
{
  const keep = Object.assign({}, Sim.TUNE), out = {};
  for (const k of ['opti', 'ilca']) {
    Sim.setClass(k);
    const half = run(boat(90, sheetFor(90)), 15).v;
    let vmg = 0, best = 0;
    for (let a = 35; a <= 70; a++) { const v = Sim.polar(a) * Sim.TUNE.V0 * Math.cos(a * D); if (v > vmg) { vmg = v; best = a; } }
    const g = run(boat(90, sheetFor(90)), 10), x0 = g.x, y0 = g.y, h0 = g.hdg;
    run(g, 1, (bb) => { bb.rudder = -0.5; });
    const turn = Math.abs(Sim.wrap(g.hdg - h0)), way = Math.hypot(g.x - x0, g.y - y0);
    const res = [];
    for (const easy of [true, false]) {
      Object.assign(Sim.TUNE, { rudderDrag: 0.15, fallOffAssist: true, fallOff: easy ? 0.3 : 0.13, ironsRudder: easy ? 0.45 : 0, gybeNeedsTug: !easy, slowRudder: easy ? 1 : 0.6, ironsGlide: easy ? 1 : 1.5 });
      const t = run(boat(best, sheetFor(best)), 10); let secs = 0;
      run(t, 6, (bb, s) => { bb.rudder = Sim.wrap(bb.hdg) / D > -best ? 1 : 0; if (bb.rudder) secs = s; });
      res.push(Sim.wrap(t.hdg) / D < -best + 8 ? secs : 99);
    }
    Object.assign(Sim.TUNE, keep);
    out[k] = { half, best, radius: way / turn, res };
  }
  Sim.setClass('opti'); Object.assign(Sim.TUNE, keep);
  const o = out.opti, i = out.ilca;
  check('ILCA schneller als Opti', i.half > 1.15 * o.half, i.half.toFixed(0) + ' gegen ' + o.half.toFixed(0));
  check('ILCA läuft höher am Wind', i.best < o.best, i.best + '° gegen ' + o.best + '°');
  check('ILCA dreht in größerem Bogen', i.radius > 1.2 * o.radius, i.radius.toFixed(0) + ' gegen ' + o.radius.toFixed(0));
  check('ILCA kommt aus Am-Wind-Fahrt durch die Wende (leicht und echt)', i.res.every((x) => x < 4), i.res.map((x) => x.toFixed(1) + ' s').join(', ') + '; Opti ' + o.res.map((x) => x.toFixed(1) + ' s').join(', '));
}

console.log(fails ? '\n' + fails + ' Test(s) fehlgeschlagen' : '\nAlle Physik-Tests bestanden');
process.exit(fails ? 1 : 0);
