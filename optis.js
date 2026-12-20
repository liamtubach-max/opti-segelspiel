'use strict';
/*
 * Opti-Segelspiel – Anbindung der Opti-Fernbedienungen
 *
 * Der Empfänger (ESP8266 am USB des Laptops) schickt Textzeilen:
 *   #SVK-EMPFAENGER ...      Lebenszeichen
 *   O <mac> <pinne> <schot> [nr] [zeit] [hing] [wartete]  Rohwerte eines Optis (0..4095), nr = laufende Nummer, zeit = Empfangszeit
 *                            im Empfänger (ms, 0..65535); beides fehlt bei älteren Empfängern
 *   N <mac> <name>           Name eines Optis
 *
 * Dieses Modul
 *  - sucht den Empfänger selbst (USB-Seriell-Chips CH340, CP210x, FTDI, PL2303) oder nimmt OPTI_PORT=COM5
 *  - rechnet die Rohwerte mit der Kalibrierung in Pinne (-1 links … +1 rechts) und Schot (0 dicht … 1 auf) um
 *  - meldet jeden Opti wie ein Handy beim Spiel an (join / in / leave)
 *  - speichert die Kalibrierung in optis.json neben server.js
 *
 * Wichtig für ESP8266-Boards (NodeMCU, D1 mini): Beim Öffnen und Schließen des USB-Ports schalten die
 * Steuerleitungen DTR/RTS, und die hängen an Reset und Flash-Taste des ESP. Ständiges Öffnen und Schließen
 * kann ihn in den Flash-Modus schicken, dann ist er bis zum Abziehen „tot". Darum wird hier jeder Port
 * nur einmal geöffnet und offen gelassen, bis der Empfänger antwortet oder der Port verschwindet.
 *
 * Zum Testen ohne Hardware: OPTI_SIM=4 node server.js  (vier simulierte Optis)
 */
const fs = require('fs');
const path = require('path');

// Auf dem Pi liegen Kalibrierung (OPTI_DATA) und Protokolle (OPTI_LOGS, im Arbeitsspeicher, schont die SD-Karte) außerhalb
// des Spiel-Ordners. Sonst alles wie bisher neben server.js.
const DATA_DIR = process.env.OPTI_DATA || __dirname;
const LOG_DIR = process.env.OPTI_LOGS || __dirname;
const CAL_FILE = path.join(DATA_DIR, 'optis.json');
const DIAG_FILE = path.join(LOG_DIR, 'opti-diagnose.txt'); // Protokoll zur Fehlersuche (wird bei 1 MB neu begonnen)
const RAW_FILE = path.join(LOG_DIR, 'opti-rohwerte.csv'); // jedes Paket mit Zeit und Werten (für Excel), ca. 15 Minuten ab Start
const RAW_MAX = 45000; // Zeilen, danach wird nicht mehr mitgeschrieben (rund 2 MB)
const TIMEOUT_MS = 2000; // so lange ohne Paket -> Opti gilt als weg
const DEFAULT_CAL = { pL: 1248, pM: 2048, pR: 2848, sD: 150, sA: 3950 }; // bis kalibriert ist
const USB_VENDORS = { '1a86': 'CH340', '10c4': 'CP210x', '0403': 'FTDI', '067b': 'PL2303' };
// ESP32-C3/S3 mit USB direkt am Chip. So eine Platine steckt auch in jeder Fernbedienung: nur prüfen, wenn kein
// Empfänger mit eigenem USB-Chip (oben) da ist, damit Fernbedienungen, die nur zum Laden am Rechner hängen, in Ruhe bleiben.
const USB_NATIV = { '303a': 'ESP32 USB' };

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

/** Pinne: Rohwert -> -1 (ganz nach links/Backbord) … +1 (ganz nach rechts/Steuerbord) */
function mapPinne(raw, c) {
  const d = raw - c.pM;
  let t;
  if (d === 0) t = 0;
  else if (Math.sign(d) === Math.sign(c.pR - c.pM)) t = d / (c.pR - c.pM);
  else t = -d / (c.pL - c.pM);
  t = clamp(t, -1, 1);
  const dz = 0.04; // kleine Totzone um die Mitte, damit die Pinne gerade wirklich gerade ist
  return Math.abs(t) < dz ? 0 : (Math.sign(t) * (Math.abs(t) - dz)) / (1 - dz);
}
/** Schot: Rohwert -> 0 (ganz dicht) … 1 (ganz auf) */
function mapSchot(raw, c) {
  const s = (raw - c.sD) / (c.sA - c.sD);
  return clamp((s - 0.03) / 0.94, 0, 1); // an beiden Enden ein kleines Stück Anschlag
}

// Kalibrier-Schritte: was gerade gehalten wird
const CAL_KEYS = ['pM', 'pL', 'pR', 'sD', 'sA'];

function createOptis(hooks) {
  // hooks: { join(id, name), input(id, r, s), leave(id), status(obj), log(text) }
  const log0 = hooks.log || ((t) => console.log(t));
  // Protokoll-Datei: alles, was im Startfenster steht, plus jede Sekunde die Messwerte der Fernbedienungen
  // 17.12.2026: gesammelt und zweimal pro Sekunde im Hintergrund geschrieben. Vorher wartete der Server bei jeder Zeile auf
  // die Platte – ausgerechnet wenn viele Fernbedienungen gleichzeitig Lücken hatten, also am meisten Zeilen kamen.
  let diagBuf = '', diagSize = 0, diagBusy = false;
  function diag(text) {
    diagBuf += new Date().toISOString().slice(11, 23) + '  ' + text + '\n';
  }
  function diagWrite() {
    if (!diagBuf || diagBusy) return;
    const chunk = diagBuf;
    diagBuf = '';
    diagBusy = true;
    const neu = diagSize > 1e6;
    diagSize = (neu ? 0 : diagSize) + Buffer.byteLength(chunk);
    (neu ? fs.writeFile : fs.appendFile)(DIAG_FILE, chunk, () => (diagBusy = false));
  }
  setInterval(diagWrite, 500);
  process.on('exit', () => {
    try {
      if (diagBuf) fs.appendFileSync(DIAG_FILE, diagBuf);
    } catch (e) {}
  });
  // die Protokolle vom letzten Start aufheben (…-vorher), damit man zwei Versuche vergleichen kann
  for (const f of [DIAG_FILE, RAW_FILE]) {
    try {
      if (fs.existsSync(f)) fs.renameSync(f, f.replace(/(\.\w+)$/, '-vorher$1'));
    } catch (e) {}
  }
  try {
    fs.writeFileSync(DIAG_FILE, '=== Spiel gestartet ' + new Date().toString() + ' (' + process.platform + ', Node ' + process.version + ') ===\n');
  } catch (e) {}
  const log = (t) => {
    log0(t);
    diag(t);
  };
  // Rohwerte-Mitschrift: jedes Paket eine Zeile, Trennzeichen Semikolon und Dezimalkomma, damit Excel sie direkt öffnet
  const t0 = Date.now();
  let rawOut = null, rawLines = 0;
  try {
    rawOut = fs.createWriteStream(RAW_FILE, { flags: 'w' });
    rawOut.on('error', () => (rawOut = null));
    rawOut.write('Zeit PC ms;Zeit Empfänger ms;Opti;Nr;Pinne roh;Schot roh;Pinne;Schot\n');
  } catch (e) {
    rawOut = null;
  }
  const komma = (x) => String(x).replace('.', ',');
  const optis = new Map(); // mac -> { mac, id, name, rawP, rawS, emaP, emaS, last, joined, sent, n, cal }
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(CAL_FILE, 'utf8')) || {};
  } catch (e) {
    saved = {};
  }
  const conn = { state: 'start', port: '', lastLine: 0, info: '' };
  const calMarks = {}; // mac -> { pM, pL, pR, sD, sA }
  let calActive = false;

  function saveFile() {
    try {
      // erst daneben schreiben, dann umbenennen: zieht jemand mittendrin den Stecker, bleibt die alte Kalibrierung heil
      const fd = fs.openSync(CAL_FILE + '.neu', 'w');
      fs.writeSync(fd, JSON.stringify(saved, null, 2));
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      fs.renameSync(CAL_FILE + '.neu', CAL_FILE);
    } catch (e) {
      log('Kalibrierung konnte nicht gespeichert werden: ' + e.message);
    }
  }
  function isCal(o) {
    return !!(saved[o.mac] && saved[o.mac].cal);
  }
  function calOf(o) {
    return isCal(o) ? saved[o.mac].cal : o.autoCal;
  }
  function uniqueName(o, wanted) {
    const name = String(wanted || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12) || 'Opti';
    const taken = new Set();
    for (const x of optis.values()) if (x !== o && x.joined) taken.add(x.name);
    if (!taken.has(name)) return name;
    for (let k = 2; k < 20; k++) {
      const n = name.slice(0, 10) + ' ' + k;
      if (!taken.has(n)) return n;
    }
    return name;
  }
  function getOpti(mac) {
    let o = optis.get(mac);
    if (!o) {
      o = { mac, id: 'o' + mac, name: '', wanted: '', rawP: 2048, rawS: 2048, emaP: null, emaS: null, last: 0, joined: false,
        sent: { r: 9, s: 9, t: 0 }, n: 0, rate: 0, seq: null, lostN: 0, loss: 0, lastAt: 0, lastRx: null,
        gapPc: 0, gapRx: 0, showPc: 0, showRx: null, autoCal: Object.assign({}, DEFAULT_CAL) };
      optis.set(mac, o);
    }
    return o;
  }

  function onValues(mac, p, s, seq, rxT, hang, wait) {
    const o = getOpti(mac);
    const now = Date.now();
    // Diagnose-Byte der Fernbedienung (der Empfänger schreibt es verdoppelt): Bit 0-5 Hänger in 2 ms,
    // Bit 7 Wackelkontakt an der Pinne, Bit 6 an der Schot
    if (hang != null) {
      const f = Math.round(hang / 2) & 255;
      if (f & 128) { o.wkP = (o.wkP || 0) + 1; o.wkPAt = now; }
      if (f & 64) { o.wkS = (o.wkS || 0) + 1; o.wkSAt = now; }
      hang = (f & 63) * 2;
    }
    if (hang != null) o.hang = Math.max(o.hang || 0, hang);
    if (wait != null && wait < 60000) o.wait = Math.max(o.wait || 0, wait);
    // Lücken messen: im Empfänger (zeigt Funk bzw. Fernbedienung) und hier am PC (zeigt USB/Windows)
    if (o.lastAt) {
      o.gapPc = Math.max(o.gapPc, now - o.lastAt);
      if (now - o.lastAt > 120) {
        const rxGap = rxT != null && o.lastRx != null ? (rxT - o.lastRx + 65536) % 65536 : null;
        diag('  Lücke ' + o.name + ': am PC ' + (now - o.lastAt) + ' ms, im Empfänger ' + (rxGap == null ? '?' : rxGap + ' ms') +
          ', Wartezeit im Empfänger ' + (wait == null ? '?' : wait + ' ms') + ', Nr ' + seq);
        o.burst = { at: now, n: 0, firstRx: rxT };
      }
    }
    // wie viele Zeilen kommen direkt nach einer Lücke auf einmal an?
    if (o.burst && now - o.burst.at < 15) o.burst.n++;
    else if (o.burst) {
      diag('    danach ' + o.burst.n + ' Zeilen innerhalb von 15 ms');
      o.burst = null;
    }
    if (rxT != null && o.lastRx != null) o.gapRx = Math.max(o.gapRx, (rxT - o.lastRx + 65536) % 65536);
    // Empfangszeit fortlaufend machen (der Empfänger zählt nur bis 65535 ms): damit spielt das Spiel die Werte
    // genau im Takt ab, in dem sie gefunkt wurden, egal wie ungleichmäßig sie über USB und Browser ankommen
    if (rxT != null) o.rxMs = o.lastRx == null ? 0 : o.rxMs + ((rxT - o.lastRx + 65536) % 65536);
    if (rxT != null) o.lastRx = rxT;
    // Funkverlust zählen: fehlende laufende Nummern
    if (seq != null) {
      if (o.seq != null) {
        const gap = (seq - o.seq + 65536) % 65536;
        if (gap > 1 && gap < 500) o.lostN += gap - 1;
      }
      o.seq = seq;
    }
    o.rawP = p;
    o.rawS = s;
    o.emaP = o.emaP == null ? p : o.emaP + (p - o.emaP) * 0.25;
    o.emaS = o.emaS == null ? s : o.emaS + (s - o.emaS) * 0.25;
    o.last = now;
    o.lastAt = now;
    o.n++;
    // ohne Kalibrierung: Bereich mitwachsen lassen, damit man trotzdem schon fahren kann
    if (!isCal(o)) {
      const c = o.autoCal;
      if (p < Math.min(c.pL, c.pR)) c.pL < c.pR ? (c.pL = p) : (c.pR = p);
      if (p > Math.max(c.pL, c.pR)) c.pL > c.pR ? (c.pL = p) : (c.pR = p);
      if (s < Math.min(c.sD, c.sA)) c.sD < c.sA ? (c.sD = s) : (c.sA = s);
      if (s > Math.max(c.sD, c.sA)) c.sD > c.sA ? (c.sD = s) : (c.sA = s);
    }
    if (!o.joined) {
      if (!o.wanted) return; // erst den Namen abwarten (kommt sofort nach dem ersten Paket)
      o.name = uniqueName(o, o.wanted);
      o.joined = true;
      log('Opti-Fernbedienung: ' + o.name);
      hooks.join(o.id, o.name);
    }
    const c = calOf(o);
    const r = Math.round(mapPinne(p, c) * 1000) / 1000;
    const sh = Math.round(mapSchot(s, c) * 1000) / 1000;
    // jedes Paket weitergeben: die Fernbedienung sendet ohnehin nur bei Bewegung oft (bis 30/s), in Ruhe ca. 10/s
    {
      o.sent = { r, s: sh, t: now };
      hooks.input(o.id, r, sh, rxT != null ? o.rxMs : null);
    }
    if (rawOut && rawLines < RAW_MAX) {
      rawLines++;
      rawOut.write(now - t0 + ';' + (rxT != null ? o.rxMs : '') + ';' + o.name + ';' + (seq == null ? '' : seq) + ';' + p + ';' + s + ';' +
        komma(r) + ';' + komma(sh) + '\n');
      if (rawLines === RAW_MAX) log('Rohwerte-Mitschrift voll (' + RAW_MAX + ' Zeilen), opti-rohwerte.csv wird nicht weiter geschrieben');
    }
  }
  // Zahlen vom Spiel (Browser) mit ins Protokoll: wie flüssig das Bild läuft und wie gleichmäßig die Werte ankommen
  function diagSpiel(m) {
    const z = (x, lo, hi) => (Number.isFinite(+x) ? Math.round(clamp(+x, lo, hi)) : '?');
    diag('Spiel: ' + z(m.fps, 0, 500) + ' Bilder/s, längste Bildpause ' + z(m.frame, 0, 99999) + ' ms' +
      (m.n > 0 ? ', Fernbedienungs-Werte: Ankunft schwankt bis ' + z(m.jit, 0, 99999) + ' ms, Puffer ' + z(m.buf, 0, 999) + ' ms, ' +
        z(m.late, 0, 99999) + '-mal zu spät' : ''));
  }

  function onLine(line, from) {
    line = String(line).replace(/\r/g, '').trim();
    if (!line) return;
    if (line[0] === '#') {
      if (line.startsWith('#SVK-EMPFAENGER')) {
        conn.lastLine = Date.now();
        conn.info = line.slice(1);
        if (conn.state !== 'ok') {
          conn.state = 'ok';
          if (from) conn.port = from;
          log('Empfänger gefunden' + (conn.port ? ' an ' + conn.port : '') + ' (' + line.slice(1) + ')');
          if (conn.onFound) conn.onFound(from);
        }
      }
      return;
    }
    const m = /^([ON]) ([0-9A-F]{12}) (.*)$/.exec(line);
    if (!m) return;
    conn.lastLine = Date.now();
    if (m[1] === 'N') {
      const o = getOpti(m[2]);
      const wanted = m[3].trim();
      if (wanted && wanted !== o.wanted) {
        o.wanted = wanted;
        if (o.joined) {
          o.name = uniqueName(o, wanted);
          hooks.join(o.id, o.name); // Name im Spiel aktualisieren
        }
      }
      return;
    }
    const v = m[3].split(' ').map(Number);
    if (v.length < 2 || !v.slice(0, 2).every((x) => Number.isFinite(x) && x >= 0 && x <= 4095)) return;
    const num = (i) => (v.length > i && Number.isFinite(v[i]) ? v[i] : null);
    onValues(m[2], v[0], v[1], num(2), num(3), num(4), num(5));
  }

  // Hängt der Server selbst? Alle 10 ms nachsehen, wie viel zu spät der Zeitgeber kommt.
  let lagMax = 0, lagShow = 0, lagLast = Date.now();
  setInterval(() => {
    const now = Date.now();
    lagMax = Math.max(lagMax, now - lagLast - 10);
    lagLast = now;
  }, 10);

  // Optis, die nichts mehr senden, abmelden; Paketrate messen
  setInterval(() => {
    const now = Date.now();
    for (const o of optis.values()) {
      o.loss = o.n + o.lostN ? Math.round((100 * o.lostN) / (o.n + o.lostN)) : 0;
      o.rate = o.n;
      o.n = 0;
      o.lostN = 0;
      // längste Lücken der letzten Sekunde für die Anzeige
      o.showPc = o.gapPc;
      o.showRx = o.lastRx == null ? null : o.gapRx;
      o.gapPc = 0;
      o.gapRx = 0;
      o.showHang = o.hang == null ? null : o.hang;
      o.hang = o.hang == null ? null : 0;
      o.showWait = o.wait == null ? null : o.wait;
      o.wait = o.wait == null ? null : 0;
      o.showWkP = o.wkP || 0;
      o.showWkS = o.wkS || 0;
      o.wkP = o.wkS = 0;
      if (o.joined && now - o.last > TIMEOUT_MS) {
        o.joined = false;
        o.emaP = o.emaS = null;
        log('Opti-Fernbedienung weg: ' + o.name);
        hooks.leave(o.id);
      }
    }
    lagShow = lagMax;
    lagMax = 0;
    for (const o of optis.values()) {
      if (!o.joined) continue;
      diag('Sek ' + o.name + ': Funk ' + o.rate + '/s, Verlust ' + o.loss + ' %, Lücke Empfänger ' + o.showRx + ' ms, PC ' + o.showPc +
        ' ms, hing Fernbed. ' + o.showHang + ' ms, wartete im Empf. ' + o.showWait + ' ms, Server-Hänger ' + lagShow + ' ms' +
        (o.showWkP || o.showWkS ? ', WACKELKONTAKT abgefangen: Pinne ' + o.showWkP + '-mal, Schot ' + o.showWkS + '-mal' : ''));
    }
    if (conn.state === 'ok' && now - conn.lastLine > 6000) {
      conn.state = 'quiet';
      log('Empfänger meldet sich nicht mehr (' + conn.port + '). Ist er abgestürzt? Dann kurz abziehen und wieder einstecken.');
    }
    if (!calActive) hooks.status(status());
  }, 1000);
  // während des Kalibrierens öfter melden, damit man die Balken flüssig sieht
  setInterval(() => {
    if (calActive) hooks.status(status());
  }, 200);

  function status() {
    const list = [], now = Date.now();
    for (const o of optis.values()) {
      if (!o.joined) continue;
      const c = calOf(o);
      list.push({ id: o.id, name: o.name, cal: isCal(o), hz: o.rate, loss: o.loss, gRx: o.showRx, gPc: o.showPc, hang: o.showHang, wait: o.showWait,
        p: Math.round(mapPinne(o.rawP, c) * 100) / 100, s: Math.round(mapSchot(o.rawS, c) * 100) / 100,
        rp: o.rawP, rs: o.rawS, mk: Object.keys(calMarks[o.mac] || {}),
        // Wackelkontakt in den letzten 60 s (wird in der Fernbedienung abgefangen, sollte aber repariert werden)
        wk: [now - (o.wkPAt || 0) < 60000 ? 'Pinne' : '', now - (o.wkSAt || 0) < 60000 ? 'Schot' : ''].filter(Boolean).join(' und ') });
    }
    list.sort((a, b) => a.name.localeCompare(b.name, 'de'));
    return { t: 'optis', st: conn.state, port: conn.port, list, lag: lagShow };
  }

  // ------------------------------------------------------------ Kalibrierung
  // Das Spiel führt Schritt für Schritt durch (jeder Schritt wird bestätigt) und sagt, was gerade gehalten wird.
  function calStart() {
    calActive = true;
    for (const k of Object.keys(calMarks)) delete calMarks[k];
  }
  function calMark(k) {
    if (!CAL_KEYS.includes(k)) return;
    for (const o of optis.values()) {
      if (!o.joined || o.emaP == null) continue;
      calMarks[o.mac] = calMarks[o.mac] || {};
      calMarks[o.mac][k] = Math.round(k[0] === 'p' ? o.emaP : o.emaS);
    }
  }
  function calSave() {
    calActive = false;
    const ok = [], part = [], bad = [];
    for (const o of optis.values()) {
      if (!o.joined) continue;
      const m = calMarks[o.mac] || {};
      const old = isCal(o) ? saved[o.mac].cal : null;
      const c = Object.assign({}, old || DEFAULT_CAL);
      // Pinne: muss nach beiden Seiten deutlich ausschlagen, und zwar in verschiedene Richtungen
      const dl = m.pL - m.pM, dr = m.pR - m.pM;
      const pinneOk = m.pM != null && m.pL != null && m.pR != null && Math.abs(dl) >= 150 && Math.abs(dr) >= 150 && Math.sign(dl) !== Math.sign(dr);
      // Schot: dicht und auf müssen deutlich auseinanderliegen
      const schotOk = m.sD != null && m.sA != null && Math.abs(m.sA - m.sD) >= 600;
      if (pinneOk) Object.assign(c, { pM: m.pM, pL: m.pL, pR: m.pR });
      if (schotOk) Object.assign(c, { sD: m.sD, sA: m.sA });
      if (pinneOk || schotOk) {
        saved[o.mac] = { name: o.name, cal: c, when: new Date().toISOString() };
        (pinneOk && schotOk ? ok : part).push(o.name + (pinneOk && schotOk ? '' : pinneOk ? ' (nur Pinne)' : ' (nur Schot)'));
      } else bad.push(o.name);
    }
    for (const k of Object.keys(calMarks)) delete calMarks[k];
    if (ok.length || part.length) saveFile();
    log('Kalibrierung: übernommen ' + (ok.concat(part).join(', ') || '–') + (bad.length ? ', nicht übernommen ' + bad.join(', ') : ''));
    hooks.status(status());
    return { t: 'calDone', ok: ok.concat(part), bad };
  }
  function calCancel() {
    calActive = false;
    for (const k of Object.keys(calMarks)) delete calMarks[k];
  }
  function active() {
    return [...optis.values()].filter((o) => o.joined).map((o) => ({ id: o.id, name: o.name }));
  }

  // ------------------------------------------------------------ Quelle der Zeilen
  function startSim(n) {
    conn.state = 'ok';
    conn.port = 'Simulation';
    const names = ['Tim', 'Struppi', 'Jim Knopf', 'Lukas', 'Emma', 'Molly', 'Faxe', 'Snorre', 'Tjure', 'Botinator'];
    const macs = [];
    for (let i = 0; i < n; i++) macs.push(('A0B1C2D3E4' + (16 + i).toString(16)).toUpperCase());
    let t = 0, nr = 0;
    setInterval(() => {
      onLine('#SVK-EMPFAENGER 1 kanal=1 optis=' + n + ' (Simulation)');
      macs.forEach((mac, i) => onLine('N ' + mac + ' ' + names[i % names.length]));
    }, 2000);
    setInterval(() => {
      t += 0.034;
      nr = (nr + 1) & 65535;
      const w = process.env.OPTI_SIM_WILD === '1' ? 6 : 0.5; // wild: alle reißen die Pinne hin und her
      macs.forEach((mac, i) => {
        const p = Math.round(2048 + (w > 1 ? 1600 : 700) * Math.sin(t * w + i));
        const s = Math.round(2048 + 1500 * Math.sin(t * 0.13 + i * 2));
        onLine('O ' + mac + ' ' + p + ' ' + s + ' ' + nr + ' ' + (Date.now() & 65535) + ' 8 0');
      });
    }, 34);
    macs.forEach((mac, i) => onLine('N ' + mac + ' ' + names[i % names.length]));
    log('Opti-Fernbedienungen: Simulation mit ' + n + ' Optis');
  }

  function startSerial() {
    let SerialPort, ReadlineParser;
    try {
      ({ SerialPort, ReadlineParser } = require('serialport'));
    } catch (e) {
      conn.state = 'nolib';
      log('Opti-Fernbedienungen aus: Paket "serialport" fehlt (einmal "npm install" im Spiel-Ordner ausführen).');
      return;
    }
    const fixed = process.env.OPTI_PORT || '';
    const open = new Map(); // path -> { sp, since, lines, busyLogged }
    const ignored = new Set(); // Ports, die offen waren, aber nicht der Empfänger sind (bis sie verschwinden)
    let receiver = null; // path des Empfängers
    const busyLogged = new Set();

    // Hersteller-Nummer des USB-Geräts unter Linux: vom Anschluss aus nach oben, bis die Datei idVendor da ist
    function usbVendor(tty) {
      try {
        let d = fs.realpathSync('/sys/class/tty/' + tty + '/device');
        for (let i = 0; i < 5; i++, d = path.dirname(d)) {
          const f = path.join(d, 'idVendor');
          if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8').trim().toLowerCase();
        }
      } catch (e) {}
      return '';
    }
    let scanErr = '';
    async function candidates() {
      if (fixed) return [{ path: fixed, chip: '' }];
      // unter Linux braucht SerialPort.list() das Programm udevadm; dort einfach die üblichen Geräte nehmen
      if (process.platform === 'linux') {
        try {
          const l = fs.readdirSync('/dev').filter((f) => /^tty(USB|ACM)\d+$/.test(f)).map((f) => ({ path: '/dev/' + f, vid: usbVendor(f) }));
          // Geräte mit anderem Chip in Ruhe lassen (z. B. eine Fernbedienung, die nur zum Laden am Pi hängt)
          const chip = l.filter((p) => !p.vid || USB_VENDORS[p.vid]).map((p) => ({ path: p.path, chip: USB_VENDORS[p.vid] || '' }));
          return chip.length ? chip : l.filter((p) => USB_NATIV[p.vid]).map((p) => ({ path: p.path, chip: USB_NATIV[p.vid] }));
        } catch (e) {
          return [];
        }
      }
      const list = await SerialPort.list();
      if (!candidates.logged) {
        candidates.logged = true;
        for (const p of list) diag('Port ' + p.path + ': ' + JSON.stringify(p));
      }
      const vid = (p) => String(p.vendorId || '').toLowerCase();
      const chip = list.filter((p) => USB_VENDORS[vid(p)]).map((p) => ({ path: p.path, chip: USB_VENDORS[vid(p)] }));
      return chip.length ? chip : list.filter((p) => USB_NATIV[vid(p)]).map((p) => ({ path: p.path, chip: USB_NATIV[vid(p)] }));
    }

    function closePort(p) {
      const e = open.get(p);
      open.delete(p);
      if (e && e.sp.isOpen) e.sp.close(() => {});
    }

    function openPort(c) {
      const p = c.path;
      // Port bleibt offen (siehe oben). DTR und RTS bleiben beide aus (27.11.2026): serialport schaltet unter Windows
      // sonst DTR ein und RTS aus – genau die Stellung, die beim ESP8266-Board GPIO0 auf LOW zieht. Startet der ESP
      // dann neu (z. B. kurzer Spannungseinbruch am Dongle), landet er im Flash-Modus und sendet nichts mehr
      // („COM3 ist offen, aber gar keine Zeilen"; im Seriellen Monitor der Arduino IDE ging es). Beide aus = wie
      // ein geschlossener Port, dann ist der ESP frei.
      // neue Empfänger senden mit 460800 Baud, ältere mit 115200. Gewechselt wird am offenen Port (ohne Schließen).
      const BAUDS = [460800, 115200];
      const sp = new SerialPort({ path: p, baudRate: BAUDS[0], autoOpen: false, hupcl: false, rtscts: false });
      const e = { sp, since: Date.now(), lines: 0, hinted: false, baud: 0, baudSince: Date.now() };
      e.nextBaud = () => {
        e.baud = (e.baud + 1) % BAUDS.length;
        e.baudSince = Date.now();
        try {
          sp.update({ baudRate: BAUDS[e.baud] }, () => {});
        } catch (err) {}
      };
      open.set(p, e);
      sp.on('error', () => {});
      sp.open((err) => {
        if (err) {
          open.delete(p);
          if (!busyLogged.has(p)) {
            busyLogged.add(p);
            log(p + ' lässt sich nicht öffnen (' + err.message + '). Ist der Serielle Monitor der Arduino IDE noch offen?');
          }
          return;
        }
        busyLogged.delete(p);
        log('Prüfe ' + p + (c.chip ? ' (USB-Chip ' + c.chip + ')' : '') + ' …');
        const parser = sp.pipe(new ReadlineParser({ delimiter: '\n', encoding: 'utf8' }));
        parser.on('data', (line) => {
          if (receiver && receiver !== p) return;
          e.lines++;
          const t = String(line).replace(/\r/g, '').trim();
          // die ersten Zeilen eines noch unbekannten Ports zeigen, das hilft bei der Fehlersuche
          if (!receiver && e.lines <= 3 && t && !t.startsWith('#SVK')) log('  ' + p + ' sagt: ' + t.replace(/[^\x20-\x7eÀ-ſ]/g, '?').slice(0, 70));
          onLine(t, p);
        });
        sp.on('close', () => {
          open.delete(p);
          if (receiver === p) {
            receiver = null;
            conn.state = 'search';
            log('Empfänger getrennt (' + p + ')');
          }
        });
      });
    }

    conn.onFound = (p) => {
      receiver = p;
      // andere geöffnete Ports sind nicht der Empfänger: schließen und in Ruhe lassen
      for (const q of [...open.keys()]) {
        if (q !== p) {
          ignored.add(q);
          closePort(q);
        }
      }
    };

    // Ein Port, der gerade erst aufgetaucht ist (Empfänger eingesteckt, während das Spiel läuft), wird erst beim
    // nächsten Durchgang geöffnet (3 s später): dann ist der ESP sicher fertig gestartet (27.11.2026, Trainer: „es geht
    // nur nicht, wenn das Spiel schon läuft"). Ports, die beim Spielstart schon da sind, werden sofort geöffnet.
    let seen = null;
    async function scan() {
      try {
        const list = await candidates();
        const paths = new Set(list.map((c) => c.path));
        const fresh = (q) => seen !== null && !seen.has(q);
        if (!receiver) for (const c of list) if (fresh(c.path) && !open.has(c.path) && !ignored.has(c.path)) log(c.path + ' ist neu da – kurz warten, bis der Empfänger gestartet ist …');
        // verschwundene Ports vergessen (abgezogen); kommen sie wieder, werden sie neu geprüft
        for (const q of [...ignored]) if (!paths.has(q)) ignored.delete(q);
        for (const q of [...open.keys()]) if (!paths.has(q) && q !== receiver) closePort(q);
        if (!receiver) {
          for (const c of list) if (!open.has(c.path) && !ignored.has(c.path) && !fresh(c.path)) openPort(c);
          if (!list.length) {
            conn.state = 'none';
            conn.port = '';
          } else if (conn.state !== 'ok') {
            conn.state = 'search';
            conn.port = [...open.keys()].join(', ');
            // nach 10 s ohne Lebenszeichen einmal einen Hinweis geben (Port bleibt trotzdem offen)
            for (const [q, e] of open) {
              // noch kein Lebenszeichen: andere Baudrate probieren (am offenen Port)
              if (Date.now() - e.baudSince > 5000) e.nextBaud();
              if (!e.hinted && Date.now() - e.since > 12000) {
                e.hinted = true;
                log(q + ' ist offen, aber es kommt kein Lebenszeichen vom Empfänger' +
                  (e.lines ? ' (nur andere Zeilen, siehe oben)' : ' (gar keine Zeilen)') +
                  '. Ist das Empfänger-Programm aufgespielt?');
              }
            }
          }
        }
        seen = paths;
      } catch (err) {
        conn.state = 'none';
        if (err.message !== scanErr) {
          scanErr = err.message;
          log('Suche nach dem Empfänger schlägt fehl: ' + err.message);
        }
      }
      setTimeout(scan, 3000);
    }
    scan();
  }

  if (Number(process.env.OPTI_SIM) > 0) startSim(Math.min(10, Number(process.env.OPTI_SIM)));
  else startSerial();

  return { onLine, calStart, calMark, calSave, calCancel, status, active, diagSpiel };
}

module.exports = { createOptis, mapPinne, mapSchot };
