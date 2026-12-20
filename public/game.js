/*
 * Opti-Segelspiel – Beamer-Seite
 * Rechnet das Spiel, zeichnet es und nimmt die Eingaben der Controller an.
 */
(function () {
  'use strict';

  var D = Sim.D, W = Sim.WORLD, clamp = Sim.clamp, wrap = Sim.wrap, T = Sim.TUNE;
  var canvas = document.getElementById('c');
  var ctx = canvas.getContext('2d', { alpha: false }); // deckend: der Browser muss nichts darunter mischen (spart Arbeit auf dem Pi)
  var $ = function (id) { return document.getElementById(id); };
  var FONT = 'px system-ui, sans-serif';

  var COLORS = [
    { c: '#e4572e', n: 'Rot' }, { c: '#f2c14e', n: 'Gelb' }, { c: '#9b6be0', n: 'Lila' },
    { c: '#2fbf71', n: 'Grün' }, { c: '#ff7eb6', n: 'Pink' }, { c: '#ffffff', n: 'Weiß' },
    { c: '#ff9f1c', n: 'Orange' }, { c: '#3ddbd9', n: 'Türkis' }, { c: '#1b2430', n: 'Schwarz' },
    { c: '#b5e853', n: 'Hellgrün' }, { c: '#8d6e63', n: 'Braun' },
  ];
  var TEAMS = [{ n: 'Team Blau', c: '#4aa3ff' }, { n: 'Team Gelb', c: '#ffd166' }];
  var TRIM_NAMES = ['aus', 'Farbe', 'Text'], BOT_LV = ['schwach', 'mittel', 'stark'];

  var LINES = { regatta: { x1: 560, x2: 1040, y: 700 }, dreieck: { x1: 620, x2: 980, y: 580 } };
  var LINE = { x1: 560, x2: 1040, y: 700 }; // Startlinie der gerade laufenden Regatta
  // Regatta-Kurse (Maße für Wind von oben). Wie bei echten Regatten werden Bahnmarken normalerweise an Backbord
  // gelassen (links herum, side 'bb'); 'stb' = an Steuerbord (rechts herum). legs: die Bahn der Reihe nach,
  // ein Eintrag ist eine Tonne oder ein Tor { gate: true, a: linke Tonne, b: rechte Tonne }.
  // out: Richtung "außen" an der Tonne in Grad (0 = oben, 90 = rechts), sonst weg von der Kursmitte.
  // fin.up: Ziellinie wird nach oben durchfahren, sonst nach unten.
  // Die Startlinie liegt mitten im Kurs (wie bei echten Regatten), damit die Bahn das ganze Feld nutzt:
  // Luvtonne ganz oben, Leetonne bzw. Leetor ganz unten, gestartet wird in der Mitte.
  var UD1 = { x: 800, y: 150, l: '1', out: 0 }, UD1A = { x: 640, y: 195, l: '1a', out: 300 };
  var UDG = { gate: true, l: 'Leetor', a: { x: 700, y: 765, l: 'Tor', out: 180, side: 'stb' }, b: { x: 900, y: 765, l: 'Tor', out: 180, side: 'bb' } };
  var COURSES = {
    dreieck: { n: 'Dreieck', side: 'bb', start: { x1: 620, x2: 980, y: 580 }, fin: { x1: 980, x2: 1220, y: 170, up: true },
      legs: [{ x: 800, y: 150, l: '1' }, { x: 280, y: 460, l: '2' }, { x: 800, y: 765, l: '3' }] },
    updown: { n: 'Up and Down mit Leetor', side: 'bb', start: { x1: 600, x2: 1000, y: 580 }, fin: { x1: 600, x2: 1000, y: 580, up: false },
      legs: [UD1, UD1A, UDG, UD1, UD1A] },
    trapez: { n: 'Trapez', side: 'bb', start: { x1: 600, x2: 960, y: 580 }, fin: { x1: 1060, x2: 1240, y: 330, up: true },
      legs: [{ x: 860, y: 150, l: '1' }, { x: 400, y: 250, l: '2' }, { x: 400, y: 765, l: '3' }, { x: 1040, y: 765, l: '4' }] },
    dreieck_r: { n: 'Dreieck an Steuerbord (Ausnahme)', side: 'stb', start: { x1: 620, x2: 980, y: 580 }, fin: { x1: 380, x2: 620, y: 170, up: true },
      legs: [{ x: 800, y: 150, l: '1' }, { x: 1220, y: 460, l: '2' }, { x: 800, y: 765, l: '3' }] },
  };
  var COURSE_ORDER = ['dreieck', 'updown', 'trapez', 'dreieck_r'];
  function courseMarks(C) { // alle Tonnen eines Kurses, jede nur einmal
    var l = [];
    C.legs.forEach(function (g) { (g.gate ? [g.a, g.b] : [g]).forEach(function (m) { if (l.indexOf(m) < 0) l.push(m); }); });
    return l;
  }
  // Bootsgröße: 19.11.2026 um 20 % verkleinert (Wunsch Trainer: mehr Platz, „Map 25 % größer"). Alles, was von der
  // Größe der Boote abhängt (Berühren, Einsammeln, Abstände, Windschatten, Zone), wird mit BS mitgerechnet.
  // Tempo und Drehkreise bleiben gleich, damit Übungen und Regatten gleich lange dauern.
  var BS = 0.8;
  var BOAT_SIZE = 1.2 * BS; // Zeichen-Maßstab des Rumpfs (Opti 46 Einheiten lang, ILCA 64)
  // Bootsklassen (17.12.2026, Wunsch Trainer: Trainer kann auf ILCAs umstellen). Das Fahrverhalten steht in sim.js (CLASSES).
  // Hier die Maße: len = Rumpflänge, stern = Heck, till = Pinne, mast/sail = Mast und Baumlänge (Zeichen-Einheiten);
  // r/hl = Hitbox: halbe Breite und halbe Länge der Mittellinie (Welt-Einheiten); cd = Abstände Boot zu Boot
  var HULLS = {
    opti: { n: 'Opti', pl: 'Optis', len: 46, stern: 22, till: 13, mast: -12, sail: 31, r: 10, hl: 12, cd: BS, label: 30, cell: 48 },
    ilca: { n: 'ILCA', pl: 'ILCAs', len: 64, stern: 31, till: 15, mast: -16, sail: 41, r: 9.5, hl: 21, cd: BS * 1.2, label: 38, cell: 62 },
  };
  var HULL = HULLS.opti, CD = HULL.cd;
  var ZONE = 3 * HULL.len * BOAT_SIZE; // Zone um die Tonnen: drei Bootslängen
  var BL = HULL.len * BOAT_SIZE; // Bootslänge in Welt-Einheiten
  var TRI = COURSES.dreieck.legs, FIN = COURSES.dreieck.fin; // gerade gewählter Kurs (Bahn)
  var MODES = {
    frei: { name: 'Freies Segeln', info: 'Probiert Steuer und Schot aus', marks: [] },
    halbwind: {
      name: 'Halbwind-Pendeln', info: 'Immer abwechselnd um Boje A und um Boje B herum', seq: true, round: true,
      marks: [{ x: 330, y: 450, l: 'A' }, { x: 1270, y: 450, l: 'B' }],
    },
    kreuzen: {
      name: 'Kreuzen', info: 'Hochkreuzen, um die Luvtonne herum und zurück um die Leetonne', seq: true, round: true,
      marks: [{ x: 800, y: 170, l: 'Luv' }, { x: 800, y: 730, l: 'Lee' }],
    },
    sammeln: { name: 'Bojen sammeln', info: 'Wer zuerst an der Boje ist, bekommt den Punkt', marks: [] },
    malen: { name: 'Kielwasser malen', info: 'Über einen Punkt fahren und zum nächsten segeln. Zusammen malt ihr die Form', marks: [] },
    licht: { name: 'Leuchtfeuer', info: 'Rundet die dunklen Tonnen, dann leuchten sie. Bringt die ganze Bucht zum Leuchten', marks: [] },
    fangen: { name: 'Fangen', info: 'Die Jäger sind etwas schneller. Wer gefangen wird, jagt weiter', marks: [] },
    folgen: { name: 'Dem Lotsen nach', info: 'Bleibt im Kielwasser des Lotsen, das gibt Punkte', marks: [] },
    ausweichen: { name: 'Ausweichen', info: 'Zwei Boote begegnen sich. Wer muss ausweichen?', marks: [] },
    aufschiessen: {
      name: 'Aufschießer', info: 'An der Boje ankommen und dabei fast stehen: in den Wind drehen oder Schot auf', dots: true,
      marks: [{ x: 400, y: 300, l: 'A' }, { x: 1200, y: 300, l: 'B' }, { x: 800, y: 640, l: 'C' }],
    },
    ballon: { name: 'Ballonjagd', info: 'Sammelt Ballons. Wer einem anderen Boot 2 Sekunden den Wind nimmt, schnappt sich einen', marks: [] },
    pirat: { name: 'Pirat', info: 'Der Pirat jagt alle. Mit gut getrimmtem Segel und halbem Wind seid ihr schneller', marks: [] },
    hafen: {
      name: 'Hafen', info: 'Durch die Einfahrt, um Boje A und B im Hafen herum und wieder hinaus um C. Nicht anstoßen', seq: true, round: true,
      marks: [{ x: 1300, y: 140, l: 'A' }, { x: 1300, y: 780, l: 'B' }, { x: 300, y: 460, l: 'C' }],
    },
    regatta: {
      name: 'Up and Down', info: 'Start über die Linie, Luvtonne an Backbord lassen, zurück ins Ziel',
      marks: [{ x: 800, y: 150, l: 'Luv', side: 'bb' }],
    },
    dreieck: {
      name: 'Regattabahnen', info: '', marks: courseMarks(COURSES.dreieck),
    },
  };
  var GROUPS = [
    { n: 'Grundlagen', m: ['frei', 'halbwind', 'kreuzen', 'aufschiessen'] },
    // 20.12.2026 (Liam): Ballonjagd raus aus dem Menü, dafür Kielwasser malen und Leuchtfeuer. Der Code der Ballonjagd
    // bleibt (mit ?mode=ballon weiter erreichbar), falls es dazu noch eine Idee gibt. 'pirat' vorerst ausgeblendet.
    { n: 'Spiele', m: ['sammeln', 'malen', 'licht', 'fangen', 'folgen', 'hafen'] },
    { n: 'Regeln und Regatta', m: ['ausweichen', 'regatta', 'dreieck'] },
  ];
  var MODE_ORDER = [];
  GROUPS.forEach(function (g) { g.m.forEach(function (k) { MODES[k].g = g.n; MODE_ORDER.push(k); }); });
  delete MODES.pirat;
  // Hafen: Mole mit Einfahrt und zwei Stege (Rechtecke x, y, Breite, Höhe)
  var OBST = [{ x: 890, y: 0, w: 22, h: 380 }, { x: 890, y: 540, w: 22, h: 360 }, { x: 1150, y: 250, w: 450, h: 20 }, { x: 1150, y: 640, w: 450, h: 20 }];
  // Computer-Boote fahren außen um A, B und C herum (20.12.2026, Wunsch Trainer: auch im Hafen um die Tonnen)
  var HWP = [{ x: 700, y: 460 }, { x: 1030, y: 460 }, { x: 1030, y: 150, lane: [950, 1110] }, { x: 1250, y: 200 }, { x: 1460, y: 195 }, { x: 1460, y: 85 }, { x: 1250, y: 85 }, { x: 1040, y: 160 },
    { x: 1030, y: 780 }, { x: 1250, y: 720 }, { x: 1460, y: 720 }, { x: 1460, y: 840 }, { x: 1250, y: 840 }, { x: 1030, y: 790 }, { x: 1030, y: 470, lane: [950, 1110] }, { x: 700, y: 460 },
    { x: 420, y: 530 }, { x: 210, y: 530 }, { x: 210, y: 390 }, { x: 420, y: 390 }];
  // Das Feld ist 20 % größer als die Maße, in denen die Kurse oben notiert sind: alles mitskalieren.
  // Die Regatta-Kurse rücken zusätzlich nach links, weil rechts die Bootsliste schwebt.
  var K = W.w / 1600, RACE_DX = -100;
  (function () {
    var seen = [];
    function sc(o, dx) {
      if (seen.indexOf(o) >= 0) return; seen.push(o);
      ['x', 'y', 'w', 'h', 'x1', 'x2'].forEach(function (k) { if (typeof o[k] === 'number') o[k] *= K; });
      if (o.lane) o.lane = [o.lane[0] * K, o.lane[1] * K];
      if (dx) ['x', 'x1', 'x2'].forEach(function (k) { if (typeof o[k] === 'number') o[k] += dx; });
    }
    COURSE_ORDER.forEach(function (k) {
      var C = COURSES[k], u = courseMarks(C), cx = 0, cy = 0;
      u.forEach(function (m) { sc(m, RACE_DX); m.side = m.side || C.side; }); sc(C.start, RACE_DX); sc(C.fin, RACE_DX);
      // Richtung "außen" je Tonne: vorgegeben, sonst weg von der Mitte des Kurses
      u.forEach(function (m) { cx += m.x / u.length; cy += m.y / u.length; });
      u.forEach(function (m) {
        if (m.out != null) { m.ox = Math.sin(m.out * D); m.oy = -Math.cos(m.out * D); return; }
        var dx = m.x - cx, dy = m.y - cy, n = Math.sqrt(dx * dx + dy * dy); m.ox = dx / n; m.oy = dy / n;
      });
    });
    sc(LINES.regatta, RACE_DX); sc(LINE, RACE_DX);
    MODES.regatta.marks.forEach(function (m) { sc(m, RACE_DX); m.ox = 0; m.oy = -1; });
    Object.keys(MODES).forEach(function (k) { MODES[k].marks.forEach(function (m) { sc(m, 0); }); });
    // Einfache Übungen (17.12.2026, Wunsch Trainer: man muss um die Tonnen): außen = weg von der anderen Tonne
    ['halbwind', 'kreuzen'].forEach(function (k) {
      var l = MODES[k].marks;
      l.forEach(function (m, i) {
        var q = l[(i + l.length - 1) % l.length], n = Math.sqrt((m.x - q.x) * (m.x - q.x) + (m.y - q.y) * (m.y - q.y));
        m.ox = (m.x - q.x) / n; m.oy = (m.y - q.y) / n;
      });
    });
    // Hafen: A und B außen = zur Hafenmauer hin, C außen = weg vom Hafen
    MODES.hafen.marks.forEach(function (m) { m.ox = m.l === 'C' ? -1 : 1; m.oy = 0; });
    OBST.forEach(function (o) { sc(o, 0); }); HWP.forEach(function (o) { sc(o, 0); });
  })();
  function setCourse(k, keep) {
    var C = COURSES[k];
    state.course = k; TRI = C.legs; FIN = C.fin;
    MODES.dreieck.marks = courseMarks(C);
    var names = TRI.map(function (m) { return m.l; }).join(', ');
    MODES.dreieck.info = C.n + ': ' + names + ', Ziel. Bahnmarken an ' + (C.side === 'bb' ? 'Backbord' : 'Steuerbord') + ' lassen';
    LINES.dreieck = C.start;
    if (state.mode === 'dreieck') { LINE.x1 = C.start.x1; LINE.x2 = C.start.x2; LINE.y = C.start.y; if (!keep) placeAll(); }
  }
  function isRace() { return state.mode === 'regatta' || state.mode === 'dreieck'; }
  var RULES = {
    1: 'Wind von Backbord weicht Wind von Steuerbord',
    2: 'Wind von Backbord weicht Wind von Steuerbord',
    3: 'Gleicher Bug: Luv weicht Lee',
    4: 'Der Überholer hält sich frei',
    5: 'Innenraum: wer beim Erreichen der Zone innen überlappt, bekommt Raum an der Tonne',
  };
  function encQ() { return state.enc.sc === 5 ? 'Wer muss Raum geben?' : 'Wer muss ausweichen?'; }

  var state = {
    boats: new Map(),
    wind: { dir: 0, speed: 10, base: 0 },
    shift: 0, autoShift: false,
    gusts: [], autoGusts: false, nextGust: 6, fronts: [],
    paused: false, started: false, cal: null, optis: null,
    mode: 'frei',
    help: { cone: true, trim: 2, tracks: false, lay: false }, // trim: 0 aus, 1 Farbskala, 2 Text
    teams: false, penalties: false, dirtyAir: false,
    hunters: 1, coinN: 1, coins: [], art: null, artShape: 0, lights: [], lightRound: 0, lightsOut: true, lightAll: null, encEasy: true, encInner: true, easyTack: true, course: 'dreieck', botLevel: 1, boatClass: 'opti',
    t: 0,
    coin: null,
    race: { phase: 'idle', t: 0, lastBeep: 99, results: [] },
    enc: { phase: 'idle', t: 1 },
    flashes: [], notes: [],
    showQr: false, // 18.12.2026 (Trainer): von Anfang an aus, der Trainer schaltet ihn bei Bedarf im Menü ein
    spot: null,
    replay: null,
  };
  var view = { s: 1, ox: 0, oy: 0, cw: 0, ch: 0, barH: 90, dpr: 1 };
  var keys = {};
  var kiosk = /[?&]kiosk=1/.test(location.search); // läuft auf dem Raspberry Pi ohne Tastatur und Maus
  var streaks = [];
  for (var si = 0; si < 100; si++) streaks.push({ x: Math.random() * W.w, y: Math.random() * W.h, l: 14 + Math.random() * 26 });
  var rec = [], recT = 0; // Aufzeichnung für die Wiederholung (letzte 60 s)

  // ------------------------------------------------------------------ Ton
  var audio = null, master = null;
  // Lautstärke 0-100 aus dem Trainer-Menü (18.12.2026, Wunsch Trainer). Bei 60 ist es so laut wie früher. Die Lautstärke merkt sich
  // der Browser, „Ton aus“ gilt nur bis zum nächsten Start, damit sich später niemand wundert.
  var ton = { v: 60, aus: false };
  try { var tv = localStorage.getItem('opti-ton'); if (/^\d{1,3}$/.test(tv || '')) ton.v = clamp(+tv, 0, 100); } catch (e) {}
  function tonGain() { return ton.aus ? 0 : 2.8 * Math.pow(ton.v / 100, 2); }
  function setTon() { if (master) try { master.gain.setTargetAtTime(tonGain(), audio.currentTime, 0.01); } catch (e) {} }
  function setVol(v) { ton.v = clamp(Math.round(v), 0, 100); ton.aus = false; setTon(); try { localStorage.setItem('opti-ton', String(ton.v)); } catch (e) {} }
  function beep(freq, dur, vol, delay) {
    if (!audio || !master || ton.aus) return;
    try {
      if (audio.state === 'suspended') audio.resume();
      var t0 = audio.currentTime + 0.02 + (delay || 0); // Zeiten über die Audio-Uhr, damit es immer gleich klingt
      var o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = freq; o.type = 'square';
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      o.connect(g); g.connect(master);
      o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (e) {}
  }
  var lastDing = 0;
  function ding() {
    var now = performance.now();
    if (now - lastDing < 250) return; // zwei Punkte fast gleichzeitig: nur ein Ton
    lastDing = now;
    beep(880, 0.1, 0.08, 0); beep(1320, 0.18, 0.08, 0.1);
  }

  // ------------------------------------------------------------------ Hilfen
  function dist(a, b) { var dx = a.x - b.x, dy = a.y - b.y; return Math.sqrt(dx * dx + dy * dy); }
  function flash(x, y, color) { state.flashes.push({ x: x, y: y, c: color, t: 0 }); }
  function fmtTime(s) {
    var m = Math.floor(s / 60), r = s - m * 60;
    return m + ':' + (r < 10 ? '0' : '') + r.toFixed(1);
  }
  function optSheet(b) {
    var a = Math.abs(wrap(b.hdg - windDirAt(b.x, b.y))) / D;
    return clamp((Sim.optimalBoom(a, gustAt(b.x, b.y)) - T.boomMin) / (T.boomMax - T.boomMin), 0, 1);
  }
  function steadySpeed(hdg) {
    var a = Math.abs(wrap(hdg - state.wind.dir)) / D;
    return Sim.polar(a) * T.V0 * Math.pow(state.wind.speed / 10, 0.6);
  }
  function trimLevel(b) { return b.trimHelp == null ? state.help.trim : b.trimHelp; }
  /** Trimm-Güte 0..1 für die Farbskala (1 = grün, 0 = rot) */
  function trimQ(b) {
    var s = b.trim.state;
    if (s === 'irons' || s === 'luff') return 0;
    if (s === 'bylee') return 0.2;
    return clamp((b.trim.eff - 0.3) / 0.65, 0, 1);
  }
  function scaleColor(q, light) { return 'hsl(' + Math.round(120 * q) + ',' + (light ? '90%,72%' : '65%,40%') + ')'; }
  function players() {
    var l = [];
    state.boats.forEach(function (b) { if (!b.leader) l.push(b); });
    return l;
  }

  // Wenden (20.11.2026, Wunsch Trainer: das alte „leicht" war schon schwer genug):
  //  'echt'   = die Wende braucht Schwung, ohne Fahrt wirkt das Ruder nicht, rückwärts andersherum; Halse nur mit
  //             Zug an der Schot. Seit 27.11.2026 (Trainer: „die echte Wende muss einfacher werden … die Rückwärts-Physik
  //             soll trotzdem funktionieren, man soll nur nicht mehr so viel Speed brauchen"): im Wind wirkt das
  //             Ruder schon bei wenig Fahrt kräftiger (slowRudder 0,6) und das Boot gleitet länger (ironsGlide 1,5).
  //             Vorher blieb man schon mit 60 % Fahrt hängen, jetzt erst unter ca. 25 %.
  //  'leicht' = deutlich einfacher: im Wind wirkt das Ruder wie bei 45 % Fahrt, und der Bug fällt schneller ab
  function applyTack() {
    var e = state.easyTack;
    Sim.setClass(state.boatClass); // Höchstfahrt, Drehrate und Trägheit der Bootsklasse
    T.rudderDrag = 0.15;
    T.fallOffAssist = true; // Hilfe: im Wind fällt der Bug von selbst ab (wenn nicht gesteuert wird)
    T.fallOff = e ? 0.3 : 0.13; // rad/s
    T.ironsRudder = e ? 0.45 : 0; // leicht: im Wind wirkt das Ruder wie vorwärts (auch rückwärts treibend)
    T.slowRudder = e ? 1 : 0.6;
    T.ironsGlide = e ? 1 : 1.5;
    T.gybeNeedsTug = !e; // echt: für die Halse kurz an der Schot ziehen
  }
  applyTack();
  function setBoatClass(k) {
    if (!HULLS[k]) return;
    state.boatClass = k; HULL = HULLS[k]; CD = HULL.cd;
    BL = HULL.len * BOAT_SIZE; ZONE = 3 * BL;
    applyTack();
  }

  // ------------------------------------------------------------------ Punkte (bleiben über alle Übungen erhalten)
  function dayKey(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); } // örtliches Datum
  var totalsKey = 'opti-punkte-' + dayKey(new Date());
  var savedTotals = {};
  function loadTotals() {
    savedTotals = {};
    try { savedTotals = JSON.parse(localStorage.getItem(totalsKey) || '{}') || {}; } catch (e) {}
  }
  loadTotals();
  // Ein Pi ohne Internet kennt das Datum nicht (er hat keine Uhr, die ohne Strom weiterläuft). Dann gilt das Datum
  // vom Trainer-Handy, sonst stünden beim nächsten Training noch die Punkte vom letzten Mal da.
  function setDay(day) {
    if (!kiosk || !/^\d{4}-\d\d-\d\d$/.test(day) || totalsKey === 'opti-punkte-' + day) return;
    totalsKey = 'opti-punkte-' + day; loadTotals();
    state.boats.forEach(function (b) { b.total = savedTotals[b.id] || 0; });
  }
  // 27.11.2026 (Trainer: Punkte gingen verloren, wenn eine Fernbedienung kurz ausgesteckt war): die gemerkten Punkte
  // werden ergänzt statt überschrieben, damit auch Boote ihre Punkte behalten, die gerade nicht da sind
  function saveTotals() {
    state.boats.forEach(function (b) { if (b.kind === 'phone') savedTotals[b.id] = b.total; });
    try { localStorage.setItem(totalsKey, JSON.stringify(savedTotals)); } catch (e) {}
  }
  function addPoints(b, n) {
    if (b.penalty || b.leader) return false;
    b.score += n; b.total += n;
    saveTotals();
    buzz(b, [35]);
    return true;
  }
  function buzz(b, pattern) { if (b.kind === 'phone' && b.connected) wsSend({ t: 'buzz', to: b.id, p: pattern }); }

  // ------------------------------------------------------------------ Boote
  function freeColor() {
    var used = {};
    state.boats.forEach(function (b) { used[b.color] = true; });
    for (var i = 0; i < COLORS.length; i++) if (!used[COLORS[i].c]) return COLORS[i];
    return COLORS[state.boats.size % COLORS.length];
  }
  function resetBoatTask(b) {
    b.score = 0; b.next = 0; b.leg = 0; b.ocs = false; b.finish = null; b.rank = 0; b.status = ''; b.gLeg = -1;
    b.track = []; b.trackT = 0; b.followT = 0;
    b.hunter = false; b.immune = 0; b.catchCd = 0; b.boost = b.leader ? 0.8 : 1;
    b.parked = false; b.role = ''; b.vote = null; b.forceHint = '';
    b.penalty = false; b.pen = null; b.turnAcc = 0; b.hitCd = 0; b.markCd = 0; b.markHits = null; b.wpLeg = -1;
    b.balloons = 3; b.coverBy = null; b.coverT = 0; b.safeUntil = 0; b.coveredBy = null;
    b.tooFast = false; b.frozen = 0; b.safeT = 0; b.bumpCd = 0; b.hw = 0; b.wpA = 0;
    b.artFrom = -1; b.artTr = []; b.artOk = null; b.artGoal = -1; b.lightGoal = -1;
  }
  function addBoat(id, name, kind) {
    var col = freeColor();
    var b = Sim.createBoat(id, name, col.c);
    b.colorName = col.n;
    b.kind = kind || 'phone'; // phone | kb | bot
    b.leader = id === 'leader';
    b.connected = true; b.goneAt = null;
    b.inR = 0; b.inS = 0.5;
    b.total = savedTotals[id] || 0; b.drives = 0; b.trimHelp = null;
    b.team = players().length % 2;
    b.botTack = 1; b.botStuck = 0; b.botT = 0; b.botGoal = null; b.botSkill = (Math.random() - 0.5) * 0.16; b.ph = Math.random() * 6.28;
    resetBoatTask(b);
    state.boats.set(id, b);
    placeBoat(b, state.boats.size - 1, Math.max(state.boats.size, 6));
    if (state.mode === 'ausweichen') { b.parked = true; b.y = 860 * K; }
    return b;
  }
  function removeBoat(id) {
    var gone = state.boats.get(id);
    if (gone && gone.kind === 'phone') { savedTotals[id] = gone.total; saveTotals(); } // Punkte für die Rückkehr merken
    state.boats.delete(id);
    if (state.spot === id) state.spot = null;
  }
  function placeBoat(b, i, n) {
    var m = state.mode, side = 1;
    if (m === 'regatta' || m === 'dreieck' || m === 'ausweichen' || m === 'kreuzen') {
      // Reihe unten: vor der Startlinie bzw. an der Leetonne
      b.x = (W.w * (i + 1)) / (n + 1);
      b.y = m === 'kreuzen' ? 790 * K : m === 'ausweichen' ? 815 * K : LINE.y + 55; // Regatten: kurz unter der Startlinie
    } else if (m === 'hafen') {
      b.x = (220 + (i % 3) * 150) * K; b.y = (180 + Math.floor(i / 3) * 140) * K; // draußen vor der Mole
    } else {
      // sonst mitten im Feld verteilt, reihenweise in Gegenrichtung, alle mit halbem Wind
      var row = Math.floor(i / 5), col = i % 5;
      side = row % 2 ? -1 : 1;
      b.x = W.w / 2 + ((col - 2) * 200 + (row % 2 ? 100 : 0)) * K - 60;
      b.y = ((m === 'halbwind' ? 400 : 300) + row * (m === 'halbwind' ? 100 : 190)) * K;
    }
    b.hdg = wrap(state.wind.dir + side * 90 * D);
    b.v = 0; b.boom = 0; b.prevY = b.y; b.prevX = b.x; b.lastHdg = b.hdg;
  }
  function placeAll() {
    var list = Array.from(state.boats.values());
    list.forEach(function (b, i) { placeBoat(b, i, Math.max(list.length, 4)); resetBoatTask(b); });
    state.race = { phase: 'idle', t: 0, lastBeep: 99, results: [] };
    state.enc = { phase: 'idle', t: 1.5 };
    state.flashes = []; rec = []; state.floats = []; state.flyers = []; state.floatT = 0;
    if (state.mode === 'ballon') for (var fi = 0; fi < 3; fi++) state.floats.push(newFloat());
    state.coins = [];
    state.pirate = state.mode === 'pirat' ? { x: W.w / 2, y: 80, hdg: Math.PI, wait: 4 } : null;
    if (state.mode === 'sammeln') fillCoins();
    state.art = null; state.lights = []; state.lightAll = null;
    if (state.mode === 'malen') newArt();
    if (state.mode === 'licht') newLights();
    if (state.mode === 'fangen') fixHunters(true);
    if (state.mode === 'folgen' && state.boats.has('leader')) {
      var L = state.boats.get('leader'); L.x = W.w / 2; L.y = W.h / 2;
    }
    if (state.mode === 'ausweichen') list.forEach(function (b) { b.parked = true; b.y = 860 * K; });
  }
  function setMode(m) {
    if (state.mode === 'ausweichen') askOff();
    if (state.mode === 'folgen') removeBoat('leader');
    state.mode = m;
    if (LINES[m]) { LINE.x1 = LINES[m].x1; LINE.x2 = LINES[m].x2; LINE.y = LINES[m].y; }
    if (m === 'folgen') addBoat('leader', 'Lotse', 'bot');
    placeAll();
    syncPanel();
  }
  function newCoin() {
    // nicht unter der Bootsliste rechts und nicht zu nah an anderen Tonnen
    for (var tries = 0; tries < 20; tries++) {
      var c = { x: 160 + Math.random() * (W.w - 580), y: 120 + Math.random() * (W.h - 260) }, ok = true;
      state.coins.forEach(function (o) { if (dist(o, c) < 220) ok = false; });
      if (ok || tries === 19) return c;
    }
  }
  function fillCoins() {
    while (state.coins.length > state.coinN) state.coins.pop();
    while (state.coins.length < state.coinN) state.coins.push(newCoin());
  }

  // ------------------------------------------------------------------ Kielwasser malen (20.12.2026, Idee mit Liam)
  // Auf dem Wasser liegt eine Form aus Punkten und Linien. Jedes Kind verbindet immer zwei Punkte: Die Linie startet,
  // wenn das Boot über einen Punkt fährt, und ist fertig, wenn es am Nachbarpunkt ankommt und dabei nah an der Linie
  // geblieben ist. Die Spur bleibt in der Bootsfarbe stehen. Linien gegen den Wind haben einen breiteren Streifen,
  // damit man kreuzen kann. Sind alle Linien fertig, leuchtet die Form kurz auf und die nächste kommt.
  // p: Punkte (x nach rechts, y nach unten, Radius 1), e: Linien als Paare von Punkten
  var ART = [
    { n: 'Stern', p: [0, 1, 2, 3, 4].map(function (i) { var a = (-90 + i * 72) * D; return [Math.cos(a), Math.sin(a) + 0.1]; }),
      e: [[0, 2], [2, 4], [4, 1], [1, 3], [3, 0]] },
    { n: 'Dreieck', p: [[0, -0.9], [0.95, 0.75], [-0.95, 0.75]], e: [[0, 1], [1, 2], [2, 0]] },
    { n: 'Raute', p: [[0, -1], [0.8, 0], [0, 1], [-0.8, 0]], e: [[0, 1], [1, 2], [2, 3], [3, 0]] },
    { n: 'Haus vom Nikolaus', p: [[-0.65, 0.95], [0.65, 0.95], [0.65, -0.05], [0, -0.95], [-0.65, -0.05]],
      e: [[0, 1], [1, 2], [2, 4], [4, 0], [0, 2], [1, 4], [2, 3], [3, 4]] },
  ];
  var ART_HIT = 46; // so nah muss das Boot an einen Punkt
  function newArt() {
    var S = ART[state.artShape % ART.length], cx = (W.w - 300) / 2 + 20, cy = W.h / 2 + 40, R = 360 * K;
    state.art = { k: state.artShape % ART.length, n: S.n, e: S.e,
      pts: S.p.map(function (q) { return { x: cx + q[0] * R, y: cy + q[1] * R }; }),
      done: S.e.map(function () { return null; }), lines: [], allT: null };
    state.boats.forEach(function (b) { b.artFrom = -1; b.artTr = []; b.artGoal = -1; });
  }
  function artEdge(i, j) {
    var E = state.art.e;
    for (var k = 0; k < E.length; k++) if ((E[k][0] === i && E[k][1] === j) || (E[k][0] === j && E[k][1] === i)) return k;
    return -1;
  }
  function artOpen(i) { // offene Linien an Punkt i
    var A = state.art, l = [];
    A.e.forEach(function (e, k) { if (!A.done[k] && (e[0] === i || e[1] === i)) l.push(k); });
    return l;
  }
  // Breite des Streifens um die Linie (so weit darf die Spur daneben liegen). Gegen den Wind breiter (Kreuzen).
  function artWidth(f, q) {
    var up = Math.abs(wrap(Math.atan2(q.x - f.x, -(q.y - f.y)) - state.wind.dir)) < 50 * D;
    return (up ? 150 : 75) * BS;
  }
  function artStart(b, i) {
    var open = artOpen(i);
    b.artTr = [{ x: state.art.pts[i].x, y: state.art.pts[i].y }]; b.artGoal = -1;
    if (!open.length) { b.artFrom = -1; b.artTr = []; b.status = 'Hier ist alles fertig. Anderer Punkt'; return; }
    b.artFrom = i; b.artOk = {};
    open.forEach(function (k) { b.artOk[k] = true; });
  }
  function artTask(b) {
    var A = state.art;
    if (!A || A.allT != null) { b.status = A ? 'Geschafft!' : ''; return; }
    if (b.penalty) { b.artFrom = -1; b.artTr = []; return; }
    var P = A.pts, near = -1, i;
    for (i = 0; i < P.length; i++) if (dist(b, P[i]) < ART_HIT * BS) near = i;
    if (b.artFrom < 0) {
      if (near >= 0) artStart(b, near);
      if (b.artFrom < 0) { if (near < 0) b.status = 'Über einen Punkt fahren'; return; }
    }
    var tr = b.artTr, last = tr[tr.length - 1];
    if (!last || dist(b, last) > 10) tr.push({ x: b.x, y: b.y });
    if (tr.length > 1500) tr.splice(1, 1);
    var f = P[b.artFrom], any = false;
    A.e.forEach(function (e, k) {
      if (!b.artOk[k] || A.done[k]) { b.artOk[k] = false; return; }
      var q = P[e[0] === b.artFrom ? e[1] : e[0]], dx = q.x - f.x, dy = q.y - f.y, L = Math.sqrt(dx * dx + dy * dy);
      var t = ((b.x - f.x) * dx + (b.y - f.y) * dy) / (L * L), off = Math.abs((b.x - f.x) * dy - (b.y - f.y) * dx) / L;
      if (t < -0.25 || t > 1.25 || off > artWidth(f, q)) b.artOk[k] = false; else any = true;
    });
    if (near >= 0 && near !== b.artFrom) {
      var k = artEdge(b.artFrom, near);
      if (k >= 0 && b.artOk[k] && !A.done[k]) {
        A.done[k] = b.color;
        A.lines.push({ c: b.color, pts: tr.concat([{ x: P[near].x, y: P[near].y }]) });
        addPoints(b, 1); flash(P[near].x, P[near].y, b.color); ding();
        if (A.done.every(function (d) { return d; })) { A.allT = state.t; P.forEach(function (q) { flash(q.x, q.y, '#ffffff'); }); }
      }
      if (A.allT == null) artStart(b, near);
      return;
    }
    if (!any && dist(b, f) > ART_HIT * BS * 1.5) {
      b.artFrom = -1; b.artTr = []; b.status = 'Zu weit weg. Neu über einen Punkt';
      buzz(b, [60, 60]); return;
    }
    b.status = 'Zum nächsten Punkt';
  }
  function artTick() {
    var A = state.art;
    if (A && A.allT != null && state.t - A.allT > 5) { state.artShape = (A.k + 1) % ART.length; newArt(); }
  }
  function artGoal(b) {
    var A = state.art;
    if (!A || A.allT != null) return null;
    var P = A.pts;
    if (b.artFrom < 0) { // nächster Punkt, an dem noch etwas offen ist
      var bd = 1e9, g = null;
      P.forEach(function (q, i) { var d = dist(b, q); if (artOpen(i).length && d < bd) { bd = d; g = q; } });
      return g;
    }
    var k = b.artGoal >= 0 ? artEdge(b.artFrom, b.artGoal) : -1;
    if (k < 0 || !b.artOk[k] || A.done[k]) {
      var ok = artOpen(b.artFrom).filter(function (kk) { return b.artOk[kk]; });
      if (!ok.length) return P[b.artFrom];
      var e = A.e[ok[Math.floor(Math.random() * ok.length)]];
      b.artGoal = e[0] === b.artFrom ? e[1] : e[0];
    }
    return P[b.artGoal];
  }

  // ------------------------------------------------------------------ Leuchtfeuer (20.12.2026, Idee mit Liam)
  // Es ist Abend, 8 dunkle Tonnen liegen verteilt. Wer eine ganz rundet (Richtung egal, wie bei Kreuzen), bringt sie
  // zum Leuchten und bekommt einen Punkt. Leuchten alle, wird die Bucht kurz hell und es geht mit neuen Tonnen weiter.
  // lightsOut (Trainer-Menü, an): Eine Tonne geht nach 60 s wieder aus, die Gruppe muss dranbleiben.
  var LIGHT_N = 8, LIGHT_ON = 60;
  function newLights() {
    var cx = (W.w - 300) / 2, cy = W.h / 2, l = [];
    for (var n = 0; n < LIGHT_N; n++) {
      var c = null;
      for (var tries = 0; tries < 60; tries++) {
        c = { x: 170 + Math.random() * (W.w - 640), y: 160 + Math.random() * (W.h - 300) };
        var ok = true;
        l.concat(state.boats.size ? Array.from(state.boats.values()) : []).forEach(function (o) { if (dist(o, c) < (o.on != null ? 250 : 90)) ok = false; });
        if (ok) break;
      }
      var dx = c.x - cx, dy = c.y - cy, d = Math.sqrt(dx * dx + dy * dy);
      if (d < 60) { dx = 0; dy = -1; d = 1; }
      c.ox = dx / d; c.oy = dy / d; c.on = false; c.t = 0; c.c = null; c.l = '';
      l.push(c);
    }
    state.lights = l; state.lightAll = null; state.lightRound++;
    state.boats.forEach(function (b) { b.lightGoal = -1; });
  }
  function lightTask(b) {
    if (state.lightAll != null) { b.status = 'Die Bucht leuchtet!'; return; }
    b.status = 'Zu einer dunklen Tonne';
    if (b.penalty) return;
    state.lights.forEach(function (L) {
      if (L.on) return;
      if (dist(b, L) < 130) b.status = 'Um die Tonne herum!';
      if (rounded(b, L, 0)) { L.on = true; L.t = state.t; L.c = b.color; addPoints(b, 1); flash(L.x, L.y, '#ffd166'); ding(); }
    });
  }
  function lightTick() {
    if (state.lightAll != null) { if (state.t - state.lightAll > 6) newLights(); return; }
    state.lights.forEach(function (L) {
      if (L.on && state.lightsOut && state.t - L.t > LIGHT_ON) { L.on = false; flash(L.x, L.y, '#8899aa'); }
    });
    if (state.lights.length && state.lights.every(function (L) { return L.on; })) { state.lightAll = state.t; ding(); }
  }
  function lightGoal(b) {
    if (state.lightAll != null || !state.lights.length) return null;
    var L = state.lights[b.lightGoal];
    if (!L || L.on) {
      var bd = 1e9; b.lightGoal = -1;
      state.lights.forEach(function (q, i) { var d = dist(b, q) * (0.8 + Math.random() * 0.4); if (!q.on && d < bd) { bd = d; b.lightGoal = i; } });
      L = state.lights[b.lightGoal];
      if (!L) return null;
    }
    return roundGoal(b, L, 0, 'licht' + state.lightRound + '_' + b.lightGoal);
  }

  // ------------------------------------------------------------------ Netzwerk
  var ws = null, version = '';
  function connect() {
    if (location.protocol === 'file:' || /[?&]offline=1/.test(location.search)) return; // als Datei oder als Demo auf der Website: nur Tastatur-/Computer-Boote
    try {
      ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/?role=display');
    } catch (e) { setTimeout(connect, 1500); return; }
    ws.onopen = function () {
      // Nach einer Unterbrechung (z. B. Server neu gestartet) gelten alle als getrennt, bis sie sich wieder melden –
      // sonst blieben Boote, die inzwischen weg sind, für immer als „verbunden“ stehen
      state.boats.forEach(function (b) { if (b.kind === 'phone' && b.connected) { b.connected = false; b.goneAt = state.t; b.inR = 0; b.rq = null; } });
    };
    ws.onmessage = function (ev) {
      var m;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'hello') { // nach einem Update die neue Fassung laden
        if (version && m.v && m.v !== version) location.reload();
        version = m.v || version; return;
      }
      if (m.t === 'sys') { var apAlt = state.sys && state.sys.netz && state.sys.netz.ap; state.sys = m; if (((m.netz && m.netz.ap) || 0) !== (apAlt || 0)) loadInfo(); return; } // Raspberry Pi: Meldungen zu Updates
      if (m.t === 'cmd') { remoteCmd(m); return; }
      if (m.t === 'trainer') { trainerCount = m.n || 0; if (m.day) setDay(m.day); syncPanel(); sendState(); return; }
      if (m.t === 'optis') { state.optis = m; return; } // Zustand der Opti-Fernbedienungen (vom Server, jede Sekunde)
      if (m.t === 'calDone') { if (state.cal) { state.cal.result = m; state.cal.t = 6; } return; }
      var b = state.boats.get(m.id);
      if (m.t === 'join') {
        if (!b) b = addBoat(m.id, m.name, 'phone');
        b.name = m.name; b.connected = true; b.goneAt = null;
        b.remote = !!m.remote; // Opti-Fernbedienung statt Handy
        if (!b.remote) wsSend({ t: 'welcome', to: b.id, color: b.color, colorName: b.colorName, name: b.name });
        if (state.mode === 'ausweichen' && b.parked) askOne(b);
      } else if (m.t === 'in' && b) {
        if (typeof m.ts === 'number') remoteIn(b, clamp(+m.r || 0, -1, 1), clamp(+m.s || 0, 0, 1), m.ts);
        else {
          b.inR = clamp(+m.r || 0, -1, 1);
          b.inS = clamp(+m.s || 0, 0, 1);
        }
        if (b.remote) diagIn(b);
      } else if (m.t === 'vote' && b) {
        var E = state.enc;
        if (b.parked && (E.phase === 'setup' || E.phase === 'auto' || E.phase === 'live') && (m.v === E.a || m.v === E.b)) b.vote = m.v;
      } else if (m.t === 'leave' && b) {
        b.connected = false; b.goneAt = state.t; b.inR = 0; b.rq = null;
      }
    };
    ws.onclose = function () { ws = null; setTimeout(connect, 1500); };
    ws.onerror = function () {};
  }
  function wsSend(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }
  function sendFeedback() {
    state.boats.forEach(function (b) {
      if (b.kind !== 'phone' || b.remote || !b.connected) return;
      var o = {
        t: 'fb', to: b.id, c: b.parked ? '' : b.trim.course, lv: trimLevel(b), q: Math.round(trimQ(b) * 100),
        h: b.trim.hint, ok: b.trim.ok ? 1 : 0,
        sp: Math.round(clamp(b.trim.speed || 0, 0, 1) * 100), st: '★ ' + b.total, p: state.paused ? 1 : 0,
      };
      var force = b.penalty ? 'Strafkringel (' + (b.penRule || 'KVR') + '): ' + penaltyText(b).replace('Kringel: ', '') : b.forceHint || (isRace() || state.mode === 'fangen' || state.mode === 'folgen' ? '' : '');
      if (force) { o.f = 1; o.h = force; }
      if (b.parked) { o.f = 1; o.h = 'Du tippst mit'; o.sp = 0; }
      if ((isRace() || state.mode === 'fangen' || state.mode === 'ballon') && b.status && !force) o.st = b.status + '  ★ ' + b.total;
      wsSend(o);
    });
  }
  setInterval(sendFeedback, 200);

  // ---- Trainer-Handy: Befehle annehmen, Zustand zurückmelden
  var trainerCount = 0;
  var REMOTE_OK = { pause: 1, reset: 1, race: 1, windL: 1, windR: 1, windDown: 1, windUp: 1, gust: 1, autoGust: 1, autoShift: 1,
    hCone: 1, hHints: 1, hTracks: 1, hLay: 1, calib: 1, calNext: 1, calBack: 1, clearTracks: 1, qr: 1, sound: 1, bot: 1, noBots: 1, teams: 1, penalty: 1, dirty: 1, replay: 1, zero: 1,
    hunterUp: 1, hunterDown: 1, coinUp: 1, coinDown: 1, artNext: 1, artReset: 1, lightsOut: 1, encEasy: 1, encInner: 1, tack: 1, course: 1, botLvl: 1, boatClass: 1 };
  function remoteCmd(m) {
    start();
    var b = state.boats.get(m.id);
    if (m.a === 'mode' && MODES[m.m]) setMode(m.m);
    else if (m.a === 'kick' && b) {
      removeBoat(m.id);
      if (b.kind === 'phone' && !b.remote) wsSend({ t: 'kicked', to: m.id });
    } else if (m.a === 'spot') state.spot = b && state.spot !== m.id ? m.id : null;
    else if (m.a === 'trimLv' && b) b.trimHelp = b.trimHelp == null ? 0 : b.trimHelp >= 2 ? null : b.trimHelp + 1;
    else if (m.a === 'set') { // Einstellung direkt auf einen Wert setzen (Auswahlknöpfe im Trainer-Menü)
      var v = m.m;
      if (m.id === 'trim' && /^[012]$/.test(v)) state.help.trim = +v;
      else if (m.id === 'botLevel' && /^[012]$/.test(v)) state.botLevel = +v;
      else if (m.id === 'tack') { state.easyTack = v === 'leicht'; applyTack(); }
      else if (m.id === 'course' && COURSES[v]) setCourse(v);
      else if (m.id === 'boatClass') setBoatClass(v);
      else if (m.id === 'vol' && /^\d{1,3}$/.test(v)) setVol(+v);
      else if (m.id === 'volOk' && /^\d{1,3}$/.test(v)) { setVol(+v); lastDing = 0; ding(); } // Regler losgelassen: zeigen, wie laut es ist
      syncPanel();
    }
    else if (REMOTE_OK[m.a]) act(m.a);
    sendState();
  }
  function sendState() {
    if (!trainerCount) return;
    var boats = [];
    state.boats.forEach(function (b) {
      if (b.leader) return;
      boats.push({ id: b.id, name: b.name, color: b.color, on: b.connected ? 1 : 0, kind: b.kind, rm: b.remote ? 1 : 0, total: b.total,
        hint: b.parked ? 'tippt' : b.trim.hint, ok: b.trim.ok || b.parked ? 1 : 0, lv: b.trimHelp, spot: state.spot === b.id ? 1 : 0 });
    });
    wsSend({
      t: 'state', to: 'trainers', mode: state.mode, paused: state.paused,
      modes: MODE_ORDER.map(function (k) { return { k: k, n: MODES[k].name, g: MODES[k].g }; }),
      wind: { dir: Math.round(state.wind.dir / D), speed: state.wind.speed }, auto: state.autoGusts, shift: state.autoShift,
      help: state.help, qr: state.showQr, ton: { v: ton.v, aus: ton.aus ? 1 : 0 }, race: state.race.phase, raceT: Math.round(state.race.t), boats: boats,
      isRace: isRace(), course: COURSES[state.course].n, courseKey: state.course, courses: COURSE_ORDER.map(function (k) { return { k: k, n: COURSES[k].n }; }),
      botLvl: BOT_LV[state.botLevel], botLevel: state.botLevel, modeInfo: MODES[state.mode].info, tack: state.easyTack, teams: state.teams, pen: state.penalties, dirty: state.dirtyAir, hunters: state.hunters, coinN: state.coinN, art: ART[state.artShape % ART.length].n, lightsOut: state.lightsOut, easy: state.encEasy, inner: state.encInner, replay: !!state.replay,
      optis: state.optis || null, cal: calInfo(), boatClass: state.boatClass, bild: spielStat.info, addr: joinInfo.trainer || '',
    });
  }
  setInterval(sendState, 500);

  // ------------------------------------------------------------------ QR-Code
  var joinInfo = { addrs: [], idx: 0, port: location.port };
  function joinUrl() {
    var h = location.hostname;
    if (h && h !== 'localhost' && h !== '127.0.0.1') return location.protocol + '//' + location.host + '/c';
    if (!joinInfo.addrs.length) return '';
    return 'http://' + joinInfo.addrs[joinInfo.idx % joinInfo.addrs.length] + portText() + '/c';
  }
  function portText() { return +joinInfo.port === 80 ? '' : ':' + joinInfo.port; }
  function drawQr() {
    var url = joinUrl(), w = joinInfo.wifi;
    $('url').textContent = url ? url.replace(/^https?:\/\//, '') : 'Kein Netzwerk gefunden';
    if (url) qrTo('qr', url);
    // Raspberry Pi: er macht sein eigenes WLAN auf; der zweite QR-Code verbindet das Handy damit
    $('joinWifi').hidden = !w;
    $('joinTitle').textContent = w ? '2. Mitsegeln' : 'Mitsegeln: QR-Code scannen';
    if (w) {
      var esc = function (t) { return String(t).replace(/([\\;,:"])/g, '\\$1'); };
      qrTo('qrWifi', 'WIFI:T:WPA;S:' + esc(w.ssid) + ';P:' + esc(w.pass) + ';;');
      $('wifiName').textContent = w.ssid; $('wifiPass').textContent = 'Passwort: ' + w.pass;
    }
  }
  function qrTo(id, text) {
    if (typeof qrcode !== 'function') return;
    var qr = qrcode(0, 'M');
    qr.addData(text); qr.make();
    var n = qr.getModuleCount(), q = 2, cv = $(id), sc = 6;
    cv.width = cv.height = (n + 2 * q) * sc;
    var c = cv.getContext('2d');
    c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
    c.fillStyle = '#0d2a45';
    for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) if (qr.isDark(r, k)) c.fillRect((k + q) * sc, (r + q) * sc, sc, sc);
  }
  var infoTimer = 0;
  function loadInfo() {
    clearTimeout(infoTimer);
    if (location.protocol === 'file:' || /[?&]offline=1/.test(location.search)) { $('url').textContent = 'Demo ohne Server'; return; }
    fetch('/info').then(function (r) { return r.json(); }).then(function (j) {
      joinInfo.addrs = j.addresses || []; joinInfo.port = j.port; joinInfo.wifi = j.wifi || null; grob.hz = j.hz || 0;
      if (joinInfo.addrs.length) {
        joinInfo.trainer = joinInfo.addrs[0] + portText() + '/t';
        $('trainerInfo').textContent = 'Trainer-Menü am Handy: ' + joinInfo.trainer;
      }
      drawQr(); syncPanel();
      // auf dem Pi: nach dem Einschalten dauert es etwas bis zur Adresse, und sie kann sich ändern. Immer wieder nachsehen.
      if (kiosk) infoTimer = setTimeout(loadInfo, joinInfo.addrs.length ? 20000 : 3000);
    }).catch(function () { drawQr(); if (kiosk) infoTimer = setTimeout(loadInfo, 3000); });
  }
  $('join').addEventListener('click', function () { joinInfo.idx++; drawQr(); });

  // ------------------------------------------------------------------ Wind, Böen
  // Böen (28.11.2026, Trainer: „deutlich sanfteres Dunkel und Übergänge, die Böen könnten auch andere Formen haben“):
  // Eine Bö besteht jetzt aus mehreren weichen Flecken (Ellipsen im Windsystem: a = in Windrichtung, c = quer).
  // Formen: unregelmäßig rund, langer Streifen in Windrichtung, Katzenpfoten (viele kleine Flecken), breite Front.
  // Sie wird in 3 s stärker und verblasst in den letzten 8 s. Stärke zum Rand weich (Smoothstep).
  // 28.11. mittags (Trainer: „noch größer und noch seltener, vor allem in Windrichtung länger; es darf auch mal ein
  // Großteil einer Seite des Regattafelds bevorteilt sein – in Maßen und zufällig“): Flecken in Windrichtung
  // 1,1–1,6-mal so lang wie breit, und in jeder fünften Bö ein großes Windfeld auf einer Seite des Felds
  // (schwächer: 20–30 % mehr Wind statt bis 40 %).
  function gustLobes(r) {
    var R = Math.random, l = [], n, i, t = R();
    if (t < 0.25) { // länglich rund
      n = 1 + Math.floor(R() * 2);
      for (i = 0; i < n; i++) l.push({ a: (R() - 0.5) * r * 0.8, c: (R() - 0.5) * r * 0.5, ra: r * (1.0 + R() * 0.4), rc: r * (0.6 + R() * 0.25), s: 0.8 + R() * 0.2 });
    } else if (t < 0.5) { // langer Streifen in Windrichtung
      n = 2;
      for (i = 0; i < n; i++) l.push({ a: (i - 0.5) * r * 1.3 + (R() - 0.5) * r * 0.2, c: (R() - 0.5) * r * 0.3, ra: r * (1.1 + R() * 0.4), rc: r * (0.35 + R() * 0.15), s: 0.75 + R() * 0.25 });
    } else if (t < 0.65) { // Katzenpfoten
      n = 3 + Math.floor(R() * 3);
      for (i = 0; i < n; i++) l.push({ a: (R() - 0.5) * r * 2.2, c: (R() - 0.5) * r * 1.4, ra: r * (0.45 + R() * 0.2), rc: r * (0.3 + R() * 0.1), s: 0.65 + R() * 0.35 });
    } else if (t < 0.8) { // breite Front quer zum Wind
      n = 2;
      for (i = 0; i < n; i++) l.push({ a: (R() - 0.5) * r * 0.3, c: (i - 0.5) * r * 1.1 + (R() - 0.5) * r * 0.2, ra: r * (0.6 + R() * 0.2), rc: r * (0.8 + R() * 0.2), s: 0.8 + R() * 0.2 });
    } else { // großes Windfeld auf einer Seite
      var big = 1.7 + R() * 0.5;
      n = 1 + Math.floor(R() * 2);
      for (i = 0; i < n; i++) l.push({ a: (i - (n - 1) / 2) * r * big * 1.2, c: (R() - 0.5) * r * 0.4, ra: r * big * (1.3 + R() * 0.5), rc: r * big * (0.7 + R() * 0.25), s: 0.5 + R() * 0.25, field: true });
    }
    return l;
  }
  function sendGust() {
    var w = state.wind.dir, wx = -Math.sin(w), wy = Math.cos(w), r = 200 + Math.random() * 120;
    var lobes = gustLobes(r), ext = 0, field = lobes[0].field;
    lobes.forEach(function (L) { ext = Math.max(ext, Math.abs(L.a) + L.ra); });
    var half = 0.5 * Math.sqrt(W.w * W.w + W.h * W.h), along = half + ext; // ganz außerhalb in Luv anfangen
    var across = field ? (Math.random() < 0.5 ? -1 : 1) * (0.18 + Math.random() * 0.14) * W.w : (Math.random() - 0.5) * W.w * 0.9;
    state.gusts.push({
      x: W.w / 2 - wx * along + wy * across, y: W.h / 2 - wy * along - wx * across,
      r: r, life: 0, end: 2 * along / 55, ang: w, lobes: lobes,
      turn: gustTurn(),
    });
  }
  // Dreher in der Bö (20.12.2026, Wunsch Trainer: „Winddreher und Böen, die man auf dem Wasser kommen sieht“): Mit
  // „Winddreher automatisch“ bringt etwa jede dritte bis zweite Bö auch etwas Drehung mit (4–9°), wie auf dem Wasser. Wer in so eine Bö
  // fährt, wird angeluvt oder muss abfallen. Die Wellenstriche in der Bö zeigen die neue Richtung.
  function gustTurn() { return state.autoShift && Math.random() < 0.4 ? (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 5) * D : 0; }
  function gustFade(q) { var end = q.end || 60; return clamp(q.life / 3, 0, 1) * clamp((end - q.life) / 8, 0, 1); }
  function gustAt(x, y) {
    var g = 0;
    for (var i = 0; i < state.gusts.length; i++) {
      var q = state.gusts[i], ang = q.ang != null ? q.ang : state.wind.dir, wx = -Math.sin(ang), wy = Math.cos(ang);
      var lobes = q.lobes || [{ a: 0, c: 0, ra: q.r, rc: q.r, s: 1 }], fade = q.lobes ? gustFade(q) : 1;
      var dx = x - q.x, dy = y - q.y, pa = dx * wx + dy * wy, pc = dx * -wy + dy * wx;
      for (var j = 0; j < lobes.length; j++) {
        var L = lobes[j], ea = (pa - L.a) / L.ra, ec = (pc - L.c) / L.rc, e = Math.sqrt(ea * ea + ec * ec);
        if (e >= 1) continue;
        var k = clamp((1 - e) / 0.6, 0, 1); k = k * k * (3 - 2 * k) * L.s * fade;
        if (k > g) g = k;
      }
    }
    return g;
  }
  // Örtliche Drehung des Winds (Bogenmaß) gegenüber state.wind.dir: aus Böen mit Dreher und aus einer Winddreher-Front,
  // die gerade übers Feld zieht. Bei der Wiederholung immer 0 (dort gibt es nur die Boote).
  function windTurnAt(x, y) {
    if (state.replay) return 0;
    var t = 0, gk = 0, gt = 0, i;
    for (i = 0; i < state.gusts.length; i++) {
      var q = state.gusts[i];
      if (!q.turn) continue;
      var k = lobeAt(q, x, y);
      if (k > gk) { gk = k; gt = q.turn * k; }
    }
    for (i = 0; i < state.fronts.length; i++) t += state.fronts[i].turn * frontPassed(state.fronts[i], x, y);
    return t + gt;
  }
  function windDirAt(x, y) { return wrap(state.wind.dir + windTurnAt(x, y)); }
  function lobeAt(q, x, y) { // wie gustAt, aber nur für eine Bö
    var wx = -Math.sin(q.ang), wy = Math.cos(q.ang), fade = gustFade(q), g = 0;
    var dx = x - q.x, dy = y - q.y, pa = dx * wx + dy * wy, pc = dx * -wy + dy * wx;
    for (var j = 0; j < q.lobes.length; j++) {
      var L = q.lobes[j], ea = (pa - L.a) / L.ra, ec = (pc - L.c) / L.rc, e = Math.sqrt(ea * ea + ec * ec);
      if (e >= 1) continue;
      var k = clamp((1 - e) / 0.6, 0, 1); k = k * k * (3 - 2 * k) * L.s * fade;
      if (k > g) g = k;
    }
    return g;
  }
  // Winddreher-Front (20.12.2026): Ein großer Dreher kommt nicht mehr überall gleichzeitig, sondern als Windkante von Luv
  // übers Wasser (55 px/s wie die Böen). Man sieht sie als dunklere, gekräuselte Linie mit Pfeilen in der neuen Richtung, und
  // dahinter liegen die Wellenstriche schon im neuen Winkel. Wer hinter der Kante ist, hat schon den neuen Wind. Ist die Kante
  // ganz durch, gilt der Dreher überall (dann drehen auch Laylines und Windanzeige mit).
  var FRONT = { v: 55, band: 160 };
  function frontHalf(F) { var a = F ? F.ang : state.wind.dir; return 0.5 * (Math.abs(W.w * Math.sin(a)) + Math.abs(W.h * Math.cos(a))); } // halbe Feldlänge in Windrichtung
  // Die Kante ist nicht gerade (20.12.2026, Trainer: „etwas zu gerade“): vier Wellen mit zufälliger Lage, ein bis zwei
  // einzelne Zungen oder Buchten und eine leichte Schräge. So kommt der Dreher an einer Stelle früher (Zunge) und an einer anderen später (Bucht).
  function frontOff(F, c) {
    var o = F.tilt * c;
    for (var i = 0; i < F.w.length; i++) o += F.w[i][0] * Math.sin(c * F.w[i][1] + F.w[i][2]);
    for (i = 0; i < F.bumps.length; i++) { var u = (c - F.bumps[i][0]) / F.bumps[i][2]; o += F.bumps[i][1] * Math.exp(-u * u); }
    return o;
  }
  function frontPassed(F, x, y) {
    var dx = x - W.w / 2, dy = y - W.h / 2, sa = Math.sin(F.ang), ca = Math.cos(F.ang);
    var pa = dx * -sa + dy * ca, pc = dx * ca + dy * sa;
    var k = clamp((F.d + frontOff(F, pc) - pa) / FRONT.band + 0.5, 0, 1);
    return k * k * (3 - 2 * k);
  }
  function sendFront(turn) {
    if (Math.abs(turn) < 0.5 * D) return;
    var R = Math.random, P = 2 * Math.PI;
    var w = [[55 + R() * 55, P / (900 + R() * 600), R() * P], [28 + R() * 30, P / (380 + R() * 180), R() * P],
      [12 + R() * 12, P / (150 + R() * 80), R() * P], [5 + R() * 6, P / (70 + R() * 30), R() * P]];
    var half = 0.5 * Math.sqrt(W.w * W.w + W.h * W.h), tilt = (R() - 0.5) * 0.3, max = half * Math.abs(tilt);
    // dazu ein bis zwei einzelne Zungen oder Buchten
    var bumps = [];
    for (var i = 0, nb = 1 + Math.floor(R() * 2); i < nb; i++) bumps.push([(R() - 0.5) * 1.6 * half, (R() < 0.5 ? -1 : 1) * (70 + R() * 80), 120 + R() * 160]);
    w.forEach(function (q) { max += q[0]; }); bumps.forEach(function (q) { max += Math.abs(q[1]); });
    state.fronts.push({ ang: state.wind.dir, d: -frontHalf() - FRONT.band - max, turn: turn, w: w, bumps: bumps, tilt: tilt, max: max });
  }

  // ------------------------------------------------------------------ Computer-Boote
  function botSteer(b, dt) {
    var m = MODES[state.mode], goal = null, E = state.enc;
    if (state.mode === 'ausweichen') { encBot(b); return; }
    // Rettung (28.11.2026): Im Test blieben Computer-Boote ab und zu im Wind stehen, trieben rückwärts an den
    // unteren Rand und kamen dort nicht mehr weg (die Regatta wurde nie fertig). Steht ein Computer-Boot 6 s im Wind
    // fast still oder treibt rückwärts, dreht es 75° vom Wind ab und fährt wieder an. Nicht beim Aufschießer (da soll es stehen), nicht vor dem
    // Start und nicht im Ziel.
    var waits = state.mode === 'aufschiessen' || b.leader || (isRace() && (state.race.phase !== 'racing' || b.finish != null));
    b.stuckT = !waits && !b.penalty && b.v < 6 && Math.abs(wrap(b.hdg - state.wind.dir)) < 55 * D ? (b.stuckT || 0) + dt : 0;
    if (b.stuckT > 6) {
      var rel = wrap(b.hdg - state.wind.dir);
      b.hdg = wrap(state.wind.dir + (rel >= 0 ? 1 : -1) * 75 * D); b.v = 15; b.stuckT = 0;
    }
    if (!b.penalty) b.penT = 0;
    if (b.penalty) {
      // Computer-Boote geben nach 20 s auf, falls sie den Kringel nicht schaffen (Kinder müssen ganz drehen)
      b.penT = (b.penT || 0) + dt;
      if (b.penT > 20) { b.penalty = false; b.penT = 0; }
      // Strafkringel: erst von der Tonne freifahren, dann drehen
      var near = null, nd = 1e9;
      touchMarks(b).forEach(function (mk) { var d = dist(b, mk); if (d < nd) { nd = d; near = mk; } });
      if (near && nd < 55 * BS && Math.abs(b.turnAcc) < 1.5) { steerTo(b, { x: b.x + (b.x - near.x) / nd * 150, y: b.y + (b.y - near.y) / nd * 150 }); b.inS = optSheet(b); return; }
      b.inR = 1; b.inS = optSheet(b); return;
    }
    if (state.mode === 'aufschiessen') {
      // erst nach Lee der Boje, dann genau gegen den Wind auf die Boje zu und die Schot aufmachen
      var am = m.marks[b.next % m.marks.length], ad = dist(b, am);
      var lee = { x: am.x - Math.sin(state.wind.dir) * 170 + (b.botSkill > 0 ? 90 : -90), y: am.y + Math.cos(state.wind.dir) * 170 };
      if (b.apLeg !== b.next || b.tooFast) { b.apLeg = b.next; b.wpA = 0; }
      if (b.wpA === 0 && dist(b, lee) < 50) b.wpA = 1;
      // so früh die Schot auf, dass das Boot bis zur Boje ausrollt (Weg = Fahrt × Trägheit)
      var roll = 46 + HULL.hl + Math.max(0, b.v - 0.15 * T.V0) * T.decelTau * 0.95;
      if (b.wpA === 1 && b.v < 6 && ad > 50 + HULL.hl && ad < 240) b.wpA = 0;
      if (b.wpA === 1 && ad < roll) {
        // Aufschießer: Bug zur Boje, Schot auf, ausrollen lassen
        b.inR = clamp(-wrap(Math.atan2(am.x - b.x, -(am.y - b.y)) - b.hdg) * 2.2, -1, 1);
        b.inS = 1;
        return;
      }
      if (b.wpA === 1) { steerTo(b, am); b.inS = optSheet(b); return; }
      steerTo(b, lee); b.inS = clamp(optSheet(b) + b.botSkill, 0, 1);
      return;
    }
    if (state.mode === 'hafen') {
      var wp = HWP[b.hw % HWP.length];
      if (dist(b, wp) < 55) { b.hw = (b.hw + 1) % HWP.length; wp = HWP[b.hw]; }
      steerTo(b, wp, wp.lane); b.inS = clamp(optSheet(b) + b.botSkill * 0.5, 0, 1);
      return;
    }
    if (state.mode === 'pirat' && state.pirate) {
      var pd = dist(b, state.pirate);
      if (pd < 430) goal = { x: clamp(b.x + ((b.x - state.pirate.x) / pd) * 300, 90, W.w - 90), y: clamp(b.y + ((b.y - state.pirate.y) / pd) * 300, 90, W.h - 90) };
    }
    if (m.round) goal = roundGoal(b, m.marks[b.next % m.marks.length], 0, state.mode + b.next);
    else if (m.seq) goal = beside(b, m.marks[b.next % m.marks.length]);
    else if (state.mode === 'sammeln') {
      var bd = 1e9;
      state.coins.forEach(function (c) { var d = dist(b, c); if (d < bd) { bd = d; goal = c; } });
    }
    else if (state.mode === 'malen') goal = artGoal(b);
    else if (state.mode === 'licht') goal = lightGoal(b);
    else if (state.mode === 'folgen' && !b.leader) goal = state.boats.get('leader');
    else if (state.mode === 'ballon') {
      var fd = 1e9, cd = 1e9, prey = null;
      state.floats.forEach(function (f) { var d = dist(b, f); if (d < fd) { fd = d; goal = f; } });
      var wdx = -Math.sin(state.wind.dir), wdy = Math.cos(state.wind.dir);
      players().forEach(function (o) { // nur Boote jagen, die schon in Lee liegen (die kann man abdecken)
        if (o === b || o.balloons <= 0 || state.t < o.safeUntil || (o.x - b.x) * wdx + (o.y - b.y) * wdy < 0) return;
        var d = dist(b, o); if (d < cd) { cd = d; prey = o; }
      });
      if (prey && (cd < fd * 0.8 || !goal) && b.balloons < MAXB) // in Luv vor das andere Boot setzen
        goal = { x: clamp(prey.x + Math.sin(state.wind.dir) * 90, 120, W.w - 480), y: clamp(prey.y - Math.cos(state.wind.dir) * 90, 120, W.h - 120) };
    }
    else if (state.mode === 'fangen' && b.hunter && state.t > b.catchCd) {
      var best = 1e9;
      state.boats.forEach(function (o) {
        if (o.hunter || o === b || state.t < o.immune) return;
        var d = dist(b, o); if (d < best) { best = d; goal = o; }
      });
    } else if (isRace()) {
      if (b.finish != null) goal = null;
      else if (state.race.phase === 'racing' && b.ocs) goal = { x: b.x, y: LINE.y + 90 };
      else if (state.race.phase === 'racing' && b.leg === 0) {
        var gx = clamp(b.x, LINE.x1 + 50, LINE.x2 - 50);
        goal = b.y > LINE.y && b.x > LINE.x1 + 20 && b.x < LINE.x2 - 20 ? { x: gx, y: LINE.y - 70 } : { x: gx, y: LINE.y + 70 };
      } else if (state.race.phase === 'racing' && state.mode === 'dreieck') goal = triGoal(b);
      else if (state.race.phase === 'racing' && b.leg === 1) goal = roundGoal(b, m.marks[0], 1, 'r1');
      else if (state.race.phase === 'racing') goal = finishGoal(b, (LINE.x1 + LINE.x2) / 2, LINE.y, 1, 80);
    }
    if (!goal) {
      b.botT -= dt;
      var lowOnly = isRace() && state.race.phase !== 'racing' && b.finish == null;
      if (!b.botGoal || b.botT <= 0 || dist(b, b.botGoal) < 60) {
        b.botGoal = lowOnly
          ? { x: 250 + Math.random() * (W.w - 700), y: LINE.y + 50 + Math.random() * 110 }
          : { x: 200 + Math.random() * (W.w - 400), y: 150 + Math.random() * (W.h - 320) };
        b.botT = 6 + Math.random() * 8;
      }
      goal = b.botGoal;
    }
    steerTo(b, goal);
    b.inS = clamp(optSheet(b) + b.botSkill, 0, 1);
  }
  // Computer-Boote menschlicher machen: reagieren verzögert, steuern unruhig, trimmen nicht perfekt
  function botHandicap(b, dt) {
    var L = state.botLevel;
    if (L >= 2 || b.leader || b.penalty || state.mode === 'ausweichen') return;
    var hold = [0.55, 0.3][L], wob = [0.3, 0.15][L], sh = [0.22, 0.12][L];
    b.hT = (b.hT || 0) - dt;
    if (b.hT <= 0) { b.hT = hold * (0.6 + Math.random() * 0.8); b.hR = b.inR + Math.sin(state.t * 0.9 + b.ph) * wob; }
    b.inR = clamp(b.hR, -1, 1);
    b.inS = clamp(b.inS + Math.sin(state.t * 0.35 + b.ph * 2) * sh, 0, 1);
  }
  // Ziel knapp neben der Tonne, damit die Computer-Boote sie nicht berühren
  function beside(b, mk) {
    var d = dist(b, mk) || 1;
    return { x: mk.x + ((b.x - mk.x) / d) * 42, y: mk.y + ((b.y - mk.y) / d) * 42 };
  }
  function steerTo(b, goal, lane) {
    var lo = lane ? lane[0] : 170, hi = lane ? lane[1] : W.w - 170;
    var brg = Math.atan2(goal.x - b.x, -(goal.y - b.y));
    var rw = wrap(brg - state.wind.dir);
    var want = brg;
    var ta = (b.kind === 'bot' && !b.leader ? [56, 51, 47][state.botLevel] : 47) * D; // wie hoch am Wind
    if (Math.abs(rw) < ta) {
      if (b.x < lo) b.botTack = 1; else if (b.x > hi) b.botTack = -1;
      want = state.wind.dir + b.botTack * ta;
    } else b.botTack = rw > 0 ? 1 : -1;
    var relH = wrap(b.hdg - state.wind.dir), a = Math.abs(relH) / D;
    // Wende verhungert: erst abfallen und Fahrt aufnehmen, dann neu versuchen
    if (a < 38 && b.v < 14) b.botStuck = 1;
    if (b.botStuck) {
      b.botTack = b.x < lo + 40 ? 1 : b.x > hi - 40 ? -1 : relH >= 0 ? 1 : -1;
      want = state.wind.dir + b.botTack * 60 * D;
      if (a > 45 && b.v > 0.5 * T.V0) b.botStuck = 0;
    }
    if (b.kind === 'bot') want = clearOfMarks(b, goal, want, ta);
    b.inR = clamp(-wrap(want - b.hdg) * 2.2, -1, 1);
  }
  // Tonnen sind fest (17.12.2026): liegt eine im Weg, fährt das Computer-Boot daran vorbei, auf der Seite, auf der es
  // schon ist. Nur wenn es dort gegen den Wind ginge, auf der anderen. Die Tonne, zu der es will, zählt nicht.
  function clearOfMarks(b, goal, want, ta) {
    if (state.mode === 'sammeln' && !b.penalty) return want; // da will man ja hin
    var l = solidMarks(b), best = null, bd = 110;
    for (var i = 0; i < l.length; i++) {
      var d = dist(b, l[i]);
      if (d < bd && dist(goal, l[i]) > 50) { bd = d; best = l[i]; }
    }
    if (!best) return want;
    var brg = Math.atan2(best.x - b.x, -(best.y - b.y)), diff = wrap(want - brg), room = MARK_R + HULL.r + 12;
    if (Math.abs(diff) > 90 * D || Math.abs(Math.sin(diff)) * bd > room) return want;
    var off = Math.asin(Math.min(1, room / bd)), sd = diff >= 0 ? 1 : -1;
    var w1 = wrap(brg + sd * off), w2 = wrap(brg - sd * off);
    return Math.abs(wrap(w1 - state.wind.dir)) < ta && Math.abs(wrap(w2 - state.wind.dir)) >= ta ? w2 : w1;
  }

  // ------------------------------------------------------------------ Fangen
  function fixHunters(fresh) {
    var list = players().filter(function (b) { return b.connected; });
    var want = clamp(state.hunters, 1, Math.max(1, list.length - 1));
    if (list.length < 2) want = 0;
    var cur = list.filter(function (b) { return b.hunter; });
    while (cur.length > want) { var r = cur.pop(); r.hunter = false; r.boost = 1; }
    var free = list.filter(function (b) { return !b.hunter; });
    while (cur.length < want && free.length) {
      var h = free.splice(Math.floor(Math.random() * free.length), 1)[0];
      h.hunter = true; h.boost = 1.1; h.catchCd = state.t + (fresh ? 3 : 1);
      buzz(h, [60]); cur.push(h);
    }
  }
  function updateFangen() {
    var list = players();
    list.forEach(function (h) {
      h.status = h.hunter ? 'Jäger' : '';
      if (!h.hunter || state.t < h.catchCd) return;
      for (var i = 0; i < list.length; i++) {
        var o = list[i];
        if (o.hunter || state.t < o.immune || !o.connected) continue;
        if (dist(h, o) < 46 * CD) {
          addPoints(h, 1);
          h.hunter = false; h.boost = 1; h.immune = state.t + 4;
          o.hunter = true; o.boost = 1.1; o.catchCd = state.t + 2;
          flash(o.x, o.y, '#ff5252'); ding(); buzz(o, [70]);
          break;
        }
      }
    });
    if (Math.floor(state.t * 2) !== Math.floor((state.t - stepDt) * 2)) fixHunters(false);
  }

  // ------------------------------------------------------------------ Tonne berührt (Wettfahrtregel 31): ein Strafkringel
  function touchMarks(b) {
    if (state.mode === 'sammeln' || state.mode === 'aufschiessen') return []; // dort ist das Anfahren der Tonne die Aufgabe
    if (state.mode === 'licht') return state.lights.slice();
    var l = MODES[state.mode].marks.slice();
    if (isRace()) {
      // Start- und Zielbojen sind nur beim Starten bzw. Durchs-Ziel-Fahren Bahnmarken; dazwischen darf man
      // an ihnen vorbei oder über die Linie segeln, ohne dass es zählt
      var last = state.mode === 'dreieck' ? TRI.length + 1 : 2;
      var starting = state.race.phase !== 'racing' || !b.leg, finishing = b.leg >= last && b.finish == null;
      if (starting || (finishing && state.mode === 'regatta')) l.push({ x: LINE.x1, y: LINE.y }, { x: LINE.x2, y: LINE.y });
      if (state.mode === 'dreieck' && finishing) l.push({ x: FIN.x1, y: FIN.y }, { x: FIN.x2, y: FIN.y });
    }
    return l;
  }
  // Hitbox (17.12.2026, Wunsch Trainer: „generell die Tonnen eine Hitbox haben und man nicht einfach drüber fahren
  // kann"): Alle gezeichneten Tonnen sind fest. Das Boot zählt dabei als längliche Form (Mittellinie vom Bug zum Heck mit
  // halber Breite HULL.r), die Tonne als Kreis (MARK_R). Beim Anstoßen bremst das Boot, je nachdem, wie gerade es
  // dagegenfährt, und der Bug rutscht zur Seite weg, damit niemand an der Tonne hängen bleibt.
  var MARK_R = 13;
  function gapTo(b, mk) { // freier Abstand zwischen Rumpf und Tonne (unter 0: berührt)
    var fx = Math.sin(b.hdg), fy = -Math.cos(b.hdg), dx = mk.x - b.x, dy = mk.y - b.y;
    var t = clamp(dx * fx + dy * fy, -HULL.hl, HULL.hl), ex = dx - fx * t, ey = dy - fy * t;
    return Math.sqrt(ex * ex + ey * ey) - MARK_R - HULL.r;
  }
  function reached(b, mk) { return dist(b, mk) < 50 * BS || gapTo(b, mk) < 5; } // Boje erreicht (längs oder mit dem Bug)
  function solidMarks(b) {
    if (isRace() && b.finish != null) return []; // im Ziel ist das Boot ausgeblendet und stößt nirgends mehr an
    if (state.mode === 'sammeln') return state.coins;
    if (state.mode === 'licht') return state.lights;
    if (state.mode === 'ausweichen') return state.enc.mark ? [state.enc.mark] : [];
    var l = MODES[state.mode].marks;
    if (!isRace()) return l;
    l = l.concat([{ x: LINE.x1, y: LINE.y }, { x: LINE.x2, y: LINE.y }]);
    if (state.mode === 'dreieck' && !(FIN.y === LINE.y && FIN.x1 === LINE.x1)) l = l.concat([{ x: FIN.x1, y: FIN.y }, { x: FIN.x2, y: FIN.y }]);
    return l;
  }
  function bumpMarks(b, dt) {
    var l = solidMarks(b), hits = null;
    for (var i = 0; i < l.length; i++) {
      var mk = l[i], fx = Math.sin(b.hdg), fy = -Math.cos(b.hdg), dx = mk.x - b.x, dy = mk.y - b.y;
      if (dx * dx + dy * dy > 4900) continue;
      var t = clamp(dx * fx + dy * fy, -HULL.hl, HULL.hl);
      var nx = fx * t - dx, ny = fy * t - dy, d = Math.sqrt(nx * nx + ny * ny), over = MARK_R + HULL.r - d; // n: von der Tonne zum Rumpf
      if (over <= 0) continue;
      if (d < 0.5) { nx = -fy; ny = fx; d = 1; } // Tonne genau unter der Mittellinie: zur Seite
      nx /= d; ny /= d;
      (hits = hits || []).push({ m: mk, v: Math.abs(b.v) });
      b.x += nx * over; b.y += ny * over;
      var dirV = b.v < 0 ? -1 : 1, head = clamp(-(fx * nx + fy * ny) * dirV, 0, 1); // 1 = genau dagegen, 0 = nur entlang
      var fresh = state.t > (b.bumpMk || 0);
      if (fresh) { b.v *= 1 - 0.65 * head; if (head > 0.3) { flash(mk.x, mk.y, '#ffffff'); buzz(b, [50]); } }
      else b.v *= Math.exp(-(0.4 + 1.6 * head) * dt);
      b.bumpMk = state.t + 0.8;
      if (dirV > 0 && t > 0 && head > 0.05) { // Bug stößt an: zur Seite wegdrehen
        var lat = nx * Math.cos(b.hdg) + ny * Math.sin(b.hdg); // > 0: die Tonne drückt den Bug nach rechts
        // genau gerade dagegen: so herum, wie gesteuert wird, sonst einfach eine Seite. Die Seite bleibt, solange das Boot
        // anliegt, sonst könnte der Bug hin und her pendeln und das Boot hinge fest.
        var sd = Math.abs(lat) > 0.12 ? (lat > 0 ? 1 : -1) : Math.abs(b.rudder) > 0.1 ? (b.rudder < 0 ? 1 : -1) : fresh || !b.bumpSd ? (wrap(b.hdg - state.wind.dir) >= 0 ? 1 : -1) : b.bumpSd;
        b.bumpSd = sd;
        b.hdg = wrap(b.hdg + sd * (0.35 + 1.1 * head) * dt);
      }
    }
    return hits;
  }
  function checkMarkTouch(b) {
    if (!b.markHits || !state.penalties || b.penalty || b.leader || b.parked || state.t < b.markCd || (isRace() && b.finish != null)) return;
    var l = touchMarks(b);
    for (var i = 0; i < l.length; i++) {
      if (b.markHits.some(function (h) { return h.m.x === l[i].x && h.m.y === l[i].y; })) {
        b.penalty = true; b.turnAcc = 0; b.penRule = 'Tonne berührt'; b.markCd = state.t + 4;
        flash(l[i].x, l[i].y, '#ff5252'); buzz(b, [40, 70, 40]);
        state.notes.push({ x: l[i].x, y: l[i].y - 40, t: 0, txt: b.name + ': Tonne berührt' });
        return;
      }
    }
  }

  // ------------------------------------------------------------------ Kollisionsverhütungsregeln (KVR)
  // Regel 13: wer überholt, weicht aus (geht vor). Regel 12: Wind von Backbord weicht Wind von Steuerbord;
  // bei Wind von derselben Seite weicht das Boot in Luv. Die Windseite ist die Seite gegenüber dem Großbaum.
  function windSide(b) { return b.boom >= 0 ? 'bb' : 'stb'; } // Baum an Steuerbord: Wind von Backbord
  function abaft(of, other) {
    // liegt 'other' mehr als 22,5° achterlicher als querab von 'of'? (Sektor des Hecklichts)
    var brg = Math.atan2(other.x - of.x, -(other.y - of.y));
    return Math.abs(wrap(brg - of.hdg)) > 112.5 * D;
  }
  function kvr(a, c) {
    var aOver = abaft(c, a), cOver = abaft(a, c);
    if (aOver && !cOver) return { give: a, rule: 'Regel 13: Wer überholt, weicht aus', short: 'Überholer weicht aus' };
    if (cOver && !aOver) return { give: c, rule: 'Regel 13: Wer überholt, weicht aus', short: 'Überholer weicht aus' };
    var sa = windSide(a), sc = windSide(c);
    if (sa !== sc) {
      var g = sa === 'bb' ? a : c;
      return { give: g, rule: 'Regel 12: Wind von Backbord weicht Wind von Steuerbord', short: 'Backbordbug weicht' };
    }
    var ux = Math.sin(state.wind.dir), uy = -Math.cos(state.wind.dir); // zeigt nach Luv
    var g2 = a.x * ux + a.y * uy > c.x * ux + c.y * uy ? a : c;
    return { give: g2, rule: 'Regel 12: Gleicher Bug, Luv weicht Lee', short: 'Luv weicht Lee' };
  }

  // ------------------------------------------------------------------ Pirat
  function updatePirat(dt) {
    var P = state.pirate;
    if (!P) return;
    P.wait -= dt;
    var rel = wrap(P.hdg - state.wind.dir), pa = Math.abs(rel) / D;
    var want = (rel >= 0 ? 1 : -1) * Math.min(pa, Sim.optimalBoom(pa));
    P.boom = (P.boom || 0) + (want - (P.boom || 0)) * (1 - Math.exp(-dt / 0.18));
    P.luff = pa < T.noGo; // genau gegen den Wind killt auch sein Segel
    var best = null, bd = 1e9;
    players().forEach(function (b) {
      if (!b.connected || state.t < b.immune) return;
      var d = dist(b, P);
      if (d < bd) { bd = d; best = b; }
    });
    if (P.wait > 0 || !best) return;
    var brg = Math.atan2(best.x - P.x, -(best.y - P.y));
    P.hdg = wrap(P.hdg + clamp(wrap(brg - P.hdg), -1.1 * dt, 1.1 * dt));
    var sp = 0.7 * T.V0 * Math.pow(state.wind.speed / 10, 0.6); // schneller als Am-Wind, langsamer als Halbwind
    P.x += Math.sin(P.hdg) * sp * dt; P.y -= Math.cos(P.hdg) * sp * dt;
    if (bd < 48 * BS) {
      best.frozen = state.t + 4; best.immune = state.t + 9; best.v = 0; best.safeT = 0;
      flash(best.x, best.y, '#ff5252'); buzz(best, [80]); beep(180, 0.4, 0.12);
      P.wait = 1.5;
    }
  }

  // ------------------------------------------------------------------ Ausweichen: Begegnungen
  function askOne(b) {
    var E = state.enc, A = state.boats.get(E.a), B = state.boats.get(E.b);
    if (!A || !B || b.kind !== 'phone' || b.remote) return;
    if (E.phase === 'setup' || E.phase === 'auto' || E.phase === 'live') {
      wsSend({ t: 'ask', to: b.id, q: encQ(), a: { id: A.id, name: A.name, color: A.color }, b: { id: B.id, name: B.name, color: B.color } });
    }
  }
  function askOff() {
    state.boats.forEach(function (b) { b.forceHint = ''; if (b.kind === 'phone' && !b.remote) wsSend({ t: 'askOff', to: b.id }); });
  }
  function encNext() {
    var E = state.enc, list = players().filter(function (b) { return b.connected; });
    players().forEach(function (b, i, all) {
      placeBoat(b, i, Math.max(all.length, 4)); b.y = 860 * K; b.parked = true; b.role = ''; b.vote = null; b.vSide = 9; b.vHold = 0; b.track = []; b.boost = 1; b.forceHint = ''; b.rounding = false;
    });
    if (list.length < 2) { state.enc = { phase: 'idle', t: 1, msg: 'Für diese Übung braucht es mindestens zwei Boote' }; return; }
    list.sort(function (x, y) { return x.drives - y.drives + (Math.random() - 0.5) * 0.5; });
    var A = list[0], B = list[1];
    A.drives++; B.drives++;
    // sc 5 = Innenraum an der Tonne, im Trainer abschaltbar
    var sc = 1 + Math.floor(Math.random() * (state.encInner ? 5 : 4)), mir = Math.random() < 0.5 ? 1 : -1, w = state.wind.dir;
    var M = { x: W.w / 2 - 60, y: W.h * 0.46 }, hA, hB, give = A, Tm = 9;
    // Boote fahren hier langsamer, damit Zeit zum Überlegen bleibt. Bei viel Wind und mit ILCAs noch etwas mehr gebremst:
    // sonst müssten sie außerhalb des Feldes starten und träfen sich nicht (17.12.2026, ab 18 kn kam es dazu).
    var SLOW = 0.75 * Math.min(1, 80 * Math.pow(1.4, 0.6) / (T.V0 * Math.pow(state.wind.speed / 10, 0.6)));
    if (sc === 1) { hA = w + mir * 50 * D; hB = w - mir * 50 * D; give = mir > 0 ? A : B; }
    else if (sc === 2) { hA = w + mir * 130 * D; hB = w - mir * 50 * D; give = mir > 0 ? A : B; }
    else if (sc === 3) { hA = w + mir * 110 * D; hB = w + mir * 70 * D; }
    else { hA = hB = w + mir * 90 * D; }
    var vA = steadySpeed(hA) * SLOW, vB = steadySpeed(hB) * SLOW;
    A.boost = B.boost = SLOW;
    function put(b, h, v, back) {
      b.hdg = wrap(h); b.lastHdg = b.hdg; b.v = v;
      b.x = clamp(M.x - Math.sin(h) * back, 40, W.w - 40); b.y = clamp(M.y + Math.cos(h) * back, 40, W.h - 60);
      b.parked = false; b.inR = b.kind === 'phone' ? b.inR : 0; b.botDumb = Math.random() < 0.15;
    }
    var mark = null;
    if (sc === 5) {
      // Innenraum an der Luvtonne: beide am Wind auf demselben Bug, die Tonne liegt in Lee (bei Steuerbordbug an Backbord).
      // Das innere (Lee-)Boot bekommt Raum, das äußere (Luv-)Boot muss Raum geben – hier sagen KVR und Regel 18 dasselbe.
      // Danach wird nur abgefallen: keine Wende und keine Halse an der Tonne (die Schot trimmt hier ja von selbst).
      // 27.11.2026 (Trainer: „man muss zu sehr um die Tonne kneifen“): vorher 50° zum Wind und das innere Boot nur
      // 45 × BS (36) neben der Linie durch die Tonne. Die Abdrift nach Lee schob es schon bei genau 50° auf die Tonne,
      // man musste also höher fahren. Jetzt 55° und 105 × BS (84) daneben: von hoch am Wind bis etwa 58° zum Wind kommt
      // man frei an der Tonne vorbei.
      var h5 = wrap(w - mir * 55 * D), sd = h5 - mir * 90 * D, sx = Math.sin(sd), sy = -Math.cos(sd);
      var fx = Math.sin(h5), fy = -Math.cos(h5), v5 = steadySpeed(h5) * SLOW, Mk = { x: W.w / 2 - 60 + mir * 120, y: W.h * 0.36 };
      mark = { x: Mk.x, y: Mk.y, side: mir > 0 ? 'bb' : 'stb', ox: Math.sin(w), oy: -Math.cos(w), sx: sx, sy: sy, fx: fx, fy: fy, mir: mir, h0: h5,
        h1: wrap(w + Math.PI + mir * 35 * D) }; // Kurs nach dem Runden: raumschots
      var back = v5 * 10;
      [[A, 105 * BS, 0], [B, 195 * BS, 15 * BS]].forEach(function (q) {
        var b = q[0];
        b.hdg = h5; b.lastHdg = h5; b.v = v5; b.parked = false; b.inR = b.kind === 'phone' ? b.inR : 0; b.botDumb = Math.random() < 0.15;
        b.x = Mk.x - fx * (back + q[2]) - sx * q[1]; b.y = Mk.y - fy * (back + q[2]) - sy * q[1];
      });
      give = B; // außen
    } else if (sc === 4) { put(B, hB, vB, 330); put(A, hA, vA * 1.4, 500); A.boost = SLOW * 1.4; }
    else { put(A, hA, vA, vA * Tm); put(B, hB, vB, vB * Tm); }
    var stand = give === A ? B : A;
    give.role = 'give'; stand.role = 'stand';
    state.enc = { phase: 'setup', t: 4, a: A.id, b: B.id, sc: sc, give: give.id, stand: stand.id,
      minD: 1e9, dev: 0, giveDev: 0, hS: stand.hdg, hG: give.hdg, contact: false, lines: [],
      mark: mark, minM: 1e9, hitI: false, hitO: false, turnI: 0 };
    [A, B].forEach(function (b) {
      b.forceHint = sc === 5
        ? (state.encEasy ? (b.role === 'give' ? 'Du bist außen: gib Raum an der Tonne' : 'Du bist innen: du bekommst Raum, runde die Tonne') : 'Tonne voraus! Wer muss Raum geben?')
        : state.encEasy ? (b.role === 'give' ? 'Du musst ausweichen' : 'Du hast Vorfahrt: Kurs halten') : 'Begegnung! Wer muss ausweichen?';
      if (b.kind === 'phone') wsSend({ t: 'askOff', to: b.id });
      buzz(b, [40, 60, 40]);
    });
    players().forEach(function (b) { if (b.parked) askOne(b); });
  }
  function encBot(b) {
    var E = state.enc;
    b.inR = 0;
    if (E.phase === 'live' && E.sc === 5) { encBot5(b); return; }
    if (E.phase !== 'live' || b.role !== 'give' || b.botDumb) return;
    var o = state.boats.get(E.stand);
    if (!o || dist(b, o) > (E.sc === 2 ? 450 : 330)) return;
    var goal;
    if (E.sc === 4) goal = { x: o.x + Math.cos(o.hdg) * 100, y: o.y + Math.sin(o.hdg) * 100 }; // seitlich vorbei
    else if (E.sc === 2) {
      // kommt genau entgegen: früh und deutlich zur Seite, und zwar vom Wind weg (17.12.2026: vorher bog die Hälfte der
      // Computer-Boote in den Wind ab, blieb dort fast stehen und machte es damit falsch vor)
      var best = -1;
      [-150, 150].forEach(function (q) {
        var gl = { x: o.x + Math.cos(o.hdg) * q, y: o.y + Math.sin(o.hdg) * q };
        var aw = Math.abs(wrap(Math.atan2(gl.x - b.x, -(gl.y - b.y)) - state.wind.dir));
        if (aw > best) { best = aw; goal = gl; }
      });
    }
    else goal = { x: o.x - Math.sin(o.hdg) * 120, y: o.y + Math.cos(o.hdg) * 120 }; // hinter dem Heck durch
    var brg = Math.atan2(goal.x - b.x, -(goal.y - b.y));
    b.inR = clamp(-wrap(brg - b.hdg) * 2.2, -1, 1);
  }
  function encBot5(b) {
    var E = state.enc, Mk = E.mark, goal = null, err;
    if (b.role === 'stand') {
      // innen: dicht an der Tonne vorbei und dann an den Wind gehen ("weit rein, eng raus")
      var along = (b.x - Mk.x) * Mk.fx + (b.y - Mk.y) * Mk.fy;
      if (along > -15) b.rounding = true;
      if (b.rounding) { err = wrap(Mk.h1 - b.hdg); b.inR = clamp(-err * 2.2, -0.55, 0.55); return; }
      goal = { x: Mk.x - Mk.sx * 52 * BS + Mk.fx * 30 * BS, y: Mk.y - Mk.sy * 52 * BS + Mk.fy * 30 * BS }; // 52: mit den kleineren Booten sonst knapp an der Tonne
    } else {
      var o = state.boats.get(E.stand); if (!o) return;
      if (b.botDumb && dist(b, Mk) > ZONE) { b.inR = 0; return; } // fährt erst stur geradeaus …
      goal = b.botDumb ? { x: Mk.x, y: Mk.y } // … und drängelt in der Zone zur Tonne: gibt keinen Raum
        : { x: o.x - Mk.sx * 90 * BS, y: o.y - Mk.sy * 90 * BS }; // bleibt außen neben dem inneren Boot
    }
    err = wrap(Math.atan2(goal.x - b.x, -(goal.y - b.y)) - b.hdg);
    b.inR = clamp(-err * 2.2, -1, 1);
  }
  function encFinish() {
    var E = state.enc, G = state.boats.get(E.give), S = state.boats.get(E.stand);
    if (!G || !S) { state.enc = { phase: 'idle', t: 1 }; return; }
    var giveOk = !E.contact && E.minD >= 68 * CD && (E.giveDev >= 10 * D || E.sc === 4);
    var standOk = E.dev <= 20 * D;
    if (E.sc === 5) {
      giveOk = !E.contact && E.minD >= 55 * CD && !E.hitO;
      standOk = !E.hitI && E.sideI !== false && (E.contact || (E.turnI >= 70 * D && E.minM < 170)); // bei Berührung ist innen nicht schuld
      E.lines = [
        G.name + (giveOk ? ' hat Raum gegeben' : E.contact ? ' hätte Raum geben müssen: Berührung' : E.hitO ? ' hat die Tonne berührt' : ' hat zu wenig Raum gegeben'),
        S.name + (E.hitI ? ' hat die Tonne berührt' : E.contact ? ' hat keinen Raum bekommen' : E.sideI === false ? ' ist an der falschen Seite der Tonne vorbeigefahren' : standOk ? ' hat die Tonne sauber gerundet' : ' hat die Tonne nicht gerundet'),
      ];
    } else E.lines = [
      G.name + (giveOk ? ' ist richtig ausgewichen' : E.contact ? ' hätte ausweichen müssen: Berührung' : E.minD < 68 * CD ? ' ist zu knapp vorbeigefahren' : ' ist nicht ausgewichen'),
      S.name + (standOk ? ' hat den Kurs gehalten' : ' hätte den Kurs halten sollen'),
    ];
    E.okG = giveOk; E.okS = standOk;
    if (E.sc === 5) { G.boost = 1; S.boost = 1; }
    if (giveOk) addPoints(G, 3);
    if (standOk) addPoints(S, 3);
    var right = 0, voted = 0, rightRemote = [], rule = RULES[E.sc] + '. ' + G.name + (E.sc === 5 ? ' musste Raum geben.' : ' musste ausweichen.');
    players().forEach(function (b) {
      if (!b.parked || b.id === E.a || b.id === E.b) { b.forceHint = RULES[E.sc]; return; } // Fahrer tippen nicht
      if (b.kind === 'bot') b.vote = Math.random() < 0.75 ? E.give : E.stand;
      var ok = b.vote === E.give;
      if (b.vote) voted++;
      if (ok) { right++; addPoints(b, 1); }
      if (b.kind === 'phone' && !b.remote) wsSend({ t: 'askEnd', to: b.id, ok: b.vote ? (ok ? 1 : 0) : -1, text: rule });
      if (b.remote && ok) rightRemote.push(b.name);
    });
    if (voted) E.lines.push(right + ' von ' + voted + ' haben richtig getippt');
    // Fernbedienungen haben kein Display: am Beamer zeigen, wer mit der Pinne richtig lag
    if (rightRemote.length) E.lines.push('Richtig getippt: ' + rightRemote.join(', ') + '  +1');
    E.phase = 'result'; E.t = 9;
    ding();
  }
  // Abstimmen mit der Pinne (Opti-Fernbedienungen): Pinne gut 1/2 nach links und kurz halten = linkes Boot
  // im Kasten unten (E.a), nach rechts = rechtes Boot (E.b). Bis zum Ende darf man umentscheiden.
  var VOTE_HOLD = 0.6;
  // 27.11.2026 (Trainer: mit der Fernbedienung wurde getippt, obwohl man fahren musste): Fahrer werden hier
  // ausdrücklich übersprungen, und zu Beginn jeder Begegnung zählt eine Pinne erst, wenn sie einmal in der Mitte
  // war (vSide 9) – sonst würde ein Kind, das gerade noch gesteuert hat, sofort ungewollt tippen.
  function remoteVotes(dt) {
    var E = state.enc;
    if (E.phase !== 'setup' && E.phase !== 'auto' && E.phase !== 'live') return;
    state.boats.forEach(function (b) {
      if (!b.remote || !b.parked || !b.connected || b.id === E.a || b.id === E.b) return;
      var side = b.inR <= -0.5 ? -1 : b.inR >= 0.5 ? 1 : 0;
      if (b.vSide === 9) { if (Math.abs(b.inR) < 0.25) b.vSide = 0; return; }
      if (!side) { b.vSide = 0; b.vHold = 0; return; }
      if (side !== b.vSide) { b.vSide = side; b.vHold = 0; }
      b.vHold += dt;
      if (b.vHold >= VOTE_HOLD) b.vote = side < 0 ? E.a : E.b;
    });
  }
  function remoteVoters() {
    var l = [];
    var E = state.enc;
    state.boats.forEach(function (b) { if (b.remote && b.parked && b.connected && b.id !== E.a && b.id !== E.b) l.push(b); });
    return l;
  }
  function updateEnc(dt) {
    var E = state.enc;
    if (E.phase === 'idle') { E.t -= dt; if (E.t <= 0) encNext(); return; }
    remoteVotes(dt);
    var A = state.boats.get(E.a), B = state.boats.get(E.b);
    if (!A || !B) { state.enc = { phase: 'idle', t: 1 }; return; }
    if (E.phase === 'setup') { E.t -= dt; if (E.t <= 0) { E.phase = 'auto'; E.t = 3; } }
    else if (E.phase === 'auto') {
      E.t -= dt;
      if (E.t <= 0) { E.phase = 'live'; E.t = 0; E.hS = state.boats.get(E.stand).hdg; E.hG = state.boats.get(E.give).hdg; }
    } else if (E.phase === 'live') {
      E.t += dt;
      var d = dist(A, B), S = state.boats.get(E.stand), G = state.boats.get(E.give);
      if (d < E.minD) { E.minD = d; E.tMin = E.t; }
      E.dev = Math.max(E.dev, Math.abs(wrap(S.hdg - E.hS)));
      E.giveDev = Math.max(E.giveDev, Math.abs(wrap(G.hdg - E.hG)));
      if (d < 42 * CD) { E.contact = true; flash((A.x + B.x) / 2, (A.y + B.y) / 2, '#ff5252'); }
      if (E.sc === 5) {
        var Mk = E.mark, dI = dist(S, Mk);
        // 27.11.2026 (Trainer: „manchmal kommt die Überlappung nicht zustande“): bis eines der Boote die Zone erreicht,
        // gleicht das Spiel die Fahrt an (höchstens ±45 %), damit beide überlappend an der Zone ankommen.
        // Das äußere Boot soll dabei etwa 15 × BS hinter dem inneren liegen (wie beim Aufstellen).
        if (!E.zoned) {
          if (dI < ZONE * 1.1 || dist(G, Mk) < ZONE * 1.1) { E.zoned = true; S.boost = 1; G.boost = 1; }
          else {
            var gap = (S.x - G.x) * Mk.fx + (S.y - G.y) * Mk.fy - 15 * BS; // > 0: das äußere Boot liegt zu weit zurück
            var kk = clamp(gap / (25 * BS), -1, 1) * 0.45;
            G.boost = 1 + kk; S.boost = 1 - kk;
          }
        }
        E.minM = Math.min(E.minM, dI);
        if (S.markHits) E.hitI = true; // Tonne berührt (Hitbox, im vorigen Schritt geprüft)
        if (G.markHits) E.hitO = true;
        // auf Höhe der Tonne: das innere Boot muss in Luv der Tonne sein (sonst an der falschen Seite vorbei)
        if (E.sideI == null && (S.x - Mk.x) * Mk.fx + (S.y - Mk.y) * Mk.fy >= 0) E.sideI = (S.x - Mk.x) * Mk.sx + (S.y - Mk.y) * Mk.sy < 0;
        E.turnI = Math.max(E.turnI, -Mk.mir * wrap(S.hdg - Mk.h0));
        if (E.contact || (E.turnI > 75 * D && dI > 90) || E.t > 18) encFinish();
        return;
      }
      // vorbei: deutlich auseinander, oder der Abstand wächst schon ein paar Sekunden wieder
      if (E.contact || d > E.minD + 75 || (d > E.minD + 20 && E.t - E.tMin > 3) || E.t > 14) encFinish();
    } else if (E.phase === 'result') { E.t -= dt; if (E.t <= 0) state.enc = { phase: 'idle', t: 0.3 }; }
  }

  // ------------------------------------------------------------------ Ballonjagd
  var BALLOON_COLS = ['#ff5252', '#ffd166', '#7be0a2', '#4aa3ff', '#ff7eb6', '#b388ff'];
  var MAXB = 5;
  function newFloat() {
    var f = newCoin();
    f.c = BALLOON_COLS[Math.floor(Math.random() * BALLOON_COLS.length)]; f.ph = Math.random() * 6.28;
    return f;
  }
  // Liegt c im Windschatten von a? (Bereich in Lee hinter a, wird nach hinten breiter)
  function inShadow(a, c) {
    var wx = -Math.sin(state.wind.dir), wy = Math.cos(state.wind.dir), dx = c.x - a.x, dy = c.y - a.y;
    var along = dx * wx + dy * wy, lat = Math.abs(dx * wy - dy * wx);
    return along > 25 * BS && along < 240 * BS && lat < 38 * BS + along * 0.22;
  }
  function updateCover() { // wer nimmt wem den Wind?
    var l = players().filter(coverActive);
    l.forEach(function (c) {
      c.coveredBy = null; var bd = 1e9;
      l.forEach(function (a) { if (a !== c && inShadow(a, c)) { var d = dist(a, c); if (d < bd) { bd = d; c.coveredBy = a; } } });
    });
    players().forEach(function (c) { if (!coverActive(c)) c.coveredBy = null; });
  }
  // ---------------------------------------------------------------- Abwinde (Option)
  // 28.11.2026, Trainer: „Abwinde noch besser und realistischer formen“. Statt eines starren Keils genau nach Lee:
  //  - Der Windschatten geht vom Segel aus (etwas in Lee neben dem Rumpf) und folgt dem scheinbaren Wind, also dem
  //    Wind, den das fahrende Boot spürt. Am Wind zeigt er deshalb schräg nach achtern-Lee, vor dem Wind nach vorn
  //    (wer vor dem Wind hinter einem fährt, deckt den Vorderen ab).
  //  - Er ist bis 7 Bootslängen lang und wird nach hinten breiter (12° je Seite), in der Mitte am stärksten, zum Rand
  //    weich auslaufend. Am stärksten etwa 1–2 Bootslängen hinter dem Segel (bis 35 % weniger Wind), danach schwächer.
  //  - Rückwind (Lee-Position): Wer am Wind dicht in Luv neben oder knapp hinter einem anderen Boot fährt, bekommt
  //    dessen abgelenkten Wind ab (bis 15 % weniger).
  //  - Mehrere Abwinde zählen zusammen, höchstens 50 % weniger Wind.
  // 28.11. mittags (Trainer: „geht zu weit nach vorne zum Bug, soll spitzer zulaufen bzw. weiter nach hinten rücken,
  // damit man eine klassische sichere Leestellung halten kann“): Fahne beginnt am Achterliek (0,15 BL hinter der
  // Bootsmitte, 0,25 BL in Lee), dort nur 0,3 BL breit (vorher 0,6 BL ab Segelmitte), dann 14° je Seite breiter.
  var AIR = { len: 7, spread: 14 * D, w0: 0.3, aft: 0.15, max: 0.35, peak: 1.0, back: 0.15, appK: 0.35, cap: 0.5 };
  function airSource(a) { // Segelmitte und Richtung, in die die Luft hinter dem Segel abfließt
    var w = state.wind.dir, fx = -Math.sin(w), fy = Math.cos(w); // wohin der wahre Wind weht
    var hx = Math.sin(a.hdg), hy = -Math.cos(a.hdg), k = AIR.appK * clamp(a.v / T.V0, 0, 1.2);
    var ax = fx - k * hx, ay = fy - k * hy, n = Math.sqrt(ax * ax + ay * ay) || 1; ax /= n; ay /= n; // scheinbarer Wind
    var side = (hx * fy - hy * fx) > 0 ? 1 : -1; // Lee-Seite des Bootes (rechts = 1)
    var lx = -hy * side, ly = hx * side; // Einheitsvektor nach Lee
    return { x: a.x + lx * 0.25 * BL - hx * AIR.aft * BL, y: a.y + ly * 0.25 * BL - hy * AIR.aft * BL, ax: ax, ay: ay,
      bx: a.x, by: a.y, hx: hx, hy: hy, lx: lx, ly: ly, upwind: Math.abs(wrap(a.hdg - w)) < 75 * D };
  }
  function airLossFrom(src, c) {
    var dx = c.x - src.x, dy = c.y - src.y, al = dx * src.ax + dy * src.ay, lat = Math.abs(dx * src.ay - dy * src.ax);
    var loss = 0, L = AIR.len * BL;
    if (al > 0 && al < L) {
      var hw = AIR.w0 * BL + al * Math.tan(AIR.spread), fl = Math.max(0, 1 - (lat / hw) * (lat / hw));
      var fa = Math.min(1, al / (AIR.peak * BL)) * Math.pow(1 - al / L, 1.3);
      loss = AIR.max * fa * fl;
    }
    if (src.upwind) { // Rückwind: in Luv neben oder knapp hinter dem Boot
      var bx = c.x - src.bx, by = c.y - src.by, fw = bx * src.hx + by * src.hy, ww = -(bx * src.lx + by * src.ly); // nach vorn, nach Luv
      if (fw > -1.6 * BL && fw < 0.4 * BL && ww > 0.3 * BL && ww < 2.2 * BL) {
        var fb = Math.min(1, (0.4 * BL - fw) / (0.6 * BL)) * Math.min(1, (fw + 1.6 * BL) / (0.6 * BL));
        var fs = Math.min(1, (ww - 0.3 * BL) / (0.4 * BL)) * Math.min(1, (2.2 * BL - ww) / (0.8 * BL));
        loss = Math.max(loss, AIR.back * fb * fs);
      }
    }
    return loss;
  }
  function updateDirtyAir() {
    var l = players().filter(coverActive), src = l.map(airSource);
    l.forEach(function (c) {
      var keep = 1, best = 0; c.airBy = null; c.airBack = false;
      l.forEach(function (a, i) {
        if (a === c) return;
        var ls = airLossFrom(src[i], c);
        if (ls > 0.005) { keep *= 1 - ls; if (ls > best) { best = ls; c.airBy = a; } }
      });
      c.airLoss = Math.min(AIR.cap, 1 - keep);
      if (c.airLoss < 0.03) { c.airLoss = 0; c.airBy = null; }
    });
    players().forEach(function (c) { if (!coverActive(c)) { c.airLoss = 0; c.airBy = null; } });
  }
  // wer Wind nimmt und bekommt: keine geparkten, getrennten oder schon im Ziel angekommenen Boote
  function coverActive(b) { return !b.parked && b.connected !== false && !b.pirate && !(isRace() && b.finish != null); }
  // Abwinde (28.11.2026, Wunsch Trainer: „die Option von richtigen Abwinden fände ich gut“): Schalter im Trainer (Regeln).
  // Dann gelten Abwinde in allen Übungen außer Ausweichen (siehe updateDirtyAir). Die Ballonjagd behält ihre eigene
  // Regel (Keil nach Lee, immer 25 % weniger).
  function dirtyOn() { return state.dirtyAir && state.mode !== 'ausweichen' && state.mode !== 'ballon'; }
  function updateBallon(dt) {
    var l = players();
    l.forEach(function (c) {
      var a = c.coveredBy;
      if (a && !a.penalty && c.balloons > 0 && a.balloons < MAXB && state.t > c.safeUntil) {
        c.coverT = c.coverBy === a.id ? c.coverT + dt : dt; c.coverBy = a.id;
        if (c.coverT >= 2) {
          c.balloons--; a.balloons++; c.coverT = 0; c.safeUntil = state.t + 5;
          addPoints(a, 1); buzz(c, [60]); ding();
          state.flyers.push({ x: c.x, y: c.y, to: a.id, t: 0, c: BALLOON_COLS[(a.balloons + 2) % BALLOON_COLS.length] });
        }
      } else { c.coverT = 0; c.coverBy = null; }
      if (!c.penalty && c.balloons < MAXB) {
        for (var i = 0; i < state.floats.length; i++) {
          if (dist(c, state.floats[i]) < 42 * CD) {
            c.balloons++; addPoints(c, 1); flash(state.floats[i].x, state.floats[i].y, c.color); ding();
            state.floats.splice(i, 1); state.floatT = 1.5; break;
          }
        }
      }
      // mehr als drei Ballons halten nicht ewig: alle 30 s platzt einer
      if (c.balloons > 3) { c.popT = (c.popT || 0) + dt; if (c.popT > 30) { c.popT = 0; c.balloons--; flash(c.x, c.y, '#ffffff'); beep(1500, 0.05, 0.05); } }
      else c.popT = 0;
      c.status = 'Ballons: ' + c.balloons + (state.t < c.safeUntil ? ' (geschützt)' : '');
    });
    if (state.floats.length < 3) { state.floatT -= dt; if (state.floatT <= 0) { state.floats.push(newFloat()); state.floatT = 1.5; } }
    for (var k = state.flyers.length - 1; k >= 0; k--) { state.flyers[k].t += dt; if (state.flyers[k].t > 0.6) state.flyers.splice(k, 1); }
  }

  // ------------------------------------------------------------------ Aufgaben
  function statusText(b) {
    if (state.mode === 'ausweichen') {
      if (b.parked) {
        if (!b.remote) return 'tippt mit';
        var Ep = state.enc.phase;
        if (Ep !== 'setup' && Ep !== 'auto' && Ep !== 'live') return 'tippt mit';
        return b.vote ? 'hat getippt ✓' : 'Pinne: links oder rechts';
      }
      var E = state.enc;
      if (E.phase === 'result' || state.encEasy) return E.sc === 5 ? (b.role === 'give' ? 'gibt Raum' : 'bekommt Raum') : b.role === 'give' ? 'weicht aus' : 'hält Kurs';
      return b.remote ? 'fährt – nicht tippen' : 'fährt';
    }
    return b.penalty ? penaltyText(b) : b.status || '';
  }
  function updateTask(b) {
    var m = MODES[state.mode];
    if (m.seq) {
      var mk = m.marks[b.next % m.marks.length];
      // Halbwind-Pendeln, Kreuzen und Hafen: einmal außen um die Tonne herum, egal in welche Richtung.
      if (m.round) b.status = !b.penalty && dist(b, mk) < 130 ? 'Um die Boje herum!' : '';
      if (!b.penalty && (m.round ? rounded(b, mk, 0) : reached(b, mk))) {
        addPoints(b, 1); b.next = (b.next + 1) % m.marks.length;
        flash(mk.x, mk.y, b.color); ding();
      }
    } else if (state.mode === 'malen') artTask(b);
    else if (state.mode === 'licht') lightTask(b);
    else if (state.mode === 'sammeln') {
      for (var ci = 0; ci < state.coins.length; ci++) {
        var co = state.coins[ci];
        if (reached(b, co) && addPoints(b, 1)) { flash(co.x, co.y, b.color); ding(); state.coins[ci] = newCoin(); break; }
      }
    } else if (state.mode === 'aufschiessen') {
      var am = m.marks[b.next % m.marks.length], ad = dist(b, am), sp = Math.abs(b.v);
      var hit = b.markHits && b.markHits.filter(function (h) { return h.m === am; })[0], slow = 0.2 * T.V0; // angestoßen, mit welcher Fahrt
      // Die Boje ist jetzt fest (17.12.2026): Es zählt, wer mit höchstens 1/5 der Höchstfahrt auf einen halben Meter
      // herankommt. Wer sie mit mehr Fahrt rammt, braucht einen neuen Anlauf.
      if (b.tooFast) { b.status = 'Zu schnell! Neuer Anlauf'; if (ad > 150) b.tooFast = false; }
      else {
        b.status = ad < 170 ? (sp < slow ? 'Langsam genug' : 'Noch zu schnell') : 'Zur Boje ' + am.l;
        if (hit && hit.v >= slow * 1.4) { b.tooFast = true; flash(am.x, am.y, '#ff5252'); buzz(b, [50]); }
        else if ((ad < 44 * BS || gapTo(b, am) < 14) && sp < slow) { if (addPoints(b, 2)) { b.next = (b.next + 1) % m.marks.length; flash(am.x, am.y, b.color); ding(); } }
      }
    } else if (state.mode === 'pirat') {
      if (state.t < b.frozen) b.status = 'Gekapert!';
      else {
        b.status = '';
        b.safeT += stepDt;
        if (b.safeT >= 10) { b.safeT -= 10; addPoints(b, 1); flash(b.x, b.y, b.color); }
      }
    } else if (state.mode === 'folgen' && !b.leader) {
      var L = state.boats.get('leader'), near = false;
      if (L) {
        near = dist(b, L) < 95;
        for (var i = Math.max(0, L.track.length - 100); i < L.track.length && !near; i += 2) {
          var dx = b.x - L.track[i], dy = b.y - L.track[i + 1];
          if (dx * dx + dy * dy < 3600) near = true;
        }
      }
      b.status = near ? 'Im Kielwasser' : 'Zum Lotsen';
      if (near) { b.followT += stepDt; if (b.followT >= 5) { b.followT -= 5; addPoints(b, 1); flash(b.x, b.y, b.color); } }
    } else if (isRace()) {
      var r = state.race, inLine = b.x > LINE.x1 && b.x < LINE.x2;
      if (r.phase === 'idle') b.status = 'Warten auf Start';
      else if (r.phase === 'count') b.status = b.y < LINE.y ? 'Über der Linie!' : 'Gleich geht es los';
      else if (b.finish != null) b.status = b.rank + '.  ' + fmtTime(b.finish);
      else if (r.phase === 'racing') {
        if (b.ocs) {
          b.status = 'Frühstart! Zurück';
          if (b.y > LINE.y + 12) b.ocs = false;
        } else if (b.leg === 0) {
          b.status = b.y < LINE.y - 20 ? 'Zurück! Zwischen den Bojen starten' : 'Über die Startlinie';
          if (inLine && b.prevY >= LINE.y && b.y < LINE.y) { b.leg = 1; beep(660, 0.1, 0.06); }
        } else if (state.mode === 'dreieck') {
          triTask(b, r);
        } else if (b.leg === 1) {
          b.status = dist(b, m.marks[0]) < 130 ? 'Luvtonne an Backbord!' : 'Zur Luvtonne (an Backbord)';
          if (rounded(b, m.marks[0], 1)) { b.leg = 2; flash(m.marks[0].x, m.marks[0].y, b.color); ding(); }
        } else if (b.leg === 2) {
          b.status = 'Zurück ins Ziel';
          if (inLine && b.prevY < LINE.y && b.y >= LINE.y && penaltyFirst(b)) {
            b.finish = r.t; r.results.push({ name: b.name, color: b.color, time: r.t });
            b.rank = r.results.length; addPoints(b, 2); ding();
          }
        }
      }
    }
    b.prevY = b.y; b.prevX = b.x;
  }
  // Strafkringel (28.11.2026, Trainer: „ein Kringel ist erst eine Wende oder Halse, direkt gefolgt von dem anderen“;
  // vorher zählte eine Drehung um 360°, das ging bei Schlangenlinien und Hin-und-her-Drehen nicht immer richtig):
  // fertig, wenn das Boot durch den Wind (Wende) und durch die Windrichtung von hinten (Halse) gedreht hat, in derselben
  // Drehrichtung und höchstens PEN_GAP Sekunden nacheinander. Dreht es zurück oder dauert es zu lange, zählt nur
  // das letzte Manöver als Anfang.
  var PEN_GAP = 15;
  function penaltyTurn(b, dt) {
    var P = b.pen || (b.pen = { first: '', dir: 0, t: 0 });
    var w = state.wind.dir, r0 = wrap(b.lastHdg - w), r1 = wrap(b.hdg - w), ev = '';
    if (r0 * r1 < 0) {
      if (Math.abs(r0) < Math.PI / 2 && Math.abs(r1) < Math.PI / 2) ev = 'wende';
      else if (Math.abs(r0) > Math.PI / 2 && Math.abs(r1) > Math.PI / 2) ev = 'halse';
    }
    P.t += dt;
    if (P.first && P.t > PEN_GAP) P.first = '';
    if (!ev) return;
    var dir = wrap(b.hdg - b.lastHdg) > 0 ? 1 : -1;
    if (P.first && P.first !== ev && P.dir === dir) {
      b.penalty = false; b.pen = null; ding(); buzz(b, [35]);
      state.notes.push({ x: b.x, y: b.y - 50, t: 0, txt: b.name + ': Kringel fertig', c: '#7be0a2' });
      return;
    }
    P.first = ev; P.dir = dir; P.t = 0;
  }
  function penaltyText(b) {
    var f = b.pen && b.pen.first;
    return f === 'wende' ? 'Kringel: jetzt die Halse' : f === 'halse' ? 'Kringel: jetzt die Wende' : 'Kringel: Wende und Halse';
  }
  // 27.11.2026 (Trainer: „wenn man mit Strafkringel durchs Ziel fährt, kriegt man Punkte – man muss vorher kringeln“):
  // mit offenem Strafkringel zählt der Zieldurchgang nicht. Erst kringeln, dann noch einmal durchs Ziel (WR 44.2).
  function penaltyFirst(b) {
    if (!b.penalty) return true;
    state.notes.push({ x: b.x, y: b.y - 50, t: 0, txt: b.name + ': erst kringeln, dann durchs Ziel' });
    buzz(b, [60, 60, 60]);
    return false;
  }
  // Eine Tonne gilt erst als gerundet, wenn das Boot außen herum gefahren ist. Geprüft wird, ob es den Strahl von der
  // Tonne nach außen (mk.ox/oy) kreuzt. sg: 1 = links herum (Tonne an Backbord), -1 = rechts herum, 0 = egal.
  function rounded(b, mk, sg) {
    var dx = b.x - mk.x, dy = b.y - mk.y, px = b.prevX - mk.x, py = b.prevY - mk.y;
    var s1 = mk.ox * py - mk.oy * px, s2 = mk.ox * dy - mk.oy * dx, along = mk.ox * dx + mk.oy * dy;
    var l = s1 > 0 && s2 <= 0, r = s1 < 0 && s2 >= 0;
    return (sg > 0 ? l : sg < 0 ? r : l || r) && along > 10 && along < 330;
  }
  function triTask(b, r) {
    var k = b.leg - 1;
    if (k < TRI.length && TRI[k].gate) { gateTask(b, TRI[k]); return; }
    if (k < TRI.length) {
      var mk = TRI[k], port = mk.side === 'bb';
      var lap = TRI.indexOf(mk) !== k ? ' (2. Runde)' : '';
      b.status = (/^[0-9]/.test(mk.l) ? 'Tonne ' : '') + mk.l + lap + ': an ' + (port ? 'Backbord' : 'Steuerbord');
      if (rounded(b, mk, port ? 1 : -1)) { b.leg++; flash(mk.x, mk.y, b.color); ding(); buzz(b, [35]); }
    } else {
      b.status = 'Ins Ziel';
      var through = FIN.up ? b.prevY >= FIN.y && b.y < FIN.y : b.prevY < FIN.y && b.y >= FIN.y;
      if (b.x > FIN.x1 && b.x < FIN.x2 && through && penaltyFirst(b)) {
        b.finish = r.t; r.results.push({ name: b.name, color: b.color, time: r.t });
        b.rank = r.results.length; addPoints(b, 4); ding();
      }
    }
  }
  // Leetor: zwischen den beiden Tonnen von oben durchfahren, dann um eine der beiden herum wieder nach oben
  // (die linke Tonne an Steuerbord, die rechte an Backbord lassen). Zurück durchs Tor nach oben zählt nicht.
  // 28.11.2026 (Trainer: „der Kurs mit dem Leetor hat manchmal das Leetor nicht gezählt“): Vorher wurde „durchs Tor“
  // wieder gelöscht, sobald das Boot zwischen den Tonnen nach oben über die Torlinie kam – z. B. bei einem Strafkringel
  // im Tor oder einer Wende direkt hinter dem Tor. Jetzt bleibt „durchs Tor“ stehen. Gezählt wird, wenn das Boot danach
  // unterhalb der Torlinie außen an einer Tonne vorbei ist (gOut) und dann außerhalb des Tors wieder nach oben über
  // die Torlinie fährt. Von unten zurück zwischen den Tonnen durch zählt weiterhin nicht als Runden.
  function gateTask(b, g) {
    var gy = (g.a.y + g.b.y) / 2, inside = b.x > g.a.x && b.x < g.b.x, outside = b.x < g.a.x || b.x > g.b.x;
    if (b.gLeg !== b.leg) { b.gLeg = b.leg; b.gDown = false; b.gOut = false; b.gwp = 0; }
    if (inside && b.prevY < gy && b.y >= gy) b.gDown = true;
    if (b.gDown && b.y >= gy && outside) b.gOut = true;
    var lap = TRI.indexOf(g) !== b.leg - 1 ? ' (2. Runde)' : '';
    b.status = b.gDown ? 'Leetor: um eine Tonne herum' : 'Durchs Leetor' + lap;
    if (b.gDown && b.gOut && outside && b.prevY >= gy && b.y < gy) {
      b.leg++; var mk = b.x < g.a.x ? g.a : g.b; flash(mk.x, mk.y, b.color); ding(); buzz(b, [35]);
    }
  }
  function gateGoal(b, g) {
    var gy = (g.a.y + g.b.y) / 2, cx = (g.a.x + g.b.x) / 2;
    if (b.gLeg !== b.leg) { b.gLeg = b.leg; b.gDown = false; b.gOut = false; b.gwp = 0; }
    if (!b.gDown) { // erst oberhalb des Tors sein, dann von oben zwischen den Tonnen durch
      if (b.y < gy - 60) b.gAbove = true; else if (b.y > gy + 40) b.gAbove = false;
      return b.gAbove ? { x: cx, y: gy + 80 } : { x: cx, y: gy - 130 };
    }
    var e = b.botSkill >= 0 ? 1 : -1, m = e > 0 ? g.b : g.a; // rechte Tonne links herum oder linke Tonne rechts herum
    var wps = [{ x: m.x + e * 20, y: gy + 85 }, { x: m.x + e * 80, y: gy + 10 }, { x: m.x + e * 80, y: gy - 90 }];
    if (b.gwp < 2 && dist(b, wps[b.gwp]) < 45) b.gwp++;
    return wps[b.gwp];
  }
  // Ziel für Computer-Boote (18.12.2026): durch die Linie, dir = 1 nach unten, -1 nach oben. Kommt ein Boot an der Linie vorbei oder
  // mit offenem Kringel hindurch, muss es zurück auf die andere Seite und noch einmal durch. Vorher kreiste es hinter
  // der Linie und die Regatta wurde nie fertig (2 von 150).
  function finishGoal(b, x, y, dir, past) {
    var d = (b.y - y) * dir; // > 0: schon hinter der Linie
    if (b.finLeg !== b.leg) { b.finLeg = b.leg; b.finBack = false; }
    if (d > 30) b.finBack = true; else if (d < -50) b.finBack = false;
    return { x: x, y: b.finBack ? y - dir * 110 : y + dir * past };
  }
  function triGoal(b) {
    var k = b.leg - 1;
    if (k >= TRI.length) return finishGoal(b, (FIN.x1 + FIN.x2) / 2, FIN.y, FIN.up ? -1 : 1, FIN.up ? 50 : 60);
    if (TRI[k].gate) return gateGoal(b, TRI[k]);
    return roundGoal(b, TRI[k], TRI[k].side === 'bb' ? 1 : -1, b.leg);
  }
  // Wegpunkte außen um eine Tonne herum. sg wie bei rounded(); 0 = auf der Seite herum, auf der das Boot schon ist
  function roundGoal(b, mk, sg, key) {
    if (b.wpLeg !== key) { b.wpLeg = key; b.wp = 0; b.wpS = sg || (mk.ox * (b.y - mk.y) - mk.oy * (b.x - mk.x) >= 0 ? 1 : -1); }
    sg = b.wpS;
    var R = 64 + HULL.hl; // Opti 76, ILCA 85
    function pt(a) { var c = Math.cos(a), s = Math.sin(a); return { x: mk.x + (mk.ox * c - mk.oy * s) * R, y: mk.y + (mk.ox * s + mk.oy * c) * R }; }
    var pin = pt(sg * 60 * D), post = pt(-sg * 60 * D), pre = pt(sg * 130 * D);
    if (b.wp === 0 && dist(b, pin) < 45) b.wp = 1;
    // am zweiten Punkt angekommen, aber noch nicht gerundet: neuer Anlauf, und zwar von der richtigen Seite
    // (erst zum Punkt vor der Tonne, dann wieder herum), sonst kreist das Boot falsch herum um die Tonne
    else if (b.wp === 1 && dist(b, post) < 45) b.wp = 2;
    else if (b.wp === 2 && dist(b, pre) < 50) b.wp = 0;
    return b.wp === 1 ? post : b.wp === 2 ? pre : pin;
  }
  // Winddreher (27.11.2026, Wunsch Trainer: vorher pendelte es alle 20-50 s doll hin und her, bis ±17°):
  // jetzt langsam und zufällig. Meist wandert der Wind nur um etwa ±5° (Zufallsweg, der zur Mitte zurückzieht),
  // ab und zu kommt ein größerer Dreher (8-15° zu einer Seite), der 30-70 s bleibt. Höchstens 15°, und er dreht
  // höchstens 0,5°/s.
  var WSH = { tau: 90, sig: 3 * D, max: 15 * D, rate: 0.5 * D, follow: 6 };
  function gauss() { var u = 1 - Math.random(), v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function windShiftStep(dt) {
    var S = state.ws || (state.ws = { base: 0, big: 0, bigT: 0, bigNext: 60 + Math.random() * 90 });
    var on = state.autoShift && state.mode !== 'ausweichen';
    if (on) {
      S.base += -S.base / WSH.tau * dt + WSH.sig * Math.sqrt(2 * dt / WSH.tau) * gauss();
      S.base = clamp(S.base, -10 * D, 10 * D);
      // seit 20.12.2026 kommt der große Dreher (und auch das Zurückdrehen) als Front übers Wasser, siehe sendFront
      if (state.fronts.length) { /* erst die laufende Front abwarten */ }
      else if (S.bigT > 0) { S.bigT -= dt; if (S.bigT <= 0) sendFront(-S.big); }
      else if ((S.bigNext -= dt) <= 0) {
        var big = (Math.random() < 0.5 ? -1 : 1) * (8 + Math.random() * 7) * D;
        big = clamp(big, -WSH.max - S.base, WSH.max - S.base); // zusammen höchstens 15°
        sendFront(big - S.big); S.bigT = 30 + Math.random() * 40;
        S.bigNext = 90 + Math.random() * 120; // Pause bis zum nächsten großen Dreher (nach dessen Ende)
      }
    } else { S.base = 0; S.big = 0; S.bigT = 0; state.fronts.length = 0; }
    var target = clamp(S.base + S.big, -WSH.max, WSH.max);
    var lim = (on ? WSH.rate : 2 * D) * dt; // ausgeschaltet geht er zügiger zurück
    state.shift += clamp((target - state.shift) * Math.min(1, dt / WSH.follow), -lim, lim);
  }
  // Regatta-Start: mit Winddrehern hat der Wind gleich einen gewissen Winkel (ein Ende der Linie ist besser)
  function startShift() {
    if (!state.autoShift) return;
    var S = state.ws || (state.ws = { base: 0, big: 0, bigT: 0, bigNext: 60 });
    S.base = (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 6) * D; S.big = 0; S.bigT = 0; S.bigNext = 60 + Math.random() * 90;
    state.shift = S.base; state.fronts.length = 0;
  }
  function startRace() {
    if (!isRace()) return;
    startShift();
    state.boats.forEach(function (b) { b.leg = 0; b.ocs = false; b.finish = null; b.rank = 0; b.gLeg = -1; b.wpLeg = -1; b.finLeg = -1; });
    state.race = { phase: 'count', t: 30, lastBeep: 99, results: [] };
    state.paused = false;
    beep(520, 0.5, 0.12);
    syncPanel();
  }
  function updateRace(dt) {
    var r = state.race;
    if (r.phase === 'count') {
      r.t -= dt;
      var sec = Math.ceil(r.t);
      if (sec !== r.lastBeep && (sec === 20 || sec === 10 || (sec <= 5 && sec >= 1))) { beep(520, 0.15, 0.1); }
      r.lastBeep = sec;
      if (r.t <= 0) {
        r.phase = 'racing'; r.t = 0;
        beep(390, 1.0, 0.16);
        state.boats.forEach(function (b) { b.ocs = b.y < LINE.y; if (b.ocs) buzz(b, [40, 70, 40]); });
      }
    } else if (r.phase === 'racing') {
      r.t += dt;
      var open = 0;
      state.boats.forEach(function (b) { if (b.connected && b.finish == null) open++; });
      if (!open && r.results.length) r.phase = 'done';
    }
  }

  // ------------------------------------------------------------------ Simulation
  var stepDt = 1 / 60; // Länge des laufenden Schritts, für Zähler in Funktionen ohne dt
  function step(dt) {
    stepDt = dt;
    state.t += dt;

    windShiftStep(dt);
    state.wind.dir = wrap(state.wind.base + state.shift);
    var wx = -Math.sin(state.wind.dir), wy = Math.cos(state.wind.dir);

    // Böen ziehen mit dem Wind
    if (state.autoGusts) {
      state.nextGust -= dt;
      if (state.nextGust <= 0) { sendGust(); state.nextGust = 16 + Math.random() * 16; } // seit 28.11. seltener, dafür größer
    }
    for (var gi = state.gusts.length - 1; gi >= 0; gi--) {
      var g = state.gusts[gi];
      g.x += wx * 55 * dt; g.y += wy * 55 * dt; g.life += dt;
      if (g.life > (g.end || 60)) state.gusts.splice(gi, 1);
    }
    // Winddreher-Front: zieht übers Feld; ist sie ganz durch, gilt der Dreher überall
    for (var fi = state.fronts.length - 1; fi >= 0; fi--) {
      var F = state.fronts[fi];
      F.d += FRONT.v * dt;
      if (F.d > frontHalf(F) + FRONT.band + F.max) {
        var WS = state.ws; if (WS) WS.big += F.turn;
        state.shift += F.turn; state.wind.dir = wrap(state.wind.base + state.shift);
        state.fronts.splice(fi, 1);
      }
    }

    if (state.mode === 'ballon') updateCover();
    if (dirtyOn()) updateDirtyAir();
    else if (state.dirtyAir) state.boats.forEach(function (b) { b.airLoss = 0; b.airBy = null; }); // z. B. beim Ausweichen
    var enc = state.mode === 'ausweichen', E = state.enc;
    if (enc) updateEnc(dt);
    E = state.enc;

    var list = Array.from(state.boats.values());
    list.forEach(function (b) {
      // getrennte Boote bleiben eine Weile stehen (Fernbedienungen länger, die werden auch mal kurz umgesteckt)
      if (!b.connected && b.goneAt != null && state.t - b.goneAt > (b.remote ? 90 : 20)) { removeBoat(b.id); return; }
      if (b.kind === 'kb') {
        var tg = (keys.ArrowRight ? -1 : 0) + (keys.ArrowLeft ? 1 : 0);
        b.inR += clamp(tg - b.inR, -6 * dt, 6 * dt);
        b.inS = clamp(b.inS + ((keys.ArrowUp ? 1 : 0) - (keys.ArrowDown ? 1 : 0)) * 0.6 * dt, 0, 1);
      } else if (b.kind === 'bot') {
        b.noScull = true; // Computer-Boote wricken nicht (ihr Ruder springt, das wäre sonst ungewolltes Wricken)
        botSteer(b, dt); botHandicap(b, dt);
        if (b.v < -1) b.inR = -b.inR; // rückwärts andersherum steuern
        if (b.trim.state === 'bylee') b.inS = Math.max(0, b.sheet - 0.25); // Halse: kurz an der Schot ziehen
      }
      // Fernbedienung: Pinne geht bis 80° (Anschlag = ±1 nach der Kalibrierung), im Spiel ist 1 = 45° = volle
      // Ruderwirkung; darüber bremst das Ruder. Handys und Computer-Boote bleiben bei höchstens 45°.
      var rm = b.remote ? T.rudderMax : 1;
      if (b.remote && !b.rq) {
        // Fernbedienung mit altem Empfänger (ohne Zeitstempel): ganz kurz nachführen (Zeitkonstante 15 ms)
        var kf = 1 - Math.exp(-dt / 0.015);
        b.rudder += (b.inR * rm - b.rudder) * kf; b.sheet += (b.inS - b.sheet) * kf;
      } else { b.rudder = b.inR * rm; b.sheet = b.inS; } // Fernbedienung mit Zeitstempeln: remotePlay() hat schon geglättet

      if (enc) {
        // nur das Paar fährt, und nur während der Begegnung; die Schot trimmt hier von selbst
        if (b.parked || (E.phase !== 'auto' && E.phase !== 'live')) { b.trim.speed = 0; return; }
        if (E.phase === 'auto') b.rudder = 0;
        b.sheet = optSheet(b);
      }

      if (state.t < b.frozen) { b.v = 0; b.trim.speed = 0; updateTask(b); return; } // vom Piraten gekapert

      var gust = gustAt(b.x, b.y), shade = state.mode === 'ballon' && b.coveredBy ? 0.75 : dirtyOn() ? 1 - (b.airLoss || 0) : 1; // abgedeckt: weniger Wind
      Sim.stepBoat(b, { dir: windDirAt(b.x, b.y), speed: state.wind.speed * (1 + 0.4 * gust) * shade, gust: gust }, dt);

      // Strafkringel mitzählen
      if (b.penalty) {
        b.turnAcc += wrap(b.hdg - b.lastHdg);
        // Computer-Boote drehen wie bisher einen vollen Kreis (der enthält immer Wende und Halse); mit der neuen
        // Zählung landeten sie danach öfter wieder an der Tonne und blieben im Test zweimal von acht Regatten hängen
        if (b.kind === 'bot') { if (Math.abs(b.turnAcc) > 2 * Math.PI * 0.97) { b.penalty = false; ding(); } }
        else penaltyTurn(b, dt);
      } else b.pen = null;
      b.lastHdg = b.hdg;

      // Hafen: Mole und Stege
      if (state.mode === 'hafen') {
        for (var oi = 0; oi < OBST.length; oi++) {
          var ob = OBST[oi], qx = clamp(b.x, ob.x, ob.x + ob.w), qy = clamp(b.y, ob.y, ob.y + ob.h);
          var ex = b.x - qx, ey = b.y - qy, ed = Math.sqrt(ex * ex + ey * ey);
          if (ed < 18 * CD) {
            if (ed < 0.01) { ex = b.x < ob.x + ob.w / 2 ? -1 : 1; ey = 0; ed = 1; }
            b.x = qx + (ex / ed) * 18 * CD; b.y = qy + (ey / ed) * 18 * CD;
            if (state.t > b.bumpCd) { b.bumpCd = state.t + 1; b.v *= 0.3; flash(qx, qy, '#ff5252'); buzz(b, [50]); }
            else b.v *= Math.pow(0.2, dt);
          }
        }
      }
      // Spielfeldrand
      var mrg = 28;
      if (b.x < mrg || b.x > W.w - mrg || b.y < mrg || b.y > W.h - mrg) {
        var nx = b.x < mrg ? -1 : b.x > W.w - mrg ? 1 : 0, ny = b.y < mrg ? -1 : b.y > W.h - mrg ? 1 : 0;
        b.x = clamp(b.x, mrg, W.w - mrg); b.y = clamp(b.y, mrg, W.h - mrg);
        // am Rand nur festhalten, nicht abbremsen: ohne Fahrt wirkt das Ruder nicht, man käme nicht mehr weg
      }
      // Kursspur
      b.trackT -= dt;
      if (b.trackT <= 0) {
        b.trackT = 0.2;
        b.track.push(b.x, b.y);
        if (b.track.length > 6000) { b.track.splice(0, 2); b.trackCut = (b.trackCut || 0) + 2; }
      }
      b.markHits = bumpMarks(b, dt);
      checkMarkTouch(b);
      updateTask(b);
    });

    // Boote schieben sich sanft auseinander
    if (!enc) {
      for (var i = 0; i < list.length; i++) {
        for (var j = i + 1; j < list.length; j++) {
          var a = list[i], c = list[j], dx = c.x - a.x, dy = c.y - a.y, d = Math.sqrt(dx * dx + dy * dy), min = 40 * CD;
          if (isRace() && (a.finish != null || c.finish != null)) continue; // Boote im Ziel sind ausgeblendet
          if (d < min && d > 0.01) {
            var push = (min - d) / 2;
            a.x -= (dx / d) * push; a.y -= (dy / d) * push;
            c.x += (dx / d) * push; c.y += (dy / d) * push;
            a.v *= Math.pow(0.85, dt); c.v *= Math.pow(0.85, dt);
            // Strafkringel nach KVR: das ausweichpflichtige Boot muss drehen
            // einzige Art von Strafkringel: nach KVR, in allen Übungen. Beim Fangen zählt das Abschlagen nicht als Kollision.
            var tag = state.mode === 'fangen' && a.hunter !== c.hunter;
            if (state.penalties && !tag && !a.leader && !c.leader && state.t > a.hitCd && state.t > c.hitCd) {
              if (Math.max(Math.abs(a.v), Math.abs(c.v)) > 8) {
                var k = kvr(a, c), guilty = k.give;
                if (!guilty.penalty) {
                  guilty.penalty = true; guilty.turnAcc = 0; guilty.penRule = k.rule;
                  flash(guilty.x, guilty.y, '#ff5252'); buzz(guilty, [40, 70, 40]);
                  state.notes.push({ x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 - 50, t: 0, txt: guilty.name + ': ' + k.short });
                }
              }
              a.hitCd = c.hitCd = state.t + 3;
            }
          }
        }
      }
    }
    if (isRace()) updateRace(dt);
    if (state.mode === 'fangen') updateFangen();
    if (state.mode === 'ballon') updateBallon(dt);
    if (state.mode === 'pirat') updatePirat(dt);
    if (state.mode === 'malen') artTick();
    if (state.mode === 'licht') lightTick();

    for (var s = 0; s < streaks.length; s++) {
      var k = streaks[s], sp = 30 + state.wind.speed * 5, kd = windDirAt(k.x, k.y);
      k.x += -Math.sin(kd) * sp * dt; k.y += Math.cos(kd) * sp * dt;
      if (k.x < 0) k.x += W.w; else if (k.x > W.w) k.x -= W.w;
      if (k.y < 0) k.y += W.h; else if (k.y > W.h) k.y -= W.h;
    }
    for (var ni = state.notes.length - 1; ni >= 0; ni--) { state.notes[ni].t += dt; if (state.notes[ni].t > 3.5) state.notes.splice(ni, 1); }
    for (var f = state.flashes.length - 1; f >= 0; f--) {
      state.flashes[f].t += dt;
      if (state.flashes[f].t > 0.7) state.flashes.splice(f, 1);
    }

    updateCritters(dt);

    // Aufzeichnung für die Wiederholung
    recT -= dt;
    if (recT <= 0) {
      recT = 0.1;
      var snap = { w: state.wind.dir, b: [] };
      state.boats.forEach(function (b) {
        snap.b.push([b.id, b.x, b.y, b.hdg, b.boom, b.rudder, b.trim.state, b.trim.eff, b.color, b.name, b.parked ? 1 : 0]);
      });
      rec.push(snap);
      if (rec.length > 600) rec.shift();
    }
  }

  // ------------------------------------------------------------------ Tiere (nur fürs Auge)
  var critters = [], nextCritter = 6;
  function updateCritters(dt) {
    nextCritter -= dt;
    if (nextCritter <= 0) {
      nextCritter = 6 + Math.random() * 10;
      var x, y, ok, tries = 0;
      do {
        x = 90 + Math.random() * (W.w - 180); y = 90 + Math.random() * (W.h - 200); ok = true;
        state.boats.forEach(function (b) { if (dist(b, { x: x, y: y }) < 110) ok = false; });
        MODES[state.mode].marks.forEach(function (m) { if (dist(m, { x: x, y: y }) < 70) ok = false; });
        if (state.mode === 'hafen') OBST.forEach(function (o) { if (x > o.x - 45 && x < o.x + o.w + 45 && y > o.y - 45 && y < o.y + o.h + 45) ok = false; });
      } while (!ok && ++tries < 8);
      if (ok) {
        var fish = Math.random() < 0.6;
        critters.push({ k: fish ? 'fish' : 'seal', x: x, y: y, t: 0, dir: Math.random() * 6.283, life: fish ? 1.5 : 6 });
      }
    }
    for (var i = critters.length - 1; i >= 0; i--) { critters[i].t += dt; if (critters[i].t > critters[i].life) critters.splice(i, 1); }
    // Easter Egg (27.11.2026, Idee Trainer): wer die Robbe überfährt, fährt eine Minute lang selbst als Robbe.
    // Nur zum Spaß: an der Physik ändert sich nichts.
    critters.forEach(function (c) {
      if (c.k !== 'seal' || c.hit) return;
      var up = clamp(c.t / 0.6, 0, 1) * clamp((c.life - c.t) / 0.7, 0, 1);
      if (up < 0.5) return;
      state.boats.forEach(function (b) {
        if (c.hit || b.parked || !b.connected || b.pirate || dist(b, c) > 24 * BS + 12) return;
        c.hit = true; c.t = Math.max(c.t, c.life - 0.3); // die Robbe taucht weg …
        b.sealT = 60; flash(b.x, b.y, '#8b9398'); // … und das Boot wird zur Robbe
        state.notes.push({ x: b.x, y: b.y - 50, t: 0, txt: b.name + ' ist jetzt eine Robbe!', c: '#7be0a2' });
        buzz(b, [30, 40, 30, 40, 30]);
      });
    });
    state.boats.forEach(function (b) {
      if (!(b.sealT > 0)) return;
      b.sealT -= dt;
      if (b.sealT <= 0) { b.sealT = 0; state.notes.push({ x: b.x, y: b.y - 50, t: 0, txt: b.name + ' ist wieder ein ' + HULL.n, c: '#cfe3f7' }); }
    });
  }
  // Abwinde zeichnen: weiche Fahne vom Segel in Richtung des scheinbaren Windes, innen dunkler, nach hinten blasser
  function drawDirtyAir() {
    var L = AIR.len * BL;
    players().filter(coverActive).forEach(function (a) {
      var s = airSource(a);
      ctx.save(); ctx.translate(s.x + s.ax * L / 2, s.y + s.ay * L / 2); ctx.rotate(Math.atan2(s.ay, s.ax)); // Fahne zeigt hier nach +x
      still('abwind' + BL, 0, 0, L / 2 + 2, false, function () {
        [[1, 0.06], [0.55, 0.07]].forEach(function (q) {
          var w0 = AIR.w0 * BL * q[0], w1 = (AIR.w0 * BL + L * Math.tan(AIR.spread)) * q[0];
          // hell wie glattes Wasser im Windloch (28.11.2026, Trainer: Böen sind dunkel, Abwinde sollen sich davon abheben)
          var g = ctx.createLinearGradient(-L / 2, 0, L / 2, 0);
          g.addColorStop(0, 'rgba(215,236,255,0)'); g.addColorStop(0.1, 'rgba(215,236,255,' + q[1] + ')');
          g.addColorStop(0.45, 'rgba(215,236,255,' + (q[1] * 0.6) + ')'); g.addColorStop(1, 'rgba(215,236,255,0)');
          ctx.fillStyle = g; ctx.beginPath();
          ctx.moveTo(-L / 2, w0); ctx.lineTo(L / 2, w1); ctx.lineTo(L / 2, -w1); ctx.lineTo(-L / 2, -w0); ctx.closePath(); ctx.fill();
        });
      });
      ctx.restore();
    });
  }
  // Boot als Robbe von oben (Bug zeigt nach -y), mit einem Halstuch in der Bootsfarbe
  function drawSealBoat(b) {
    var sw = Math.sin(state.t * 7) * 0.45 * clamp(Math.abs(b.v) / 30, 0.3, 1);
    ctx.fillStyle = '#5d6469'; ctx.strokeStyle = '#2f3437'; ctx.lineWidth = 1.6;
    [-1, 1].forEach(function (s) { // Hinterflossen
      ctx.save(); ctx.translate(s * 3, 20); ctx.rotate(s * (0.35 + sw * 0.5));
      ctx.beginPath(); ctx.ellipse(0, 6, 4, 8, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
    });
    [-1, 1].forEach(function (s) { // Vorderflossen
      ctx.save(); ctx.translate(s * 8, -5); ctx.rotate(s * (0.9 + sw));
      ctx.beginPath(); ctx.ellipse(0, 6, 3, 7.5, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
    });
    ctx.beginPath(); ctx.ellipse(0, 3, 10, 19, 0, 0, 7); ctx.fill(); ctx.stroke(); // Körper
    ctx.fillStyle = '#7a8287'; // Flecken
    [[-4, 4, 2.2], [3, 9, 1.8], [-2, 14, 1.5], [4, -1, 1.6]].forEach(function (p) { ctx.beginPath(); ctx.arc(p[0], p[1], p[2], 0, 7); ctx.fill(); });
    ctx.fillStyle = '#5d6469'; ctx.beginPath(); ctx.arc(0, -18, 8, 0, 7); ctx.fill(); ctx.stroke(); // Kopf
    ctx.strokeStyle = b.color; ctx.lineWidth = 3.6; // Halstuch
    ctx.beginPath(); ctx.ellipse(0, -11, 8.5, 3, 0, 0, Math.PI); ctx.stroke();
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(-3.3, -21, 1.6, 0, 7); ctx.arc(3.3, -21, 1.6, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-3.7, -21.5, 0.6, 0, 7); ctx.arc(2.9, -21.5, 0.6, 0, 7); ctx.fill();
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.ellipse(0, -25, 1.8, 1.2, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(230,235,238,.85)'; ctx.lineWidth = 0.7; ctx.beginPath();
    ctx.moveTo(-2, -24.5); ctx.lineTo(-9, -27); ctx.moveTo(-2, -23.5); ctx.lineTo(-9, -23);
    ctx.moveTo(2, -24.5); ctx.lineTo(9, -27); ctx.moveTo(2, -23.5); ctx.lineTo(9, -23); ctx.stroke();
  }
  function ring(x, y, r, a) {
    if (a <= 0) return;
    ctx.strokeStyle = 'rgba(255,255,255,' + a.toFixed(2) + ')'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.8, 0, 0, 7); ctx.stroke();
  }
  function drawCritters() { critters.forEach(function (c, i) { cellPut('tier' + i, function () { drawCritter(c); }); }); }
  function drawCritter(c) {
      if (c.k === 'fish') {
        // Sprung: kurzer Bogen, in der Mitte am höchsten (größer gezeichnet, Schatten wandert weg)
        var J = 0.9, p = clamp(c.t / J, 0, 1), dx = Math.cos(c.dir), dy = Math.sin(c.dir), L = 70;
        var sx = c.x - dx * L / 2, sy = c.y - dy * L / 2, ex = c.x + dx * L / 2, ey = c.y + dy * L / 2;
        ring(sx, sy, 6 + c.t * 26, 0.55 - c.t * 0.55);
        if (c.t > J) ring(ex, ey, 6 + (c.t - J) * 30, 0.6 - (c.t - J));
        if (c.t <= J) {
          var h = Math.sin(Math.PI * p), fx = sx + (ex - sx) * p, fy = sy + (ey - sy) * p;
          ctx.fillStyle = 'rgba(5,30,60,.25)';
          ctx.beginPath(); ctx.ellipse(fx + 5 * h, fy + 9 * h, 11, 4.5, c.dir, 0, 7); ctx.fill();
          ctx.save(); ctx.translate(fx, fy - 6 * h); ctx.rotate(c.dir + (0.5 - p) * 0.9); ctx.scale(1 + 0.7 * h, 1 + 0.7 * h);
          ctx.fillStyle = '#b0bec5'; ctx.strokeStyle = '#37474f'; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(-16, -6); ctx.lineTo(-15, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.ellipse(0, 0, 11, 5, 0, 0, 7); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#eceff1'; ctx.beginPath(); ctx.ellipse(1, 1.8, 8, 2.4, 0, 0, 7); ctx.fill();
          ctx.fillStyle = '#263238'; ctx.beginPath(); ctx.arc(6.5, -1, 1.3, 0, 7); ctx.fill();
          ctx.restore();
        }
      } else {
        // Robbe: taucht auf, schaut zum nächsten Boot, taucht wieder ab
        var up = clamp(c.t / 0.6, 0, 1) * clamp((c.life - c.t) / 0.7, 0, 1);
        var ph = (c.t * 0.8) % 1;
        ring(c.x, c.y + 4, 16 + ph * 22, 0.4 * (1 - ph) * up);
        ring(c.x, c.y + 4, 16 + ((ph + 0.5) % 1) * 22, 0.4 * (1 - ((ph + 0.5) % 1)) * up);
        if (up <= 0.02) return;
        var near = null, nd = 1e9;
        state.boats.forEach(function (b) { var d = dist(b, c); if (d < nd) { nd = d; near = b; } });
        var lx = 0, ly = 0;
        if (near) { lx = ((near.x - c.x) / nd) * 1.6; ly = ((near.y - c.y) / nd) * 1.6; }
        ctx.save(); ctx.translate(c.x, c.y + (1 - up) * 8); ctx.scale(up, up);
        ctx.fillStyle = '#5d6469'; ctx.strokeStyle = '#2f3437'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(0, 0, 14, 13, 0, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#8b9398'; ctx.beginPath(); ctx.ellipse(0, 5, 8, 5.5, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#111'; 
        ctx.beginPath(); ctx.arc(-5 + lx, -3 + ly, 2.4, 0, 7); ctx.arc(5 + lx, -3 + ly, 2.4, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.ellipse(0, 3, 2.2, 1.5, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-5.6 + lx, -3.8 + ly, 0.8, 0, 7); ctx.arc(4.4 + lx, -3.8 + ly, 0.8, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(230,235,238,.8)'; ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(-4, 5); ctx.lineTo(-13, 3.5); ctx.moveTo(-4, 6.5); ctx.lineTo(-13, 8);
        ctx.moveTo(4, 5); ctx.lineTo(13, 3.5); ctx.moveTo(4, 6.5); ctx.lineTo(13, 8);
        ctx.stroke();
        ctx.restore();
      }
  }

  // ------------------------------------------------------------------ Zeichnen
  // Sicherheitsnetz auf dem Pi: Kommt er 6 s lang nicht auf die Bildrate des Bildschirms, zeichnet das Spiel etwas gröber (der
  // Browser vergrößert es wieder). Läuft es dann 45 s lang gut, versucht es die nächste feinere Stufe. Reicht es dort wieder
  // nicht, wartet es beim nächsten Mal doppelt so lange (höchstens 15 min), damit das Bild nicht ständig wechselt.
  var grob = { f: [1, 0.85, 0.72, 0.6], i: 0, n: 0, ab: 0, hz: 0, gut: 0, warte: 45, hoch: -1e9 };
  function grobCheck(now, fps, minDt) {
    if (!kiosk || document.hidden || !state.started) { grob.ab = now + 5000; return; }
    if (!grob.ab) grob.ab = now + 5000; // direkt nach dem Start ruckelt es immer kurz
    if (now < grob.ab) return;
    var soll = Math.min(60, grob.hz || (minDt > 0 && minDt < 25 ? 1000 / minDt : 0)); // 0 = unbekannt, dann nichts ändern
    grob.n = soll >= 45 && fps < soll * 0.88 ? grob.n + 1 : 0;
    grob.gut = soll >= 45 && fps >= soll * 0.95 ? grob.gut + 1 : 0;
    if (grob.n >= 6 && grob.i < grob.f.length - 1) {
      grob.warte = now - grob.hoch < 60000 ? Math.min(900, grob.warte * 2) : 45;
      grob.i++; grob.n = 0; grob.gut = 0; grob.ab = now + 4000; resize();
    } else if (grob.i > 0 && grob.gut >= grob.warte) { grob.i--; grob.gut = 0; grob.hoch = now; grob.ab = now + 2000; resize(); }
  }
  function resize() {
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.cw = window.innerWidth; view.ch = window.innerHeight;
    if (kiosk) view.dpr = Math.min(view.dpr, 1920 / view.cw) * grob.f[grob.i]; // 4K-Beamer: der Pi zeichnet trotzdem nur in Full HD
    canvas.width = Math.round(view.cw * view.dpr); canvas.height = Math.round(view.ch * view.dpr);
    // Windpfeil, Schriften, Listen und QR-Code haben feste Größen, gedacht für Full HD. Größere Bildschirme (18.12.2026, Trainer-
    // 4K-Fernseher): mitwachsen, sonst sind sie dort halb so groß. Kleinere bleiben, wie sie sind.
    view.u = Math.max(1, Math.min(view.cw / 1920, view.ch / 1080));
    document.documentElement.style.setProperty('--u', view.u.toFixed(3));
    atlas = null; sheet = null; boxes = {}; boxN = 0; cards.key = ''; dial = null; trace = null; // Zwischenbilder passen zur alten Größe
    view.barH = 0; // keine Leiste mehr unten: das Feld nutzt den ganzen Bildschirm
    view.s = Math.min(view.cw / W.w, (view.ch - view.barH) / W.h);
    view.ox = (view.cw - W.w * view.s) / 2;
    view.oy = (view.ch - view.barH - W.h * view.s) / 2;
  }
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); return; } // die Grafik kennt diese Form, das ist viel schneller
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  function textOutline(txt, x, y, fill) {
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(6,24,44,.85)'; ctx.lineJoin = 'round';
    ctx.strokeText(txt, x, y); ctx.fillStyle = fill || '#fff'; ctx.fillText(txt, x, y);
  }

  // ------------------------------------------------------------------ Zwischenbilder (18.12.2026)
  // Gemessen am Pi 5: Grafik 99 %, nur 35-41 Bilder/s. Grund: Enthält ein Bild auch nur eine Linie mit runden Enden oder eine
  // Kreislinie, glättet Chromium die ganze Leinwand vierfach. Rechtecke, Bilder, gerade Linien, gefüllte Kreise und Schrift
  // kosten dagegen fast nichts. Darum gilt für alles, was auf die große Leinwand kommt: keine Kurven-Linien, keine runden Enden!
  //   still()  Dinge, die immer gleich aussehen (Tonne, Pfeil, Ballon): einmal gezeichnet, dann nur noch aufgeklebt
  //   cells    Dinge, die sich ständig ändern (Boote, Tiere, Blinken): am Anfang jedes Bildes auf eine kleine gemeinsame Leinwand,
  //            danach auf den Bildpunkt genau aufgeklebt. Sie sehen deshalb genauso aus wie direkt gezeichnet.
  var atlas = null, sheet = null, cellAt = {};
  function world() { var k = view.s * view.dpr; ctx.setTransform(k, 0, 0, k, view.ox * view.dpr, view.oy * view.dpr); }
  function layer(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return { c: c, x: c.getContext('2d'), w: w, h: h, px: 0, py: 0, rowH: 0, at: {} }; }
  function place(L, n) { // nächster freier Platz n x n, zeilenweise
    if (L.px + n > L.w) { L.px = 0; L.py += L.rowH; L.rowH = 0; }
    if (n > L.w || L.py + n > L.h) return null;
    var p = { x: L.px, y: L.py, n: n }; L.px += n; L.rowH = Math.max(L.rowH, n); return p;
  }
  // zeichnet fn (in Welt-Koordinaten um 0/0, Umkreis r) an x/y. whole: auf ganze Bildpunkte setzen (für Dinge, die stehen)
  function still(key, x, y, r, whole, fn) {
    var k = view.s * view.dpr;
    if (!atlas) atlas = layer(2048, 1024);
    var a = atlas.at[key];
    if (a === undefined) {
      a = atlas.at[key] = place(atlas, 2 * Math.ceil(r * k) + 4);
      if (a) {
        var big = ctx; ctx = atlas.x;
        ctx.save(); ctx.setTransform(k, 0, 0, k, a.x + a.n / 2, a.y + a.n / 2); fn(); ctx.restore();
        ctx = big;
      }
    }
    if (!a) { ctx.save(); ctx.translate(x, y); fn(); ctx.restore(); return; }
    if (whole) { x = (Math.round(x * k + view.ox * view.dpr) - view.ox * view.dpr) / k; y = (Math.round(y * k + view.oy * view.dpr) - view.oy * view.dpr) / k; }
    ctx.drawImage(atlas.c, a.x, a.y, a.n, a.n, x - a.n / 2 / k, y - a.n / 2 / k, a.n / k, a.n / k);
  }
  function cellsDraw(jobs) { // jobs: { key, x, y, r, fn }, fn zeichnet in Welt-Koordinaten
    cellAt = {};
    if (!jobs.length) return;
    var k = view.s * view.dpr, L = { w: k > 1.3 ? 2048 : 1024, h: 4096, px: 0, py: 0, rowH: 0 };
    jobs.forEach(function (j) { var p = place(L, 2 * Math.ceil(j.r * k) + 4); if (p) { p.job = j; cellAt[j.key] = p; } });
    var need = Math.min(4096, Math.ceil((L.py + L.rowH) / 128) * 128);
    if (!sheet || sheet.w !== L.w || sheet.h < need) sheet = layer(L.w, need);
    var big = ctx; ctx = sheet.x;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, sheet.w, L.py + L.rowH);
    for (var key in cellAt) {
      var c = cellAt[key], j = c.job;
      c.dx = Math.floor(view.ox * view.dpr + j.x * k - c.n / 2); c.dy = Math.floor(view.oy * view.dpr + j.y * k - c.n / 2);
      ctx.save(); ctx.setTransform(k, 0, 0, k, c.x - c.dx + view.ox * view.dpr, c.y - c.dy + view.oy * view.dpr); j.fn(); ctx.restore();
    }
    ctx = big;
  }
  function cellPut(key, fn) { // aufkleben; hatte es keinen Platz, wie früher direkt zeichnen
    var c = cellAt[key];
    if (!c) { if (fn) { ctx.save(); fn(); ctx.restore(); } return; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(sheet.c, c.x, c.y, c.n, c.n, c.dx, c.dy, c.n, c.n);
    world();
  }
  // Fläche mit runden Ecken (große lösen sonst auch die teure Glättung aus): je Größe und Farbe einmal zeichnen
  var boxes = {}, boxN = 0;
  function box(x, y, w, h, r, fill) {
    var k = view.u * view.dpr, pw = Math.round(w * k), ph = Math.round(h * k), key = pw + '/' + ph + '/' + r + fill, b = boxes[key];
    if (pw < 1 || ph < 1) return;
    if (!b) {
      if (++boxN > 40) { boxes = {}; boxN = 1; }
      b = boxes[key] = layer(pw, ph);
      var big = ctx; ctx = b.x; ctx.fillStyle = fill; rr(0, 0, pw, ph, r * k); ctx.fill(); ctx = big;
    }
    ctx.drawImage(b.c, Math.round(x * k) / k, Math.round(y * k) / k, pw / k, ph / k);
  }
  // gestrichelte Linie aus Rechtecken; nur der Teil im Spielfeld
  function dashLine(x1, y1, x2, y2, on, off, w) {
    var dx = x2 - x1, dy = y2 - y1, L = Math.sqrt(dx * dx + dy * dy); if (!L) return;
    var t0 = 0, t1 = L; dx /= L; dy /= L;
    [[x1, dx, W.w], [y1, dy, W.h]].forEach(function (q) {
      if (Math.abs(q[1]) < 1e-6) return;
      var a = -q[0] / q[1], b = (q[2] - q[0]) / q[1]; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    });
    ctx.save(); ctx.translate(x1, y1); ctx.rotate(Math.atan2(dy, dx));
    for (var t = Math.floor(t0 / (on + off)) * (on + off); t < t1; t += on + off) ctx.fillRect(t, -w / 2, Math.min(on, t1 - t), w);
    ctx.restore();
  }

  var GUST_SHADE = { gust: 0.34, field: 0.38 }; // wie stark Böen und Windfelder das Wasser abdunkeln (0 … 1)
  // Wasser mit Böen: Die weichen Verläufe über das halbe Feld waren mehr als die Hälfte der ganzen Zeichenarbeit. Darum
  // entstehen sie auf einer kleinen Leinwand (1/5 der Breite und Höhe) und werden auf vier Streifen in Bildschirmgröße
  // vergrößert, in jedem Bild nur einer reihum. Die Böen haben keine scharfen Kanten und ziehen in vier Bildern nur etwa 4 px
  // weiter, deshalb sieht man keinen Unterschied.
  var WK = 5, WN = 4, water = { small: null, st: [], i: 0, key: '' };
  function newCanvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return { c: c, x: c.getContext('2d', { alpha: false }) }; }
  function waterStrip(i) { // Streifen i neu zeichnen (in echten Bildpunkten, mit Rand)
    var s = water.st[i], x = s.x, k = view.s * view.dpr * WK;
    x.setTransform(1, 0, 0, 1, 0, 0);
    if (view.ox > 0.5 || view.oy > 0.5) { x.fillStyle = '#12456f'; x.fillRect(0, 0, s.c.width, s.c.height); }
    x.drawImage(water.small.c, view.ox * view.dpr, view.oy * view.dpr - s.y, water.small.c.width * k, water.small.c.height * k);
  }
  function waterUpdate() {
    var key = canvas.width + 'x' + canvas.height, all = false;
    if (water.key !== key) { // erstes Mal oder andere Fenstergröße
      water.key = key; all = true; water.st = [];
      if (!water.small) water.small = newCanvas(Math.ceil(W.w / WK), Math.ceil(W.h / WK));
      for (var y = 0, h = Math.ceil(canvas.height / WN); y < canvas.height; y += h) { var s = newCanvas(canvas.width, Math.min(h, canvas.height - y)); s.y = y; water.st.push(s); }
    }
    if (!water.on) all = true; // gerade kam die erste Bö
    water.on = true;
    if (all) { drawGusts(water.small.x); for (var i = 0; i < water.st.length; i++) waterStrip(i); water.i = 0; return; }
    if (water.i === 0) drawGusts(water.small.x);
    waterStrip(water.i); water.i = (water.i + 1) % water.st.length;
  }
  function drawGusts(c) {
    c.setTransform(1 / WK, 0, 0, 1 / WK, 0, 0);
    c.fillStyle = '#1f6fa8'; c.fillRect(0, 0, W.w, W.h);
    for (var i = 0; i < state.gusts.length; i++) {
      var g = state.gusts[i], lobes = g.lobes || [{ a: 0, c: 0, ra: g.r, rc: g.r, s: 1 }], fade = g.lobes ? gustFade(g) : 1;
      c.save(); c.translate(g.x, g.y); c.rotate(g.ang != null ? g.ang : state.wind.dir);
      for (var j = 0; j < lobes.length; j++) {
        // Abdunkeln: Böen bis 34 % (je nach Stärke), große Windfelder 38 %, innen gleichmäßig, zum Rand weich.
        // Verlauf: 28.11. sanft (Böen 20 %, Felder 17 %), dann Felder 28 % („je nach Beamer schwierig zu erkennen"),
        // 29.11. beides kräftiger (Trainer: „die Schattierung für Böen ist noch nicht stark genug"). Stellschraube GUST_SHADE.
        var L = lobes[j], al = (L.field ? GUST_SHADE.field : GUST_SHADE.gust * L.s) * fade, k2 = L.field ? [0.85, 0.4] : [0.8, 0.3];
        c.save(); c.translate(L.c, L.a); c.scale(L.rc, L.ra);
        var gr = c.createRadialGradient(0, 0, 0, 0, 0, 1);
        gr.addColorStop(0, 'rgba(6,36,74,' + al.toFixed(3) + ')'); gr.addColorStop(0.45, 'rgba(6,36,74,' + (al * k2[0]).toFixed(3) + ')');
        gr.addColorStop(0.8, 'rgba(6,36,74,' + (al * k2[1]).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(6,36,74,0)');
        c.fillStyle = gr; c.beginPath(); c.arc(0, 0, 1, 0, 7); c.fill();
        c.restore();
      }
      c.restore();
    }
  }
  function drawWater(windDir) {
    if (state.gusts.length) {
      waterUpdate();
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (var i = 0; i < water.st.length; i++) ctx.drawImage(water.st[i].c, 0, water.st[i].y);
      ctx.restore();
    } else {
      water.on = false;
      if (view.ox > 0.5 || view.oy > 0.5) { ctx.fillStyle = '#12456f'; ctx.fillRect(0, 0, view.cw, view.ch); ctx.fillStyle = '#1f6fa8'; ctx.fillRect(view.ox, view.oy, W.w * view.s, W.h * view.s); }
      else { ctx.fillStyle = '#1f6fa8'; ctx.fillRect(0, 0, view.cw, view.ch); }
    }
    ctx.save();
    ctx.translate(view.ox, view.oy); ctx.scale(view.s, view.s);
    ctx.beginPath(); ctx.rect(0, 0, W.w, W.h); ctx.clip();
    drawFronts();
    // Streifen als gedrehte Rechtecke (als eine große Linie kosteten sie eine ganze Bildfläche). Seit 20.12.2026 jeder in der
    // Windrichtung an seiner Stelle: in einer Bö mit Dreher und hinter einer Winddreher-Front liegen sie schräg.
    ctx.fillStyle = 'rgba(255,255,255,.13)';
    for (var s = 0; s < streaks.length; s++) {
      var k = streaks[s], a = windDir + windTurnAt(k.x, k.y);
      ctx.save(); ctx.translate(k.x, k.y); ctx.rotate(a); ctx.fillRect(-1, 0, 2, k.l); ctx.restore();
    }
    ctx.restore();
  }
  // Winddreher-Front zeichnen: weiche dunkle Kante quer zum Wind, darauf kurze Kräusel und Pfeile in der neuen Windrichtung
  function drawFronts() {
    if (state.replay) return;
    var half = 0.5 * Math.sqrt(W.w * W.w + W.h * W.h); // Breite der Kante: reicht in jeder Richtung übers ganze Feld
    for (var i = 0; i < state.fronts.length; i++) {
      var F = state.fronts[i], B = FRONT.band;
      ctx.save(); ctx.translate(W.w / 2, W.h / 2); ctx.rotate(F.ang);
      // weiche dunkle Kante: 8 ineinander liegende wellige Bänder, zur Mitte hin dunkler (bis 0,28)
      var xs = [], ys = [], x, j;
      for (x = -half; x <= half + 25; x += 25) { xs.push(x); ys.push(F.d + frontOff(F, x) - 0.1 * B); }
      ctx.fillStyle = 'rgba(6,36,74,.035)';
      for (var L = 1; L <= 8; L++) {
        var up = 0.9 * B * L / 8, dn = 0.7 * B * L / 8;
        ctx.beginPath(); ctx.moveTo(xs[0], ys[0] - up);
        for (j = 1; j < xs.length; j++) ctx.lineTo(xs[j], ys[j] - up);
        for (j = xs.length - 1; j >= 0; j--) ctx.lineTo(xs[j], ys[j] + dn);
        ctx.closePath(); ctx.fill();
      }
      // Kräusel (fest verteilt, damit sie nicht flackern)
      ctx.fillStyle = 'rgba(255,255,255,.2)';
      for (var n = 0, x = -half; x < half; x += 23, n++) {
        var off = ((n * 37) % 11) / 11 * B * 0.9 - B * 0.6;
        ctx.save(); ctx.translate(x, F.d + frontOff(F, x) + off); ctx.rotate(F.turn); ctx.fillRect(-1, 0, 2, 10 + (n * 13) % 12); ctx.restore();
      }
      // Pfeile in der neuen Richtung
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      for (var px = -half + 160; px < half; px += 320) {
        ctx.save(); ctx.translate(px, F.d + frontOff(F, px) - B * 0.15); ctx.rotate(F.turn);
        ctx.fillRect(-3, -26, 6, 34);
        ctx.beginPath(); ctx.moveTo(-13, 6); ctx.lineTo(13, 6); ctx.lineTo(0, 24); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
  }

  function drawBalloon(x, y, col, r, sx, sy) {
    if (sx != null) { ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 1.2; ctx.lineCap = 'butt'; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(x, y + r); ctx.stroke(); }
    still('ballon' + col + r, x, y, r + 2, false, function () {
      ctx.fillStyle = col; ctx.strokeStyle = 'rgba(10,20,35,.6)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(0, 0, r * 0.85, r, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(-r * 0.3, -r * 0.35, r * 0.22, r * 0.3, -0.5, 0, 7); ctx.fill();
    });
  }
  // Kielwasser malen: Form gestrichelt, fertige Linien als Spur in der Bootsfarbe, laufende Spuren, Punkte
  function polyline(pts, x, y) {
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    if (x != null) ctx.lineTo(x, y);
    ctx.stroke();
  }
  function drawArt(list) {
    var A = state.art;
    if (!A) return;
    var P = A.pts, glow = A.allT != null ? 0.5 + 0.5 * Math.sin((state.t - A.allT) * 6) : 0;
    ctx.fillStyle = 'rgba(255,255,255,.45)';
    A.e.forEach(function (e, k) { if (!A.done[k]) dashLine(P[e[0]].x, P[e[0]].y, P[e[1]].x, P[e[1]].y, 16, 12, 4); });
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (glow) { ctx.globalAlpha = 0.35 * glow; ctx.strokeStyle = '#fff'; ctx.lineWidth = 22; A.lines.forEach(function (l) { polyline(l.pts); }); }
    ctx.globalAlpha = 0.95; ctx.lineWidth = 7;
    A.lines.forEach(function (l) { ctx.strokeStyle = l.c; polyline(l.pts); });
    ctx.globalAlpha = 0.7; ctx.lineWidth = 6;
    list.forEach(function (b) { if (b.artFrom >= 0 && b.artTr && b.artTr.length) { ctx.strokeStyle = b.color; polyline(b.artTr, b.x, b.y); } });
    ctx.globalAlpha = 1; ctx.lineCap = 'butt';
    list.forEach(function (b) { // Startpunkt der laufenden Linie im Ring der Bootsfarbe
      if (b.artFrom < 0 || !P[b.artFrom]) return;
      ctx.strokeStyle = b.color; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(P[b.artFrom].x, P[b.artFrom].y, 22, 0, 7); ctx.stroke();
    });
    P.forEach(function (q) {
      ctx.fillStyle = glow ? 'rgba(255,255,255,' + (0.4 + 0.5 * glow) + ')' : 'rgba(255,255,255,.3)';
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(q.x, q.y, 12, 0, 7); ctx.fill(); ctx.stroke();
    });
  }
  // Leuchtfeuer: dunkles Wasser, Lichtschein um leuchtende Tonnen, kleine Laterne an jedem Boot.
  // Der Lichtschein ist ein einmal gemaltes Bild (radialer Verlauf), das nur noch aufgesetzt wird (Pi).
  var glowImg = null;
  function glowSprite() {
    if (glowImg) return glowImg;
    var L = layer(256, 256), g = L.x.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, 'rgba(255,214,120,.9)'); g.addColorStop(0.25, 'rgba(255,190,90,.45)'); g.addColorStop(1, 'rgba(255,170,60,0)');
    L.x.fillStyle = g; L.x.fillRect(0, 0, 256, 256);
    return (glowImg = L.c);
  }
  function drawNight(list) {
    var a = 0.6;
    if (state.lightAll != null) a = 0.6 - 0.45 * Math.min(1, (state.t - state.lightAll) / 1.2) * (state.t - state.lightAll < 5 ? 1 : 1 - (state.t - state.lightAll - 5));
    ctx.fillStyle = 'rgba(4,10,30,' + a.toFixed(3) + ')'; ctx.fillRect(0, 0, W.w, W.h);
    var G = glowSprite();
    ctx.globalCompositeOperation = 'lighter';
    state.lights.forEach(function (L) {
      if (!L.on) return;
      var left = LIGHT_ON - (state.t - L.t), al = state.lightsOut && left < 10 ? 0.55 + 0.45 * Math.cos(state.t * (12 - left)) : 1;
      ctx.globalAlpha = al; ctx.drawImage(G, L.x - 130, L.y - 130, 260, 260);
    });
    ctx.globalAlpha = 0.28;
    list.forEach(function (b) { if (!b.parked) ctx.drawImage(G, b.x - 45, b.y - 45, 90, 90); });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  function drawLights() {
    state.lights.forEach(function (L) {
      if (L.on) {
        drawBuoy(L.x, L.y, '', '#ffd166');
        ctx.strokeStyle = 'rgba(255,225,140,.7)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(L.x, L.y, 32, 0, 7); ctx.stroke();
      } else {
        drawBuoy(L.x, L.y, '', '#56627a');
        ctx.strokeStyle = 'rgba(200,212,235,.55)'; ctx.lineWidth = 2.5;
        for (var a = 0; a < 12; a++) { ctx.beginPath(); ctx.arc(L.x, L.y, 32, a * 0.5236, a * 0.5236 + 0.26); ctx.stroke(); }
      }
    });
  }
  // Fortschritt unten in der Mitte (Kielwasser malen, Leuchtfeuer)
  function drawProgress(cw, fieldH) {
    var t = '', col = '#fff';
    if (state.mode === 'malen' && state.art) {
      var A = state.art, n = A.done.filter(function (d) { return d; }).length;
      t = A.allT != null ? 'Geschafft! Gleich kommt: ' + ART[(A.k + 1) % ART.length].n : A.n + ': ' + n + ' von ' + A.e.length + ' Linien fertig';
    } else if (state.mode === 'licht' && state.lights.length) {
      var on = state.lights.filter(function (L) { return L.on; }).length;
      t = state.lightAll != null ? 'Die ganze Bucht leuchtet!' : on + ' von ' + state.lights.length + ' Tonnen leuchten'; col = '#ffd98a';
    }
    if (!t) return;
    ctx.font = '700 26' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var w = ctx.measureText(t).width + 48;
    box((cw - w) / 2, fieldH - 74, w, 50, 25, 'rgba(8,24,42,.85)');
    ctx.fillStyle = col; ctx.fillText(t, cw / 2, fieldH - 49);
  }
  function drawBuoy(x, y, label, col) {
    still('tonne' + (col || ''), x, y, 20, true, function () {
      ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.arc(3, 4, 14, 0, 7); ctx.fill();
      ctx.fillStyle = col || '#ffb703'; ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, 0, 13, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.arc(-4, -4, 4, 0, 7); ctx.fill();
    });
    if (label) {
      ctx.font = '600 23' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      textOutline(label, x, y + 20);
    }
  }
  // Pfeil: so herum geht es um die Tonne (mk.side 'bb' = an Backbord lassen, mk.ox/oy = Richtung außen)
  function drawRoundArrow(mk) {
    var sg = mk.side === 'bb' ? 1 : -1;
    var a0 = Math.atan2(mk.oy, mk.ox), a1 = a0 + sg * 1.5, a2 = a0 - sg * 1.5, R = 44;
    still('pfeil' + sg + a0.toFixed(2), mk.x, mk.y, R + 16, true, function () {
      ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(0, 0, R, a1, a2, sg > 0); ctx.stroke();
      var ex = Math.cos(a2) * R, ey = Math.sin(a2) * R, td = a2 - sg * Math.PI / 2;
      ctx.beginPath(); ctx.moveTo(ex + Math.cos(td) * 14, ey + Math.sin(td) * 14);
      ctx.lineTo(ex + Math.cos(td + 2.5) * 10, ey + Math.sin(td + 2.5) * 10);
      ctx.lineTo(ex + Math.cos(td - 2.5) * 10, ey + Math.sin(td - 2.5) * 10); ctx.closePath(); ctx.fill();
    });
  }
  // Einfache Übungen: Bogen außen um die Tonne mit Spitzen an beiden Enden (die Richtung ist egal)
  function drawRoundArc(mk) {
    var a0 = Math.atan2(mk.oy, mk.ox), R = 46, w = 1.35;
    still('bogen' + a0.toFixed(2), mk.x, mk.y, R + 16, true, function () {
      ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(0, 0, R, a0 - w, a0 + w); ctx.stroke();
      [-1, 1].forEach(function (q) {
        var a = a0 + q * w, ex = Math.cos(a) * R, ey = Math.sin(a) * R, td = a + q * Math.PI / 2;
        ctx.beginPath(); ctx.moveTo(ex + Math.cos(td) * 14, ey + Math.sin(td) * 14);
        ctx.lineTo(ex + Math.cos(td + 2.5) * 10, ey + Math.sin(td + 2.5) * 10);
        ctx.lineTo(ex + Math.cos(td - 2.5) * 10, ey + Math.sin(td - 2.5) * 10); ctx.closePath(); ctx.fill();
      });
    });
  }
  // ------------------------------------------------------------------ Laylines
  // Bester Kurs am Wind (größte Fahrt Richtung Luv) aus der Polare; ändert sich mit Winddrehern mit
  function layAngle() {
    var best = 45, bv = 0;
    for (var a = 30; a <= 75; a++) { var v = Sim.polar(a) * Math.cos(a * D); if (v > bv) { bv = v; best = a; } }
    return best * D;
  }
  // Ziele, die man gegen den Wind anliegt: Tonnen (beide Laylines) und Ziellinien-Enden (nur die äußere)
  function layTargets() {
    var w = state.wind.dir, out = [], m = MODES[state.mode];
    function upwind(from, to) { // liegt "to" von "from" aus eher gegen den Wind?
      var brg = Math.atan2(to.x - from.x, -(to.y - from.y));
      return Math.abs(wrap(brg - w)) < 65 * D;
    }
    if (state.mode === 'regatta' || state.mode === 'kreuzen') out.push({ p: m.marks[0], both: true });
    else if (state.mode === 'dreieck') {
      var prev = { x: (LINE.x1 + LINE.x2) / 2, y: LINE.y };
      TRI.forEach(function (mk) {
        var p = mk.gate ? { x: (mk.a.x + mk.b.x) / 2, y: mk.a.y } : mk;
        if (!mk.gate && upwind(prev, p) && !out.some(function (o) { return o.p === mk; })) out.push({ p: mk, both: true });
        prev = p;
      });
      var fc = { x: (FIN.x1 + FIN.x2) / 2, y: FIN.y };
      if (upwind(prev, fc)) {
        // Linienenden: von jedem Ende nur die Layline nach außen
        var l = { x: FIN.x1, y: FIN.y }, r = { x: FIN.x2, y: FIN.y };
        var ux = r.x - l.x, uy = r.y - l.y; // von l nach r
        out.push({ p: l, side: -1, ux: ux, uy: uy }, { p: r, side: 1, ux: ux, uy: uy });
      }
    }
    return out;
  }
  function drawLaylines() {
    if (!state.help.lay) return;
    var w = state.wind.dir, a = layAngle(), L = 2600;
    ctx.save();
    layTargets().forEach(function (t) {
      // Steuerbordbug fährt mit Kurs w - a auf die Tonne zu, Backbordbug mit w + a; die Layline liegt rückwärts davon
      [[w - a, 'rgba(120,230,140,.55)'], [w + a, 'rgba(255,120,120,.55)']].forEach(function (q) {
        var back = q[0] + Math.PI, dx = Math.sin(back), dy = -Math.cos(back);
        if (!t.both) { // nur die Layline, die vom Linienende nach außen zeigt
          if ((dx * t.ux + dy * t.uy) * t.side <= 0) return;
        }
        ctx.fillStyle = q[1]; dashLine(t.p.x, t.p.y, t.p.x + dx * L, t.p.y + dy * L, 14, 10, 2.5);
      });
    });
    ctx.restore();
  }
  var band = null;
  function drawZone(mk, al) {
    still('zone' + al + ZONE, mk.x, mk.y, ZONE + 2, true, function () {
      ctx.strokeStyle = 'rgba(255,255,255,' + al + ')'; ctx.lineWidth = 2; ctx.lineCap = 'butt'; ctx.setLineDash([6, 8]);
      ctx.beginPath(); ctx.arc(0, 0, ZONE, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    });
  }
  function drawMarks() {
    var m = MODES[state.mode];
    drawLaylines();
    if (isRace()) {
      // Zone: Kreis mit drei Bootslängen um jede Bahnmarke (nur wenn Regeln/Strafkringel an sind)
      if (state.penalties) m.marks.forEach(function (mk, i) { if (m.marks.indexOf(mk) === i) drawZone(mk, 0.32); });
      ctx.fillStyle = 'rgba(255,255,255,.75)'; dashLine(LINE.x1, LINE.y, LINE.x2, LINE.y, 14, 10, 3);
      drawBuoy(LINE.x1, LINE.y, '', '#ff7b54'); drawBuoy(LINE.x2, LINE.y, '', '#ff7b54');
      ctx.font = '600 18' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      var sameLine = state.mode === 'regatta' || (FIN.y === LINE.y && FIN.x1 === LINE.x1);
      textOutline(sameLine ? 'Start und Ziel' : 'Start', (LINE.x1 + LINE.x2) / 2, LINE.y + 10);
      if (state.mode === 'dreieck') {
        if (!sameLine) {
          ctx.fillStyle = 'rgba(255,255,255,.75)'; dashLine(FIN.x1, FIN.y, FIN.x2, FIN.y, 14, 10, 3);
          drawBuoy(FIN.x1, FIN.y, '', '#4aa3ff'); drawBuoy(FIN.x2, FIN.y, '', '#4aa3ff');
          textOutline('Ziel', (FIN.x1 + FIN.x2) / 2, FIN.y + 10);
        }
        // Leetor: gepunktete Linie zwischen den Tonnen
        TRI.forEach(function (g) {
          if (!g.gate) return;
          ctx.fillStyle = 'rgba(255,255,255,.5)'; dashLine(g.a.x, g.a.y, g.b.x, g.b.y, 3, 9, 2);
          ctx.font = '600 18' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
          textOutline('Leetor', (g.a.x + g.b.x) / 2, g.a.y - 6);
        });
        // Pfeile: so herum geht es um die Tonnen
        MODES.dreieck.marks.forEach(drawRoundArrow);
      }
    }
    if (state.mode === 'ausweichen' && state.enc.mark) {
      var em = state.enc.mark;
      drawZone(em, 0.4);
      ctx.font = '600 18' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      textOutline('Zone', em.x, em.y - ZONE - 4);
      drawRoundArrow(em); drawBuoy(em.x, em.y, '');
    }
    if (dirtyOn()) drawDirtyAir();
    if (state.mode === 'ballon') {
      // Windschatten jedes Bootes zart anzeigen (gleiche Form wie in inShadow)
      var wx = -Math.sin(state.wind.dir), wy = Math.cos(state.wind.dir);
      var a0 = 25 * BS, a1 = 240 * BS, l0 = 38 * BS + a0 * 0.22, l1 = 38 * BS + a1 * 0.22;
      var mid = (a0 + a1) / 2, half = (a1 - a0) / 2;
      players().filter(coverActive).forEach(function (a) {
        ctx.save(); ctx.translate(a.x + wx * mid, a.y + wy * mid); ctx.rotate(state.wind.dir);
        still('schatten', 0, 0, Math.max(half, l1) + 2, false, function () { // nach Lee ist hier +y
          ctx.fillStyle = 'rgba(215,236,255,.09)'; // hell wie glattes Wasser (Böen sind dunkel)
          ctx.beginPath(); ctx.moveTo(-l0, -half); ctx.lineTo(-l1, half); ctx.lineTo(l1, half); ctx.lineTo(l0, -half); ctx.closePath(); ctx.fill();
        });
        ctx.restore();
      });
    }
    if (state.mode === 'ballon') {
      (state.floats || []).forEach(function (f) { drawBalloon(f.x, f.y - 10 + Math.sin(state.t * 2 + f.ph) * 3, f.c, 11, f.x, f.y + 6); });
      (state.flyers || []).forEach(function (fl) {
        var to = state.boats.get(fl.to); if (!to) return;
        var p = fl.t / 0.6, x = fl.x + (to.x - fl.x) * p, y = fl.y + (to.y - fl.y) * p - Math.sin(p * Math.PI) * 60;
        drawBalloon(x, y, fl.c, 10);
      });
    }
    if (state.mode === 'folgen' && state.boats.has('leader')) {
      // Kielwasser des Lotsen als breites Band
      var tr = state.boats.get('leader').track, from = Math.max(0, tr.length - 100);
      if (tr.length - from >= 4) {
        // auf eine kleine Leinwand (1/4) und vergrößert aufkleben, siehe „Zwischenbilder“
        if (!band) band = layer(W.w / 4, W.h / 4);
        var bx = band.x; bx.setTransform(1, 0, 0, 1, 0, 0); bx.clearRect(0, 0, band.w, band.h); bx.setTransform(0.25, 0, 0, 0.25, 0, 0);
        bx.strokeStyle = '#fff'; bx.lineWidth = 120; bx.lineCap = 'round'; bx.lineJoin = 'round';
        bx.beginPath(); bx.moveTo(tr[from], tr[from + 1]);
        for (var q = from + 2; q < tr.length; q += 2) bx.lineTo(tr[q], tr[q + 1]);
        bx.stroke();
        ctx.globalAlpha = 0.14; ctx.drawImage(band.c, 0, 0, W.w, W.h); ctx.globalAlpha = 1;
      }
    }
    if (state.mode === 'hafen') {
      OBST.forEach(function (o) {
        ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(o.x + 4, o.y + 5, o.w, o.h);
        ctx.fillStyle = '#8d6e4a'; ctx.fillRect(o.x, o.y, o.w, o.h);
        ctx.fillStyle = '#5b4320'; // Rand aus vier Rechtecken
        ctx.fillRect(o.x - 1, o.y - 1, o.w + 2, 2); ctx.fillRect(o.x - 1, o.y + o.h - 1, o.w + 2, 2); ctx.fillRect(o.x - 1, o.y + 1, 2, o.h - 2); ctx.fillRect(o.x + o.w - 1, o.y + 1, 2, o.h - 2);
      });
      ctx.font = '600 18' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      textOutline('Einfahrt', 901 * K, 460 * K); textOutline('Hafen', 1300 * K, 460 * K);
    }
    if (state.mode === 'regatta') m.marks.forEach(drawRoundArrow); // Regatta: Tonne an Backbord
    else if (m.round) m.marks.forEach(drawRoundArc);
    m.marks.forEach(function (mk) { drawBuoy(mk.x, mk.y, mk.l); });
    (state.coins || []).forEach(function (c) { drawBuoy(c.x, c.y, '', '#ffe066'); });
    if (state.mode === 'licht') drawLights();
    if (m.seq || m.dots) {
      var cnt = m.marks.map(function () { return 0; });
      state.boats.forEach(function (b) {
        var idx = b.next % m.marks.length, mk = m.marks[idx], a = cnt[idx]++ * 0.62 - 1.57;
        still('punkt' + b.color, mk.x + Math.cos(a) * 30, mk.y + Math.sin(a) * 30, 8, true, function () {
          ctx.fillStyle = b.color; ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(0, 0, 6, 0, 7); ctx.fill(); ctx.stroke();
        });
      });
    }
    state.notes.forEach(function (n) {
      ctx.globalAlpha = Math.min(1, (3.5 - n.t) / 0.6);
      ctx.font = '700 22' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var ny = n.y - 40 - n.t * 8, nw = ctx.measureText(n.txt).width + 24;
      n.x = clamp(n.x, nw / 2 + 10, W.w - 460 - nw / 2); // nicht unter QR-Code und Liste
      var zk = view.s / view.u; // box() rechnet in Full-HD-Punkten
      ctx.save(); ctx.translate(n.x - nw / 2, ny - 17); ctx.scale(1 / zk, 1 / zk); box(0, 0, nw * zk, 34 * zk, 10 * zk, 'rgba(8,24,42,.85)'); ctx.restore();
      ctx.fillStyle = n.c || '#ff9a8a'; ctx.fillText(n.txt, n.x, ny); ctx.globalAlpha = 1;
    });
    state.flashes.forEach(function (f, i) { cellPut('blitz' + i, function () { drawFlash(f); }); });
  }

  function drawFlash(f) {
    ctx.strokeStyle = f.c; ctx.globalAlpha = Math.max(0, 1 - f.t / 0.7); ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(f.x, f.y, 16 + f.t * 110, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
  }

  // Ganze Kursspuren: eigene Leinwand in voller Größe, auf die viermal pro Sekunde nur die neuen Stücke kommen. Das letzte Stück bis
  // zum Boot wird direkt gezeichnet.
  var trace = null;
  function drawTraces(list, rp) {
    var now = performance.now(), k = view.s * view.dpr, neu, weg = false;
    if (trace) { // Spur gelöscht, Boot weg oder Wiederholung von vorn: alles neu
      var da = {}; list.forEach(function (b) { da[b.id] = (b.trackCut || 0) + b.track.length; });
      for (var id in trace.n) if (!(da[id] >= trace.n[id])) weg = true;
    }
    if (!trace || weg || trace.rp !== rp) {
      if (!trace) trace = { L: layer(canvas.width, canvas.height) };
      trace.L.x.setTransform(1, 0, 0, 1, 0, 0); trace.L.x.clearRect(0, 0, trace.L.w, trace.L.h);
      trace.n = {}; trace.t = -1e9; trace.rp = rp;
    }
    neu = now - trace.t > 250;
    if (neu) {
      var x = trace.L.x; trace.t = now;
      x.setTransform(k, 0, 0, k, view.ox * view.dpr, view.oy * view.dpr); x.lineWidth = 3; x.lineCap = 'round'; x.lineJoin = 'round';
      list.forEach(function (b) {
        var tr = b.track, cut = b.trackCut || 0, von = Math.max(0, (trace.n[b.id] || 0) - cut - 2), i;
        if (tr.length - von < 4) return;
        x.strokeStyle = b.color; x.beginPath(); x.moveTo(tr[von], tr[von + 1]);
        for (i = von + 2; i < tr.length; i += 2) x.lineTo(tr[i], tr[i + 1]);
        x.stroke(); trace.n[b.id] = cut + tr.length;
      });
    }
    ctx.globalAlpha = 0.75;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(trace.L.c, 0, 0); world();
    ctx.lineWidth = 3; ctx.lineCap = 'butt';
    list.forEach(function (b) {
      var tr = b.track, von = Math.max(0, (trace.n[b.id] || 0) - (b.trackCut || 0) - 2), i;
      if (tr.length < 2) return;
      ctx.strokeStyle = b.color;
      for (i = von; i < tr.length; i += 2) {
        var ende = i + 2 >= tr.length;
        ctx.beginPath(); ctx.moveTo(tr[i], tr[i + 1]); ctx.lineTo(ende ? b.x : tr[i + 2], ende ? b.y : tr[i + 3]); ctx.stroke();
      }
    });
    ctx.globalAlpha = 1;
  }

  function drawTrack(b) { // kurzes Kielwasser
    var tr = b.track, n = tr.length;
    if (n < 4) return;
    var from = Math.max(0, n - 30);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.lineCap = 'butt';
    for (var j = from; j < n - 2; j += 2) {
      ctx.globalAlpha = 0.32 * ((j - from) / 30);
      ctx.beginPath(); ctx.moveTo(tr[j], tr[j + 1]); ctx.lineTo(tr[j + 2], tr[j + 3]); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function boatSize(b) { return (state.spot === b.id ? 2.1 : b.pirate ? 1.9 : 1.2) * BS; }
  // Umkreis von allem, was drawBoatBody zeichnet
  function boatR(b) {
    var r = HULL.cell * boatSize(b);
    if (state.teams || b.hunter) r = Math.max(r, 40 * CD + 7);
    if (state.mode === 'ballon') r = Math.max(r, 40);
    return state.spot === b.id ? Math.max(r, 78 * BS + 8) : r;
  }
  // Boot ohne Namen und ohne Durchsichtigkeit; kommt über cellsDraw() auf ein Zwischenbild
  function drawBoatBody(b) {
    var st = b.trim.state, spot = state.spot === b.id, lv = trimLevel(b), size = boatSize(b);
    // Ringe: Team, Jäger, Spotlight
    if (state.teams && !b.leader && b.team != null) {
      ctx.strokeStyle = TEAMS[b.team].c; ctx.lineWidth = 4; ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.arc(b.x, b.y, 34 * CD, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (b.hunter) {
      ctx.strokeStyle = '#ff5252'; ctx.lineWidth = 5; ctx.setLineDash([10, 8]);
      ctx.beginPath(); ctx.arc(b.x, b.y, 40 * CD + Math.sin(state.t * 6) * 3, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    }
    if (spot) {
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(b.x, b.y, 78 * BS + Math.sin(state.t * 4) * 4, 0, 7); ctx.stroke();
    }
    ctx.save();
    ctx.translate(b.x, b.y); ctx.rotate(b.hdg); ctx.scale(size, size);
    if (b.sealT > 0) drawSealBoat(b);
    else {
    var ra = b.rudder * Math.PI / 4; // 1 = 45°, Fernbedienung bis 80°
    ctx.lineCap = 'round';
    // Ruderblatt hinter dem Heck: schmal und kurz, damit man vor allem die Pinne sieht
    var H = HULL, st0 = H.stern;
    ctx.strokeStyle = '#3b2a1a'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(0, st0); ctx.lineTo(-Math.sin(ra) * 7, st0 + Math.cos(ra) * 7); ctx.stroke();
    // Rumpf (Opti: vorne und hinten ein Spiegel; ILCA: spitzer Bug, schlank, gerader Spiegel hinten)
    ctx.beginPath();
    if (H === HULLS.ilca) {
      ctx.moveTo(0, -32.5);
      ctx.bezierCurveTo(5.5, -25, 10.5, -8, 10.5, 8);
      ctx.bezierCurveTo(10.5, 18, 9.6, 26, 8.2, 32);
      ctx.quadraticCurveTo(0, 33.6, -8.2, 32);
      ctx.bezierCurveTo(-9.6, 26, -10.5, 18, -10.5, 8);
      ctx.bezierCurveTo(-10.5, -8, -5.5, -25, 0, -32.5);
    } else {
      ctx.moveTo(-6.5, -23); ctx.lineTo(6.5, -23);
      ctx.bezierCurveTo(11.5, -12, 12.5, 6, 9.5, 23);
      ctx.lineTo(-9.5, 23);
      ctx.bezierCurveTo(-12.5, 6, -11.5, -12, -6.5, -23);
    }
    ctx.closePath();
    ctx.fillStyle = b.color; ctx.fill();
    ctx.strokeStyle = b.color === '#1b2430' ? 'rgba(255,255,255,.8)' : 'rgba(10,20,35,.75)'; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.fillStyle = b.color === '#ffffff' ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.25)';
    ctx.beginPath();
    if (H === HULLS.ilca) rr(-4.6, -1, 9.2, 25, 4); // schmales Cockpit, sonst geschlossenes Deck
    else {
      ctx.moveTo(-4, -17); ctx.lineTo(4, -17); ctx.bezierCurveTo(8, -8, 8.5, 6, 6.5, 18);
      ctx.lineTo(-6.5, 18); ctx.bezierCurveTo(-8.5, 6, -8, -8, -4, -17); ctx.closePath();
    }
    ctx.fill();
    // Pinne: gut sichtbar (dunkler Rand, helles Holz, Griff am Ende), im selben Winkel wie an der Fernbedienung
    var tx = Math.sin(ra) * H.till, ty = st0 - 1 - Math.cos(ra) * H.till;
    ctx.strokeStyle = '#3b2a1a'; ctx.lineWidth = 3.8;
    ctx.beginPath(); ctx.moveTo(0, st0 - 1); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.strokeStyle = '#e2bd7f'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(0, st0 - 1); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.fillStyle = '#3b2a1a'; ctx.beginPath(); ctx.arc(tx, ty, 2, 0, 7); ctx.fill();
    ctx.fillStyle = '#e2bd7f'; ctx.beginPath(); ctx.arc(tx, ty, 1.2, 0, 7); ctx.fill();
    // Segel
    var bb = b.boom * D, L = H.sail, mx = 0, my = H.mast;
    var ex = mx + Math.sin(bb) * L, ey = my + Math.cos(bb) * L;
    var px = Math.cos(bb), py = -Math.sin(bb), sgn = b.boom >= 0 ? 1 : -1;
    var luff = st === 'luff' || st === 'irons';
    var col = b.pirate ? '#c62828' : lv > 0 ? scaleColor(trimQ(b), true) : '#ffffff';
    function sailPath() {
      ctx.beginPath(); ctx.moveTo(mx, my);
      if (luff) {
        for (var i = 1; i <= 8; i++) {
          var f = i / 8, w = Math.sin(i * 2.2 + state.t * 22) * 3.2 * f;
          ctx.lineTo(mx + (ex - mx) * f + px * w, my + (ey - my) * f + py * w);
        }
      } else {
        var belly = (3 + 6 * b.trim.eff) * sgn;
        ctx.quadraticCurveTo((mx + ex) / 2 + px * belly, (my + ey) / 2 + py * belly, ex, ey);
      }
    }
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(10,20,35,.8)'; ctx.lineWidth = 5.5; sailPath(); ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = 3.2; sailPath(); ctx.stroke();
    ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(mx, my, 2.2, 0, 7); ctx.fill();
    }
    ctx.restore();
    if (state.mode === 'ballon' && b.coverT > 0 && b.coverBy && state.boats.get(b.coverBy)) {
      ctx.strokeStyle = state.boats.get(b.coverBy).color; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(b.x, b.y, 36, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, b.coverT / 2)); ctx.stroke();
    }
  }
  function drawBoat(b, windDir, dim) {
    var st = b.trim.state, spot = state.spot === b.id;
    // 27.11.2026 (Trainer): wer im Ziel ist, wird ausgeblendet (blass, stößt mit niemandem mehr zusammen)
    var done = isRace() && b.finish != null && !b.pirate;
    var alpha = (b.connected ? 1 : 0.4) * (b.parked ? 0.5 : 1) * (dim && !spot ? 0.35 : 1) * (done ? 0.3 : 1);
    var size = boatSize(b);
    if (state.help.cone && b.connected && !b.parked && !b.pirate) {
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(windDir + windTurnAt(b.x, b.y));
      still('kegel' + (st === 'irons') + size, 0, 0, 65 * size + 2, false, function () {
        var half = T.noGo * D;
        ctx.fillStyle = st === 'irons' ? 'rgba(255,70,70,.34)' : 'rgba(255,70,70,.12)';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 65 * size, -90 * D - half, -90 * D + half); ctx.closePath(); ctx.fill();
      });
      ctx.restore();
    }
    ctx.globalAlpha = alpha;
    cellPut('b' + b.id, function () { drawBoatBody(b); });
    // Name und Zusatz
    ctx.globalAlpha = alpha;
    ctx.font = '600 ' + (spot ? 28 : 22) + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    var ny = b.y - (b.sealT > 0 ? 30 : HULL.label) * size;
    textOutline(b.name, b.x, ny);
    var tag = '', tagCol = '#ffd166', E = state.enc;
    if (b.penalty) { tag = 'Strafkringel'; tagCol = '#ff8a80'; }
    else if (b.pirate) tag = '';
    else if (b.hunter) { tag = 'Jäger'; tagCol = '#ff8a80'; }
    else if (state.t < b.frozen) { tag = 'Gekapert!'; tagCol = '#ff8a80'; }
    else if (b.sealT > 0 && !(state.mode === 'ausweichen' && b.role)) { tag = 'Robbe ' + Math.ceil(b.sealT) + ' s'; tagCol = '#cfe3f7'; }
    else if (dirtyOn() && b.airLoss >= 0.05 && b.connected && !b.parked) { tag = 'Abwind −' + Math.round(b.airLoss * 100) + ' %'; tagCol = '#b8c7d6'; }
    else if (state.mode === 'ausweichen' && !b.parked && b.role && (E.phase === 'result' || state.encEasy)) {
      tag = E.sc === 5 ? (b.role === 'give' ? 'gibt Raum' : 'bekommt Raum') : b.role === 'give' ? 'weicht aus' : 'hält Kurs'; tagCol = b.role === 'give' ? '#ff8a80' : '#7be0a2';
    }
    if (tag) { ctx.font = '700 19' + FONT; textOutline(tag, b.x, ny - 25, tagCol); }
    if (state.mode === 'ballon' && b.balloons > 0 && !b.pirate) {
      var sx = b.x - Math.sin(b.hdg) * 28, sy = b.y + Math.cos(b.hdg) * 28;
      for (var bi = 0; bi < b.balloons; bi++) {
        var ang = b.hdg + Math.PI + (bi - (b.balloons - 1) / 2) * 0.42, rr2 = 52 + Math.sin(state.t * 2.2 + bi) * 2;
        drawBalloon(b.x + Math.sin(ang) * rr2, b.y - Math.cos(ang) * rr2, BALLOON_COLS[bi % BALLOON_COLS.length], 9, sx, sy);
      }
    }
    ctx.globalAlpha = 1;
  }

  // 27.11.2026 (Trainer: „das Abstimm-Fenster ist häufig im Weg, man sieht nicht, wer da oben ist“): vorher ein großer
  // Kasten oben über der Tonne. Jetzt klein und unten, direkt über der Reihe der Zuschauer-Boote.
  function drawVoteBox(VA, VB, rv, cw, fieldH) {
    var u = clamp(view.ch / 720, 0.85, 1.7), bh = 64 * u, bw = Math.min(cw - 40, 780 * u), bx = (cw - bw) / 2;
    var by = Math.min(fieldH - bh - 6, view.oy + (860 * K - 46) * view.s - bh);
    box(bx, by, bw, bh, 12 * u, 'rgba(8,24,42,.82)');
    ctx.textBaseline = 'middle';
    var done = rv.filter(function (b) { return !!b.vote; }).length;
    var t1 = 'Zuschauer: Pinne zur Seite drücken und kurz halten  ·  getippt ' + done + ' von ' + rv.length + '   ';
    var t2 = VA.name + ' und ' + VB.name + ' fahren und tippen nicht';
    ctx.font = '600 ' + Math.round(14 * u) + FONT; var w1 = ctx.measureText(t1).width;
    ctx.font = '700 ' + Math.round(14 * u) + FONT; var w2 = ctx.measureText(t2).width;
    var x0 = cw / 2 - (w1 + w2) / 2; ctx.textAlign = 'left';
    ctx.font = '600 ' + Math.round(14 * u) + FONT; ctx.fillStyle = '#cfe3f7'; ctx.fillText(t1, x0, by + 15 * u);
    ctx.font = '700 ' + Math.round(14 * u) + FONT; ctx.fillStyle = '#ffd166'; ctx.fillText(t2, x0 + w1, by + 15 * u);
    [[VA, bx + 10 * u, 0], [VB, bx + bw / 2 + 5 * u, 1]].forEach(function (q) {
      var B = q[0], x = q[1], i = q[2], w = bw / 2 - 15 * u;
      box(x, by + 29 * u, w, 29 * u, 8 * u, 'rgba(255,255,255,.08)');
      ctx.fillStyle = B.color; rr(i ? x + w - 26 * u : x + 10 * u, by + 35.5 * u, 16 * u, 16 * u, 4 * u); ctx.fill();
      ctx.font = '700 ' + Math.round(18 * u) + FONT; ctx.fillStyle = '#fff'; ctx.textAlign = i ? 'right' : 'left';
      ctx.fillText(i ? 'rechts: ' + B.name + '  ▶' : '◀  links: ' + B.name, i ? x + w - 34 * u : x + 34 * u, by + 44 * u);
    });
    ctx.textAlign = 'center';
  }
  var dial = null; // Windanzeige: Scheibe und Pfeil als fertige Bilder
  function drawHud(windDir) {
    var cw = view.cw, fieldH = view.ch - view.barH;
    // Windanzeige
    var cx = 70, cy = 70, R = 46;
    if (!dial) {
      var dk = view.u * view.dpr, big = ctx; dial = { bg: layer(Math.ceil((R + 9) * 2 * dk), Math.ceil((R + 9) * 2 * dk)), ar: layer(Math.ceil((R + 9) * 2 * dk), Math.ceil((R + 9) * 2 * dk)) };
      ctx = dial.bg.x; ctx.setTransform(dk, 0, 0, dk, dial.bg.w / 2, dial.bg.h / 2);
      ctx.fillStyle = 'rgba(8,24,42,.78)'; ctx.beginPath(); ctx.arc(0, 0, R + 8, 0, 7); ctx.fill();
      ctx = dial.ar.x; ctx.setTransform(dk, 0, 0, dk, dial.ar.w / 2, dial.ar.h / 2);
      ctx.strokeStyle = '#fff'; ctx.fillStyle = '#fff'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, -R + 16); ctx.lineTo(0, R - 30); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-13, R - 32); ctx.lineTo(13, R - 32); ctx.lineTo(0, R - 10); ctx.closePath(); ctx.fill();
      ctx = big;
    }
    var ds = dial.bg.w / (view.u * view.dpr);
    ctx.drawImage(dial.bg.c, cx - ds / 2, cy - ds / 2, ds, ds);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(windDir); ctx.drawImage(dial.ar.c, -ds / 2, -ds / 2, ds, ds); ctx.restore();
    ctx.font = '600 15' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    textOutline('Wind ' + state.wind.speed + ' kn' + (state.autoShift ? ', dreht' : ''), cx + (state.autoShift ? 14 : 0), cy + R + 14);

    // Übung
    var m = MODES[state.mode];
    ctx.font = '700 26' + FONT; ctx.textBaseline = 'top'; ctx.textAlign = 'center';
    textOutline(m.name, cw / 2, 14);
    ctx.font = '500 17' + FONT;
    textOutline(m.info, cw / 2, 46);
    var y = 76;

    if (state.teams) {
      var sum = [0, 0];
      players().forEach(function (b) { sum[b.team] += b.score; });
      ctx.font = '700 22' + FONT;
      ctx.textAlign = 'right'; textOutline(TEAMS[0].n + '  ' + sum[0], cw / 2 - 14, y, TEAMS[0].c);
      ctx.textAlign = 'left'; textOutline(sum[1] + '  ' + TEAMS[1].n, cw / 2 + 14, y, TEAMS[1].c);
      ctx.textAlign = 'center'; textOutline(':', cw / 2, y);
      y += 32;
    }

    drawProgress(cw, fieldH);
    var r = state.race, E = state.enc;
    if (isRace()) {
      if (r.phase === 'count') {
        ctx.font = '800 96' + FONT;
        textOutline(String(Math.max(0, Math.ceil(r.t))), cw / 2, y, r.t <= 5 ? '#ffd166' : '#fff');
      } else if (r.phase === 'racing') {
        ctx.font = '700 30' + FONT; textOutline(fmtTime(r.t), cw / 2, y);
      } else if (r.phase === 'idle') {
        ctx.font = '600 20' + FONT; textOutline('Trainer: Startsignal geben', cw / 2, y, '#ffd166');
      }
    } else if (state.mode === 'ausweichen') {
      ctx.textAlign = 'center';
      if (E.phase === 'idle' && E.msg) { ctx.font = '600 22' + FONT; textOutline(E.msg, cw / 2, y, '#ffd166'); }
      else if (E.phase === 'setup' || E.phase === 'auto') {
        ctx.font = '700 30' + FONT; textOutline(E.sc === 5 ? 'Achtung, Tonne voraus! Wer muss Raum geben?' : 'Achtung, Begegnung! Wer muss ausweichen?', cw / 2, y, '#ffd166');
      } else if (E.phase === 'result') {
        var bw = Math.min(cw - 40, 760), bh = 66 + E.lines.length * 30, bx2 = (cw - bw) / 2;
        box(bx2, y, bw, bh, 14, 'rgba(8,24,42,.9)');
        ctx.font = '700 26' + FONT; ctx.fillStyle = '#ffd166'; ctx.fillText(RULES[E.sc], cw / 2, y + 14);
        ctx.font = '500 20' + FONT;
        E.lines.forEach(function (l, i) {
          ctx.fillStyle = i === 0 ? (E.okG ? '#7be0a2' : '#ff9a8a') : i === 1 ? (E.okS ? '#7be0a2' : '#ff9a8a') : '#cfe3f7';
          ctx.fillText(l + (i === 0 && E.okG ? '  +3' : i === 1 && E.okS ? '  +3' : ''), cw / 2, y + 54 + i * 30);
        });
      }
    }

    // Abstimmen mit der Pinne: Kasten unten, links das eine Boot, rechts das andere
    if (state.mode === 'ausweichen' && (E.phase === 'setup' || E.phase === 'auto' || E.phase === 'live') && !state.replay) {
      var rv = remoteVoters(), VA = state.boats.get(E.a), VB = state.boats.get(E.b);
      if (rv.length && VA && VB) drawVoteBox(VA, VB, rv, cw, fieldH);
    }

    // Spotlight: Infos zum hervorgehobenen Boot
    var sb = state.spot && state.boats.get(state.spot);
    if (sb && !state.replay) {
      var txt = sb.name + ':  ' + sb.trim.course + '  ·  ' + sb.trim.hint;
      ctx.font = '700 26' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      var tw = ctx.measureText(txt).width + 40;
      box((cw - tw) / 2, fieldH - 62, tw, 48, 12, 'rgba(8,24,42,.88)');
      ctx.fillStyle = sb.trim.ok ? '#7be0a2' : '#ffd166'; ctx.fillText(txt, cw / 2, fieldH - 24);
    }

    if (state.replay) {
      ctx.font = '800 34' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      textOutline('WIEDERHOLUNG', cw / 2, fieldH - 34, '#ffd166');
      var pw = Math.min(520, cw - 80), f = rec.length ? state.replay.f / rec.length : 0;
      box((cw - pw) / 2, fieldH - 28, pw, 12, 6, 'rgba(8,24,42,.8)');
      ctx.save(); ctx.beginPath(); ctx.rect((cw - pw) / 2, fieldH - 30, Math.max(8, pw * f), 16); ctx.clip();
      box((cw - pw) / 2, fieldH - 28, pw, 12, 6, '#ffd166'); ctx.restore();
    } else if (state.paused) {
      ctx.fillStyle = 'rgba(8,24,42,.45)'; ctx.fillRect(0, 0, cw, fieldH);
      ctx.font = '800 80' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      textOutline('PAUSE', cw / 2, fieldH / 2);
    }
  }

  // Schwebende Bootsliste rechts: Name, Punkte, darunter Status oder Trimm-Hilfe
  // Der Pi hat kein bekanntes WLAN gefunden und ein eigenes aufgemacht: zeigen, wie der Trainer hineinkommt, bis er verbunden ist
  function drawNetz() {
    var n = state.sys && state.sys.netz; if (!n || (!n.ap && !n.msg) || (n.ap && trainerCount && !n.msg)) return;
    var z = [];
    if (n.msg || !trainerCount) z.push([n.msg || 'Kein bekanntes WLAN gefunden.', '#ffd166', 600]);
    if (n.ap && !trainerCount) {
      z.push(['Trainer-Handy: WLAN „' + n.ssid + '“, Passwort: ' + n.pass, '#fff', 600]);
      z.push(['Dann ' + (n.ip || '10.42.0.1') + portText() + '/t öffnen oder den Aufkleber scannen', '#cfe3f7', 500]);
    }
    var w = 0; z.forEach(function (q) { ctx.font = q[2] + ' 18' + FONT; w = Math.max(w, ctx.measureText(q[0]).width); });
    var h = z.length * 26 + 20, y = view.ch - 60 - h;
    box(16, y, w + 32, h, 12, 'rgba(8,24,42,.88)');
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    z.forEach(function (q, i) { ctx.font = q[2] + ' 18' + FONT; ctx.fillStyle = q[1]; ctx.fillText(q[0], 32, y + 23 + i * 26); });
  }
  var cards = { key: '', L: null, t: 0 };
  function drawCards() {
    var cw = view.cw, list = players(), u = clamp(view.ch / 720, 0.85, 1.7);
    if (!list.length) {
      ctx.font = '500 ' + Math.round(18 * u) + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      textOutline(state.showQr ? 'Noch niemand an Bord: QR-Code scannen' : 'Noch niemand an Bord: Opti einschalten. Mit dem Handy: Trainer-Menü, QR-Code anzeigen', cw / 2, view.ch - 16, '#cfe3f7');
      return;
    }
    var w = 164 * u, pad = 5 * u, rh = 38 * u, x = cw - 12 - w;
    var y = state.showQr ? $('joins').offsetHeight + 24 : 14;
    var avail = view.ch - y - 12;
    if (list.length * rh + 2 * pad > avail) rh = (avail - 2 * pad) / list.length;
    var two = rh >= 30 * u, f1 = Math.round(Math.min(15 * u, rh * 0.62)), f2 = Math.round(11.5 * u);
    // Was in jeder Zeile steht. Gezeichnet wird nur, wenn sich etwas ändert, sonst wird das fertige Bild aufgeklebt
    var rows = list.map(function (b) {
      var lv = trimLevel(b), stx = statusText(b), o = { c: b.color, on: b.connected, team: state.teams ? TEAMS[b.team].c : '', pts: '★ ' + b.total, n: b.name, txt: '', col: '#b9d4ee', bar: '' };
      if (!b.connected) o.txt = 'getrennt';
      else if (stx) { o.txt = stx; o.col = '#ffd166'; }
      else if (lv === 2) { o.txt = b.trim.hint; o.col = b.trim.ok ? '#7be0a2' : '#ff9a8a'; }
      else if (lv === 1 && !b.parked) o.bar = scaleColor(Math.round(trimQ(b) * 12) / 12, false); // Farbskala: Balken von rot bis grün
      else o.txt = b.trim.course;
      return o;
    });
    var H = list.length * rh + 2 * pad, k = view.u * view.dpr, key = [k, u, w, rh, two].join() + JSON.stringify(rows);
    var tc = performance.now();
    if (cards.key !== key && (!cards.key || !cards.L || tc - cards.t > 140)) { // höchstens 7-mal pro Sekunde, schneller liest es niemand
      cards.t = tc;
      var cwP = Math.ceil(w * k), chP = Math.ceil(H * k);
      cards.key = key;
      if (!cards.L || cards.L.w !== cwP || cards.L.h !== chP) cards.L = layer(cwP, chP);
      var big = ctx; ctx = cards.L.x;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cwP, chP); ctx.setTransform(k, 0, 0, k, 0, 0);
      box(0, 0, w, H, 12 * u, 'rgba(8,24,42,.62)');
      rows.forEach(function (o, i) {
        var yy = pad + i * rh, tx = 16 * u;
        ctx.globalAlpha = o.on ? 1 : 0.45;
        ctx.fillStyle = o.c; rr(6 * u, yy + 3 * u, 5 * u, rh - 6 * u, 2.5 * u); ctx.fill();
        if (o.team) { ctx.fillStyle = o.team; ctx.beginPath(); ctx.arc(tx + 4 * u, yy + (two ? rh * 0.3 : rh / 2), 4 * u, 0, 7); ctx.fill(); tx += 12 * u; }
        ctx.font = '700 ' + Math.round(f1 * 0.9) + FONT; ctx.textBaseline = 'middle';
        var pw = ctx.measureText(o.pts).width, y1 = two ? yy + rh * 0.3 : yy + rh / 2;
        ctx.textAlign = 'right'; ctx.fillStyle = '#ffd166'; ctx.fillText(o.pts, w - 8 * u, y1);
        ctx.save(); ctx.beginPath(); ctx.rect(0, yy, w - pw - 16 * u, rh); ctx.clip();
        ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.font = '700 ' + f1 + FONT;
        ctx.fillText(o.n, tx, y1);
        ctx.restore();
        if (two) {
          var y2 = yy + rh * 0.72;
          ctx.save(); ctx.beginPath(); ctx.rect(0, yy, w - 6 * u, rh); ctx.clip();
          if (o.bar) { ctx.fillStyle = o.bar; rr(tx, y2 - 4 * u, w - tx - 12 * u, 8 * u, 4 * u); ctx.fill(); }
          else { ctx.font = '500 ' + f2 + FONT; ctx.textAlign = 'left'; ctx.fillStyle = o.col; ctx.fillText(o.txt, tx, y2); }
          ctx.restore();
        }
        ctx.globalAlpha = 1;
      });
      ctx = big;
    }
    ctx.drawImage(cards.L.c, Math.round(x * k) / k, Math.round(y * k) / k, cards.L.w / k, cards.L.h / k);
  }

  function draw() {
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    if (state.cal) { // Kalibrieren deckt alles zu
      var cwK = view.cw, chK = view.ch;
      ctx.save(); ctx.scale(view.u, view.u); view.cw = cwK / view.u; view.ch = chK / view.u; drawCal(); view.cw = cwK; view.ch = chK; ctx.restore();
      return;
    }
    var list, windDir = state.wind.dir, rp = state.replay;
    if (rp && rec.length) {
      // Wiederholung: Boote aus der Aufzeichnung, Kursspur bis zum gezeigten Moment
      var idx = Math.min(rec.length - 1, Math.floor(rp.f)), snap = rec[idx];
      windDir = snap.w;
      list = snap.b.map(function (s) {
        var tr = [];
        for (var k = 0; k <= idx; k += 2) {
          var e = rec[k].b;
          for (var q = 0; q < e.length; q++) if (e[q][0] === s[0]) { tr.push(e[q][1], e[q][2]); break; }
        }
        return { id: s[0], x: s[1], y: s[2], hdg: s[3], boom: s[4], rudder: s[5], color: s[8], name: s[9], parked: !!s[10],
          connected: true, track: tr, trim: { state: s[6], eff: s[7] } };
      });
    } else list = Array.from(state.boats.values());

    var P = state.pirate, pb = P && !rp ? { id: '_pirat', pirate: true, hunter: true, x: P.x, y: P.y, hdg: P.hdg, boom: P.boom || 0, rudder: 0, color: '#1b1b1b', name: 'Pirat',
      connected: true, trimHelp: 0, trim: { state: P.luff ? 'luff' : 'good', eff: 1 } } : null;
    var jobs = list.concat(pb || []).map(function (b) { return { key: 'b' + b.id, x: b.x, y: b.y, r: boatR(b), fn: function () { drawBoatBody(b); } }; });
    if (!rp) critters.forEach(function (c, i) { jobs.push({ key: 'tier' + i, x: c.x, y: c.y, r: c.k === 'fish' ? 80 : 46, fn: function () { drawCritter(c); } }); });
    state.flashes.forEach(function (f, i) { jobs.push({ key: 'blitz' + i, x: f.x, y: f.y, r: 20 + f.t * 110, fn: function () { drawFlash(f); } }); });
    cellsDraw(jobs);

    drawWater(windDir);
    ctx.save();
    ctx.translate(view.ox, view.oy); ctx.scale(view.s, view.s);
    ctx.beginPath(); ctx.rect(0, 0, W.w, W.h); ctx.clip();
    if (state.mode === 'licht' && !rp) drawNight(list);
    if (state.mode === 'malen' && !rp) drawArt(list);
    if (state.help.tracks || rp) drawTraces(list, !!rp);
    else { trace = null; list.forEach(drawTrack); }
    drawMarks();
    if (!rp) drawCritters();
    var dim = !rp && state.spot && state.boats.has(state.spot);
    list.forEach(function (b) { drawBoat(b, windDir, dim); });
    if (pb) drawBoat(pb, windDir, dim);
    ctx.restore();
    // ab hier in „Full-HD-Punkten“: view.cw und view.ch sind so lange um view.u kleiner
    var cw0 = view.cw, ch0 = view.ch;
    ctx.scale(view.u, view.u); view.cw = cw0 / view.u; view.ch = ch0 / view.u;
    drawHud(windDir);
    drawCards();
    if (state.sys && state.sys.state === 'busy' && state.sys.msg) { // Update läuft: auch am Beamer zeigen
      ctx.font = '700 22' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var ub = state.sys.msg + ' Bitte nicht ausstecken.', uw = ctx.measureText(ub).width + 40;
      box((view.cw - uw) / 2, view.ch - 64, uw, 46, 12, 'rgba(8,24,42,.92)');
      ctx.fillStyle = '#ffd166'; ctx.fillText(ub, view.cw / 2, view.ch - 41);
    }
    drawNetz();
    if (state.diag) drawDiag();
    view.cw = cw0; view.ch = ch0;
  }

  // ------------------------------------------------------------------ Fernbedienungen: gleichmäßig abspielen
  // Die Fernbedienung funkt bis zu 30 Werte pro Sekunde (bis 12/2026: 50), das Bild läuft mit 60. Dazu kommen die Werte über USB,
  // Server und Browser mal ein paar Millisekunden früher, mal später an. Würde das Spiel einfach den neuesten Wert
  // nehmen, bewegt sich die Pinne in ungleichmäßigen kleinen Rucken. Darum trägt der Empfänger in jedes Paket ein,
  // wann es angekommen ist, und das Spiel spielt die Werte genau in diesem Takt ab, um ein paar Millisekunden
  // versetzt und dazwischen gleitend. Der Versatz passt sich selbst an: so klein, wie es die Schwankung erlaubt.
  var RQ_MIN = 6, RQ_MAX = 60; // Versatz in ms (Grenzen); seit 17.12.2026 60 statt 40, weil die Werte alle 30-40 ms kommen
  // Handys (seit 18.12.2026): gleiche Technik, der Zeitstempel kommt vom Handy. Vorher sprang die Pinne mit jedem Wert, also
  // nur in jedem zweiten Bild. Im WLAN schwankt die Laufzeit stärker als über Funk und USB, darum eine höhere Grenze.
  var RQ_MAX_HANDY = 100;
  var rqStat = { jit: 0, late: 0 };
  function remoteIn(b, r, sh, ts) {
    var now = performance.now(), q = b.rq || (b.rq = []);
    if (q.length && ts < q[q.length - 1].t) q.length = 0; // Empfänger neu gestartet: von vorn
    var d = now - ts;
    // Zeitsprung (Server oder Empfänger neu gestartet, Opti lange weg): Uhrenabstand neu bestimmen
    if (b.rqOff != null && (d - b.rqOff > 1000 || d - b.rqOff < -1000)) { b.rqOff = null; b.rqJit = 0; b.rqPt = null; q.length = 0; }
    // Uhrenabstand Empfänger -> Browser: der kleinste je gesehene Abstand (schnellste Ankunft), langsam nachgeführt,
    // falls die beiden Uhren nicht ganz gleich schnell laufen
    if (b.rqOff == null || d < b.rqOff) b.rqOff = d; else b.rqOff += 0.02;
    var j = d - b.rqOff; // so viel später als die schnellste Ankunft
    // Bedarf: Zum gleitenden Abspielen muss jeder Wert schon da sein, wenn der vorige gezeigt wird. Also braucht
    // der Versatz Abstand zum vorigen Wert plus Verspätung (nur solange gerade bewegt wird; in Ruhe kommt nur
    // alle 100 ms ein Lebenszeichen mit demselben Wert, da ist Warten egal). Fällt langsam wieder ab.
    // Nur Schritte, die man sieht (mehr als 1 % des Wegs), zählen: bei langsamer Bewegung kommen die Werte in
    // größeren Abständen, aber mit winzigen Änderungen; kurz Anhalten fällt da nicht auf (sonst wäre der Versatz
    // unnötig groß, gemessen am Trainer-Laptop: oft 40 ms).
    var last = q.length ? q[q.length - 1] : null, dtS = last ? ts - last.t : 999;
    if (!b.remote) {
      // Uhr vom Handy stand kurz (Bildschirm aus, anderes Programm): kommen 1 s lang alle Werte „zu spät“, stimmt der
      // Uhrenabstand nicht mehr. Dann neu bestimmen, sonst würde so lange nichts geglättet.
      b.rqN = (b.rqN || 0) + 1; b.rqLo = b.rqN === 1 ? j : Math.min(b.rqLo, j);
      if (b.rqN >= 30) {
        if (b.rqLo > 40) { b.rqOff += b.rqLo; j -= b.rqLo; b.rqJit = 0; }
        b.rqN = 0;
      }
      j = Math.min(j, RQ_MAX_HANDY);
      // In Ruhe sendet das Handy nur alle 500 ms. Damit die erste Bewegung danach nicht auf die ganze Pause verteilt wird:
      if (last && dtS > 70) { q.push({ t: ts - 33, r: last.r, s: last.s }); dtS = 33; }
    }
    var sichtbar = last && (Math.abs(r - last.r) > 0.01 || Math.abs(sh - last.s) > 0.01);
    b.rqJit = Math.max(j + (dtS <= 70 && sichtbar ? dtS : 0), (b.rqJit || 0) - 0.08);
    rqStat.jit = Math.max(rqStat.jit, j);
    if (b.rqPt != null && ts < b.rqPt) { rqStat.late++; b.rqLateAt = now; } // kam erst an, als er schon hätte gezeigt werden sollen
    q.push({ t: ts, r: r, s: sh });
    if (q.length > 64) q.splice(0, q.length - 64);
    if (b.rqDelay == null) b.rqDelay = RQ_MIN + 10;
  }
  function remotePlay(now) {
    state.boats.forEach(function (b) {
      var q = b.rq;
      if (!q || !q.length) return;
      // Versatz: knapp über der gemessenen Schwankung. Steigt höchstens 1 ms pro Bild (dann läuft es kurz minimal
      // langsamer, ohne Rückwärtsruck), fällt sehr langsam
      var want = clamp(b.rqJit - 8, RQ_MIN, b.remote ? RQ_MAX : RQ_MAX_HANDY); // knapp unter dem Bedarf: ganz selten ein Bild ohne Bewegung, dafür weniger Verzögerung
      b.rqDelay += clamp(want - b.rqDelay, -0.05, 1);
      var pt = now - b.rqOff - b.rqDelay;
      if (b.rqPt != null && pt < b.rqPt) pt = b.rqPt; // nie rückwärts
      b.rqPt = pt;
      while (q.length > 2 && q[1].t <= pt) q.shift();
      var a = q[0], c = q[1];
      if (!c || pt <= a.t) { b.inR = a.r; b.inS = a.s; }
      else if (pt >= c.t) { b.inR = c.r; b.inS = c.s; } // nichts Neueres da (in Ruhe normal): letzten Wert halten
      else { var f = (pt - a.t) / (c.t - a.t); b.inR = a.r + (c.r - a.r) * f; b.inS = a.s + (c.s - a.s) * f; }
    });
  }
  // einmal pro Sekunde an den Server fürs Protokoll (opti-diagnose.txt): Bildrate, längste Bildpause, Schwankung
  var spielStat = { frames: 0, frame: 0, last: 0, t0: 0, work: 0, min: 1e9, info: null };
  function spielDiag(now) {
    if (spielStat.last) { spielStat.frame = Math.max(spielStat.frame, now - spielStat.last); if (now - spielStat.last > 3) spielStat.min = Math.min(spielStat.min, now - spielStat.last); }
    spielStat.last = now; spielStat.frames++;
    if (!spielStat.t0) spielStat.t0 = now;
    if (now - spielStat.t0 < 1000) return;
    spielStat.info = { fps: Math.round(spielStat.frames * 1000 / (now - spielStat.t0)), max: Math.round(spielStat.frame), ms: Math.round(spielStat.work / spielStat.frames * 10) / 10, w: canvas.width, h: canvas.height }; // fürs Trainer-Menü, Reiter Pi
    var n = 0, buf = 0;
    state.boats.forEach(function (b) { if (b.remote && b.rq && b.connected) { n++; buf = Math.max(buf, b.rqDelay || 0); } });
    if (n) wsSend({ to: 'optis', t: 'diagSpiel', fps: spielStat.frames * 1000 / (now - spielStat.t0), frame: spielStat.frame, n: n,
      jit: rqStat.jit, buf: buf, late: rqStat.late });
    grobCheck(now, spielStat.frames * 1000 / (now - spielStat.t0), spielStat.min);
    spielStat.frames = 0; spielStat.frame = 0; spielStat.work = 0; spielStat.min = 1e9; spielStat.t0 = now; rqStat.jit = 0; rqStat.late = 0;
  }

  // ------------------------------------------------------------------ Fernbedienungen: Diagnose (Taste D)
  // Zeigt je Fernbedienung, wie viele Werte pro Sekunde im Spiel ankommen, die längste Lücke dazwischen und den
  // Funkverlust. Kommen die Werte gebündelt (große Lücken trotz vieler Werte), liegt es an USB/Treiber/Laptop.
  function diagIn(b) {
    var now = performance.now(), d = b.diag || (b.diag = { last: now, gaps: [] });
    d.gaps.push([now, now - d.last]); d.last = now;
    while (d.gaps.length && now - d.gaps[0][0] > 2000) d.gaps.shift();
  }
  // grobe Einschätzung, wo die Lücke entsteht (nur aussagekräftig, solange bewegt wird)
  function diagGuess(o, b) {
    if (o && o.wk) return '  →  Wackelkontakt an der ' + o.wk + ' (wird abgefangen; Lötstellen und Kabel am Poti prüfen)';
    if (!o || o.hz < 18) return '';
    var lag = (state.optis && state.optis.lag) || 0;
    if (o.hang != null && o.hang > 40) return '  →  Fernbedienung hängt (' + o.hang + ' ms)';
    if (o.wait != null && o.wait > 60) return '  →  Empfänger staut (' + o.wait + ' ms)';
    if (lag > 60) return '  →  Spiel-Server hängt (' + lag + ' ms)';
    // in Ruhe sendet die Fernbedienung nur alle ca. 100 ms; erst darüber ist eine Lücke ein Fehler
    // Lücke im Empfänger: der Funk kam nicht durch (Störung, zu schwacher Empfang). Ohne Verlust kamen die Werte
    // nur verspätet an (Fernbedienung hat wiederholt), sonst gingen welche verloren
    if (o.gRx != null && o.gRx > 130) return '  →  Funk gestört: ' + (o.loss > 5 ? 'Pakete gehen verloren' : 'Werte kommen verspätet') + ' (Lücke ' + o.gRx + ' ms)';
    if (o.gPc > Math.max(o.gRx || 20, 100) + 60) return '  →  USB-Treiber am PC hält Werte zurück';
    if (diagFrameMax > 100) return '  →  Bild ruckelt (' + Math.round(diagFrameMax) + ' ms)';
    if (b && b.rqLateAt && performance.now() - b.rqLateAt < 2000) return '  →  Browser kommt nicht hinterher (Werte kamen zu spät)';
    return '  →  in Ordnung';
  }
  var diagFrameLast = 0, diagFrameMax = 0, diagFrames = [];
  function diagFrame(now) { // längste Pause zwischen zwei Bildern in den letzten 2 s
    if (diagFrameLast) diagFrames.push([now, now - diagFrameLast]);
    diagFrameLast = now;
    while (diagFrames.length && now - diagFrames[0][0] > 2000) diagFrames.shift();
    diagFrameMax = 0;
    for (var i = 0; i < diagFrames.length; i++) diagFrameMax = Math.max(diagFrameMax, diagFrames[i][1]);
  }
  function drawDiag() {
    var rows = [];
    state.boats.forEach(function (b) {
      if (!b.remote) return;
      var d = b.diag, now = performance.now(), n = 0, mx = 0;
      if (d) d.gaps.forEach(function (g) { if (now - g[0] <= 2000) { n++; mx = Math.max(mx, g[1]); } });
      var o = ((state.optis && state.optis.list) || []).filter(function (x) { return x.id === b.id; })[0];
      // längste Lücke an drei Stellen: im Empfänger (Funk/Fernbedienung), am PC (USB), im Spiel (Browser)
      rows.push(b.name + ':  Funk ' + (o ? o.hz : '?') + '/s, Verlust ' + (o ? o.loss || 0 : '?') + ' %  ·  längste Lücke: Empfänger ' +
        (o && o.gRx != null ? o.gRx + ' ms' : '–') + ', PC ' + (o ? o.gPc + ' ms' : '?') + ', Spiel ' + Math.round(mx) + ' ms' +
        (o && o.hang != null ? '  ·  hing: Fernbedienung ' + o.hang + ' ms' : '') +
        (o && o.wait != null ? ', Empfänger ' + o.wait + ' ms' : '') +
        (state.optis && state.optis.lag != null ? ', Server ' + state.optis.lag + ' ms' : '') +
        (b.rq ? ', Puffer ' + Math.round(b.rqDelay || 0) + ' ms' : '') +
        '  ·  Pinne ' + Math.round(b.inR * 80) + '°, Schot ' + b.inS.toFixed(2) + diagGuess(o, b));
    });
    if (!rows.length) rows.push('Keine Fernbedienung verbunden');
    rows.push('Bild: längste Pause ' + Math.round(diagFrameMax) + ' ms (normal 17 ms)');
    var x = 16, h = 22, y = view.ch - view.barH - 16 - rows.length * h - 26;
    box(x - 8, y - 8, 900, rows.length * h + 40, 10, 'rgba(8,24,42,.88)');
    ctx.font = '600 15' + FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillStyle = '#ffd166';
    ctx.fillText('Diagnose (Taste D) – beim Bewegen: Funk um 30/s, Verlust 0 %, Lücken unter 60 ms', x, y);
    ctx.font = '500 14' + FONT; ctx.fillStyle = '#e6f0fa';
    rows.forEach(function (r, i) { ctx.fillText(r, x, y + 24 + i * h); });
  }

  // ------------------------------------------------------------------ Fernbedienungen kalibrieren
  // Der Trainer geht Schritt für Schritt durch, ganz ohne Zeitdruck: alle Fernbedienungen in die angesagte
  // Stellung bringen, dann „Weiter" (Trainer-Menü, Enter am Laptop oder Klick). Der Server merkt sich bei jedem
  // Schritt die Rohwerte und rechnet daraus Mitte, Anschläge und Richtung (egal, wie herum die Potis sitzen).
  var CAL_STEPS = [
    { k: 'pM', w: 'p', a: 'Pinne gerade (Mitte)', b: 'bei allen Fernbedienungen' },
    { k: 'pL', w: 'p', a: 'Pinne ganz nach links (Backbord)', b: 'bis zum Anschlag, von hinten gesehen' },
    { k: 'pR', w: 'p', a: 'Pinne ganz nach rechts (Steuerbord)', b: 'bis zum Anschlag, von hinten gesehen' },
    { k: 'sD', w: 's', a: 'Schot ganz dicht', b: 'Schieber ganz nach hinten (zum Heck)' },
    { k: 'sA', w: 's', a: 'Schot ganz auf', b: 'Schieber ganz nach vorn (zum Bug)' },
  ];
  function calStart() {
    if (state.cal) return;
    state.cal = { i: 0, wasPaused: state.paused, result: null, saving: false, t: 0 };
    state.paused = true;
    wsSend({ to: 'optis', t: 'calStart' });
    syncPanel();
  }
  function calStop() {
    if (!state.cal) return;
    if (!state.cal.result) wsSend({ to: 'optis', t: 'calCancel' });
    state.paused = state.cal.wasPaused;
    state.cal = null;
    syncPanel();
  }
  function calNext() {
    var c = state.cal, now = Date.now();
    if (!c) return;
    if (now - (c.lastNext || 0) < 700) return; // versehentlich doppelt getippt
    c.lastNext = now;
    if (c.result) { calStop(); return; } // „Fertig" schließt
    if (c.saving) return;
    wsSend({ to: 'optis', t: 'calMark', k: CAL_STEPS[c.i].k });
    c.i++;
    if (c.i >= CAL_STEPS.length) { c.saving = true; c.t = 3; wsSend({ to: 'optis', t: 'calSave' }); }
  }
  function calBack() {
    var c = state.cal;
    if (c && !c.saving && !c.result && c.i > 0) c.i--;
  }
  function calUpdate(dt) {
    var c = state.cal;
    if (c.saving && !c.result) { c.t -= dt; if (c.t <= 0) c.result = { ok: [], bad: [], fail: true }; } // Server antwortet nicht
  }
  function calInfo() { // für das Trainer-Menü
    var c = state.cal;
    if (!c) return 0;
    if (c.result) return { done: 1, text: c.result.fail ? 'Keine Antwort vom Spiel-Server' : 'Fertig: ' + (c.result.ok.join(', ') || 'nichts übernommen') + (c.result.bad.length ? ' · nicht übernommen: ' + c.result.bad.join(', ') : '') };
    if (c.saving) return { text: 'Wird gespeichert …' };
    var st = CAL_STEPS[c.i];
    return { i: c.i + 1, n: CAL_STEPS.length, text: st.a, sub: st.b };
  }
  function drawCal() {
    var c = state.cal, cw = view.cw, ch = view.ch;
    ctx.fillStyle = '#071424'; ctx.fillRect(0, 0, cw, ch);
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.font = '800 36' + FONT; ctx.fillStyle = '#fff'; ctx.fillText('Fernbedienungen kalibrieren', cw / 2, ch * 0.07);
    var list = (state.optis && state.optis.list) || [];
    var y = ch * 0.07 + 60;
    if (c.result) {
      var r = c.result;
      ctx.font = '700 30' + FONT;
      if (r.fail) { ctx.fillStyle = '#ff9a8a'; ctx.fillText('Keine Antwort vom Spiel-Server', cw / 2, y + 40); }
      else {
        ctx.fillStyle = '#7be0a2'; ctx.fillText(r.ok.length ? 'Gespeichert: ' + r.ok.join(', ') : 'Nichts übernommen', cw / 2, y + 40);
        if (r.bad.length) {
          ctx.font = '600 22' + FONT; ctx.fillStyle = '#ff9a8a';
          ctx.fillText('Nicht übernommen (bleibt wie vorher): ' + r.bad.join(', '), cw / 2, y + 90);
        }
      }
      ctx.font = '500 18' + FONT; ctx.fillStyle = '#b9d4ee';
      ctx.fillText('Enter, Klick oder „Fertig" im Trainer-Menü schließt', cw / 2, y + 140);
      return;
    }
    if (c.saving) { ctx.font = '700 30' + FONT; ctx.fillStyle = '#fff'; ctx.fillText('Wird gespeichert …', cw / 2, y + 40); return; }
    var st = CAL_STEPS[c.i];
    ctx.font = '600 20' + FONT; ctx.fillStyle = '#ffd166'; ctx.fillText('Schritt ' + (c.i + 1) + ' von ' + CAL_STEPS.length, cw / 2, y);
    ctx.font = '800 42' + FONT; ctx.fillStyle = '#fff'; ctx.fillText(st.a, cw / 2, y + 34);
    ctx.font = '600 24' + FONT; ctx.fillStyle = '#cfe3f7'; ctx.fillText(st.b, cw / 2, y + 88);
    // je Fernbedienung ein Balken mit dem Rohwert, damit man sieht, dass sich etwas bewegt
    var top = y + 140, rowH = Math.min(40, (ch - top - 80) / Math.max(1, list.length)), bw = Math.min(520, cw * 0.4);
    var x0 = cw / 2 - bw / 2 + 90;
    ctx.textBaseline = 'middle';
    if (!list.length) { ctx.font = '600 22' + FONT; ctx.fillStyle = '#ff9a8a'; ctx.textAlign = 'center'; ctx.fillText('Keine Fernbedienung verbunden', cw / 2, top + 20); }
    list.forEach(function (o, i) {
      var yy = top + i * rowH + rowH / 2, raw = st.w === 'p' ? o.rp : o.rs, f = Math.max(0, Math.min(1, raw / 4095));
      ctx.font = '600 20' + FONT; ctx.fillStyle = '#fff'; ctx.textAlign = 'right'; ctx.fillText(o.name, x0 - 16, yy);
      box(x0, yy - 8, bw - 90, 16, 8, 'rgba(255,255,255,.12)');
      ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(x0 + f * (bw - 90), yy, 10, 0, 7); ctx.fill();
      ctx.font = '500 15' + FONT; ctx.fillStyle = '#b9d4ee'; ctx.textAlign = 'left'; ctx.fillText(String(raw), x0 + bw - 80, yy);
    });
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.font = '600 20' + FONT; ctx.fillStyle = '#7be0a2';
    ctx.fillText('Wenn alle so stehen: „Weiter" im Trainer-Menü oder Enter am Laptop', cw / 2, ch - 64);
    ctx.font = '500 16' + FONT; ctx.fillStyle = '#b9d4ee';
    ctx.fillText('Rücktaste: einen Schritt zurück · Esc: abbrechen', cw / 2, ch - 34);
  }

  // ------------------------------------------------------------------ Schleife
  // Seit 18.12.2026 rechnet jedes Bild genau die Zeit, die seit dem vorigen vergangen ist (in Schritten bis etwa 1/60 s).
  // Vorher waren die Schritte fest 1/60 s lang. Zeigt der Bildschirm nicht genau 60 Bilder pro Sekunde, bekam dadurch mal
  // ein Bild keinen und das nächste zwei Schritte: Die Boote zuckten (am Pi gesehen).
  var last = 0, STEP = 1 / 60;
  function frame(now) {
    var dt = Math.min(0.1, (now - last) / 1000 || 0), w0 = performance.now();
    last = now;
    if (state.cal) calUpdate(dt);
    if (state.diag) diagFrame(now);
    spielDiag(now);
    var run = !state.replay && !state.paused && state.started && dt > 0;
    if (!run) remotePlay(now);
    if (state.replay) {
      state.replay.f += dt * 20; // doppelte Geschwindigkeit
      if (state.replay.f >= rec.length) { state.replay = null; syncPanel(); }
    } else if (run) {
      var n = Math.max(1, Math.ceil(dt / STEP - 0.25)), h = dt / n;
      for (var i = 1; i <= n; i++) { remotePlay(now - (dt - i * h) * 1000); step(h); }
    }
    draw();
    spielStat.work += performance.now() - w0;
    requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------------ Bedienung
  function toggle(btn, on) { var e = $(btn); if (e) e.className = on ? 'on' : ''; }
  function syncPanel() {
    Array.prototype.forEach.call($('modes').children, function (b) {
      b.className = b.getAttribute('data-mode') === state.mode ? 'on' : '';
    });
    $('btnRace').hidden = !isRace();
    $('rowFangen').hidden = state.mode !== 'fangen';
    $('rowEnc').hidden = state.mode !== 'ausweichen';
    $('rowCourse').hidden = state.mode !== 'dreieck';
    $('btnCourse').textContent = 'Kurs: ' + COURSES[state.course].n;
    $('btnBotLvl').textContent = 'Computer-Boote: ' + BOT_LV[state.botLevel];
    $('btnClass').textContent = 'Boote: ' + HULL.pl;
    $('lblHunters').textContent = 'Jäger: ' + state.hunters;
    $('rowCoins').hidden = state.mode !== 'sammeln';
    $('rowArt').hidden = state.mode !== 'malen';
    $('lblArt').textContent = 'Form: ' + ART[state.artShape % ART.length].n;
    $('rowLight').hidden = state.mode !== 'licht';
    toggle('btnLightsOut', state.lightsOut);
    $('lblCoins').textContent = 'Tonnen: ' + state.coinN;
    toggle('btnEasy', state.encEasy);
    toggle('btnInner', state.encInner);
    toggle('btnPause', state.paused); toggle('btnAutoGust', state.autoGusts); toggle('btnShift', state.autoShift);
    toggle('btnCone', state.help.cone); toggle('btnHints', state.help.trim > 0); toggle('btnTracks', state.help.tracks); toggle('btnLay', state.help.lay);
    $('btnHints').textContent = 'Trimm-Hilfe: ' + TRIM_NAMES[state.help.trim];
    toggle('btnTeams', state.teams); toggle('btnPenalty', state.penalties); toggle('btnDirty', state.dirtyAir); toggle('btnReplay', !!state.replay);
    toggle('btnQr', state.showQr); toggle('btnSound', !ton.aus); $('btnSound').textContent = ton.aus ? 'Ton ist aus (M)' : 'Ton (M)'; toggle('btnCalib', !!state.cal);
    $('btnTack').textContent = 'Wenden und Halsen: ' + (state.easyTack ? 'leicht' : 'echt');
    $('joins').hidden = !state.showQr || !!state.cal;
    $('btnTrainer').hidden = trainerCount > 0 || kiosk; // Trainer-Handy verbunden: Knopf am Beamer ausblenden
  }
  var botN = 0;
  var BOT_NAMES = ['Lena', 'Ben', 'Mia', 'Ida', 'Max', 'Paul', 'Lotta', 'Finn', 'Hanna', 'Jonas']; // keine Namen der Optis
  var ACTIONS = {
    pause: function () { state.paused = !state.paused; },
    reset: function () { placeAll(); },
    race: startRace,
    windL: function () { state.wind.base = wrap(state.wind.base - 15 * D); },
    windR: function () { state.wind.base = wrap(state.wind.base + 15 * D); },
    windDown: function () { state.wind.speed = Math.max(4, state.wind.speed - 2); },
    windUp: function () { state.wind.speed = Math.min(20, state.wind.speed + 2); },
    gust: sendGust,
    autoGust: function () { state.autoGusts = !state.autoGusts; state.nextGust = 2; },
    autoShift: function () { state.autoShift = !state.autoShift; if (!state.autoShift) state.fronts.length = 0; },
    hCone: function () { state.help.cone = !state.help.cone; },
    hHints: function () { state.help.trim = (state.help.trim + 2) % 3; }, // Text -> Farbe -> aus
    hTracks: function () { state.help.tracks = !state.help.tracks; },
    hLay: function () { state.help.lay = !state.help.lay; },
    clearTracks: function () { state.boats.forEach(function (b) { b.track = []; }); },
    teams: function () {
      state.teams = !state.teams;
      players().forEach(function (b, i) { b.team = i % 2; });
    },
    dirty: function () { state.dirtyAir = !state.dirtyAir; if (!state.dirtyAir) state.boats.forEach(function (b) { b.airLoss = 0; b.airBy = null; }); },
    penalty: function () {
      state.penalties = !state.penalties;
      if (!state.penalties) state.boats.forEach(function (b) { b.penalty = false; });
    },
    replay: function () { state.replay = state.replay ? null : rec.length > 10 ? { f: 0 } : null; },
    zero: function () { savedTotals = {}; state.boats.forEach(function (b) { b.total = 0; b.score = 0; }); saveTotals(); },
    artNext: function () { state.artShape = (state.artShape + 1) % ART.length; if (state.mode === 'malen') newArt(); },
    artReset: function () { if (state.mode === 'malen') newArt(); },
    lightsOut: function () { state.lightsOut = !state.lightsOut; if (state.mode === 'licht') state.lights.forEach(function (L) { L.t = state.t; }); },
    coinUp: function () { state.coinN = Math.min(6, state.coinN + 1); if (state.mode === 'sammeln') fillCoins(); },
    coinDown: function () { state.coinN = Math.max(1, state.coinN - 1); if (state.mode === 'sammeln') fillCoins(); },
    hunterUp: function () { state.hunters = Math.min(5, state.hunters + 1); if (state.mode === 'fangen') fixHunters(false); },
    hunterDown: function () { state.hunters = Math.max(1, state.hunters - 1); if (state.mode === 'fangen') fixHunters(false); },
    encEasy: function () { state.encEasy = !state.encEasy; },
    encInner: function () { state.encInner = !state.encInner; },
    tack: function () { state.easyTack = !state.easyTack; applyTack(); },
    course: function () { setCourse(COURSE_ORDER[(COURSE_ORDER.indexOf(state.course) + 1) % COURSE_ORDER.length]); },
    botLvl: function () { state.botLevel = (state.botLevel + 1) % 3; },
    boatClass: function () { setBoatClass(state.boatClass === 'opti' ? 'ilca' : 'opti'); },
    qr: function () { state.showQr = !state.showQr; },
    sound: function () { ton.aus = !ton.aus; setTon(); if (!ton.aus) { lastDing = 0; ding(); } },
    kb: function () {
      if (state.boats.has('kb')) removeBoat('kb'); else addBoat('kb', 'Tastatur', 'kb');
    },
    bot: function () {
      if (players().length >= 10) return;
      addBoat('bot' + botN, BOT_NAMES[botN % BOT_NAMES.length], 'bot'); botN++;
    },
    noBots: function () { state.boats.forEach(function (b) { if (b.kind === 'bot' && !b.leader) removeBoat(b.id); }); },
    calib: function () { if (state.cal) calStop(); else calStart(); },
    calNext: function () { calNext(); },
    calBack: function () { calBack(); },
    full: function () {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
    },
    panel: function () { $('panel').hidden = !$('panel').hidden; },
  };
  function act(name) { if (ACTIONS[name]) { ACTIONS[name](); syncPanel(); } }

  GROUPS.forEach(function (g) {
    var h = document.createElement('h4'); h.textContent = g.n; $('modes').appendChild(h);
    g.m.forEach(function (k) {
      var b = document.createElement('button');
      b.textContent = MODES[k].name; b.setAttribute('data-mode', k);
      b.addEventListener('click', function () { setMode(k); });
      $('modes').appendChild(b);
    });
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-act]'), function (b) {
    b.addEventListener('click', function () { act(b.getAttribute('data-act')); b.blur(); });
  });
  $('btnTrainer').addEventListener('click', function () { act('panel'); });
  $('startOverlay').addEventListener('click', start);
  canvas.addEventListener('click', function () { if (state.cal) calNext(); }); // Klick aufs Bild = Weiter beim Kalibrieren

  function start() {
    if (state.started) return;
    state.started = true;
    $('startOverlay').hidden = true;
    try { audio = new (window.AudioContext || window.webkitAudioContext)(); master = audio.createGain(); master.gain.value = tonGain(); master.connect(audio.destination); } catch (e) {}
  }
  window.addEventListener('keydown', function (e) {
    if (e.key.indexOf('Arrow') === 0) { keys[e.key] = true; e.preventDefault(); return; }
    if (e.repeat) return;
    if (!state.started) { start(); return; }
    var k = e.key.toLowerCase();
    if (state.cal) { // während der Kalibrierung nur diese Tasten
      if (e.key === 'Escape') calStop();
      else if (e.key === 'Enter' || e.key === ' ') { calNext(); e.preventDefault(); }
      else if (e.key === 'Backspace') { calBack(); e.preventDefault(); }
      return;
    }
    if (e.key === ' ') { act('pause'); e.preventDefault(); }
    else if (k === 't') act('panel');
    else if (k === 'f') act('full');
    else if (k === 'q') act('qr');
    else if (k === 'm') act('sound');
    else if (k === 'k') act('kb');
    else if (k === 'b') act('gust');
    else if (k === 'r') act('replay');
    else if (k === 'd') state.diag = !state.diag;
  });
  window.addEventListener('keyup', function (e) { keys[e.key] = false; });
  window.addEventListener('resize', resize);

  // Zum Testen: /?demo=6&mode=kreuzen startet sofort mit Computer-Booten
  var qs = new URLSearchParams(location.search);
  var demo = Math.min(10, parseInt(qs.get('demo') || '0', 10) || 0);
  for (var d = 0; d < demo; d++) ACTIONS.bot();
  if (qs.get('course') && COURSES[qs.get('course')]) setCourse(qs.get('course'), true);
  if (qs.get('mode') && MODES[qs.get('mode')]) setMode(qs.get('mode'));
  if (demo || kiosk) start(); // der Pi hat keine Tastatur: gleich loslegen
  if (kiosk) document.documentElement.className = 'kiosk';
  if (qs.get('bot')) state.botLevel = +qs.get('bot');
  if (qs.get('race')) startRace();
  if (qs.get('tracks')) state.help.tracks = true;
  if (qs.get('lay')) state.help.lay = true;
  if (qs.get('gusts')) { state.autoGusts = true; state.nextGust = 0.5; }

  setCourse(state.course, true);
  resize(); syncPanel(); loadInfo(); connect();
  requestAnimationFrame(frame);

  window.__game = { kvr: kvr, critters: critters, state: state, step: step, act: act, setMode: setMode, remoteCmd: remoteCmd, windTurnAt: windTurnAt, sendFront: sendFront, sendGust: sendGust };
})();
