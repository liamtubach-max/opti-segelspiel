'use strict';
/*
 * Opti-Segelspiel – Server
 * - liefert das Spiel (Beamer) und die Controller-Seite (Handys) aus
 * - leitet die Eingaben der Handys per WebSocket an das Spiel weiter
 * - liest die Opti-Fernbedienungen über den Empfänger am USB (siehe optis.js) und meldet sie wie Handys an
 *
 * Start:  node server.js
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { WebSocketServer } = require('ws');
const { createOptis } = require('./optis');
const { createSystem } = require('./system');

const PORT = Number(process.env.PORT) || 8080;
const VERSION = require('./package.json').version;
// Kalibrierung und Update-Stand; auf dem Pi außerhalb des Spiel-Ordners, damit sie ein Update überleben
const DATA = process.env.OPTI_DATA || __dirname;
const PUB = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

/** IPv4-Adressen des Laptops im lokalen Netz, die wahrscheinlichste zuerst. */
function lanAddresses(zuerst) {
  const out = [];
  const ifs = os.networkInterfaces();
  for (const name of Object.keys(ifs)) {
    for (const i of ifs[name] || []) {
      if (i.family !== 'IPv4' || i.internal) continue;
      if (i.address.startsWith('169.254.')) continue;
      out.push(i.address);
    }
  }
  // OPTI_ADDR: diese Adresse zuerst (auf dem Pi die des eigenen WLANs, auch wenn ein Netzwerkkabel steckt)
  const first = zuerst || process.env.OPTI_ADDR || '';
  const rank = (a) => (a === first ? -1 : a.startsWith('192.168.') ? 0 : a.startsWith('10.') ? 1 : a.startsWith('172.') ? 2 : 3);
  return out.sort((a, b) => rank(a) - rank(b));
}

const server = http.createServer((req, res) => {
  let p;
  try {
    p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  } catch (e) {
    res.writeHead(400).end();
    return;
  }
  if (p === '/info') {
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
    const netz = system.netz(); // eigenes WLAN vom Pi: fest eingestellt oder weil er kein bekanntes findet
    const wifi = netz.ap ? { ssid: netz.ssid, pass: netz.pass } : process.env.OPTI_WIFI_SSID ? { ssid: process.env.OPTI_WIFI_SSID, pass: process.env.OPTI_WIFI_PASS || '' } : undefined;
    res.end(JSON.stringify({ addresses: lanAddresses(netz.ap ? netz.ip : ''), port: PORT, version: VERSION, wifi, hz: system.hz() }));
    return;
  }
  if (p === '/') p = '/game.html';
  if (p === '/c') p = '/controller.html';
  if (p === '/t') p = '/trainer.html';
  const file = path.normalize(path.join(PUB, p));
  if (!file.startsWith(PUB + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Nicht gefunden');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(data);
  });
});

// ---------------------------------------------------------------- WebSocket
// 17.12.2026: vorher 4096 Byte. Die Zustands-Meldung ans Trainer-Handy ist mit 9 Fernbedienungen rund 4000 Byte groß
// (beim Bewegen größer, weil die Zahlen länger werden), mit 10 immer darüber. Dann hat der Server die Verbindung zum
// Beamer gekappt: 1,5 s kamen keine Werte mehr an, und das immer wieder.
const wss = new WebSocketServer({ server, maxPayload: 256 * 1024 });
const displays = new Set(); // Spiel-Seiten (Beamer)
const controllers = new Map(); // id -> { ws, name }
const trainers = new Set(); // Trainer-Handys
let trainerDay = ''; // Datum vom Trainer-Handy (der Pi hat ohne Internet keine richtige Uhr)

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number(v) || 0));
const send = (ws, obj) => {
  if (ws.readyState === 1) ws.send(JSON.stringify(obj));
};
const toDisplays = (obj) => {
  const s = JSON.stringify(obj);
  for (const d of displays) if (d.readyState === 1) d.send(s);
};
const parse = (raw) => {
  try {
    const m = JSON.parse(raw.toString());
    return m && typeof m === 'object' ? m : null;
  } catch (e) {
    return null;
  }
};
const cleanName = (n) =>
  String(n || '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, 12) || 'Opti';

// ---------------------------------------------------------------- Opti-Fernbedienungen
let optiStatus = { t: 'optis', st: 'start', port: '', list: [] };
const optis = createOptis({
  join: (id, name) => toDisplays({ t: 'join', id, name, remote: 1 }),
  // ts: Empfangszeit im Empfänger (ms, fortlaufend), damit das Spiel die Werte gleichmäßig abspielen kann
  input: (id, r, s, ts) => toDisplays(ts == null ? { t: 'in', id, r, s } : { t: 'in', id, r, s, ts }),
  leave: (id) => toDisplays({ t: 'leave', id }),
  status: (st) => {
    optiStatus = st;
    toDisplays(st);
  },
  log: (text) => console.log(text),
});

const system = createSystem({
  version: VERSION,
  data: DATA,
  log: (text) => console.log(text),
  send: (obj) => {
    for (const t of trainers) send(t, obj);
    toDisplays(obj);
  },
  trainers: (obj) => {
    if (obj) for (const t of trainers) send(t, obj);
    return trainers.size > 0;
  },
});

wss.on('connection', (ws, req) => {
  const role = new URL(req.url, 'http://x').searchParams.get('role');
  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));
  ws.on('error', () => {});
  send(ws, { t: 'hello', v: VERSION }); // nach einem Update laden sich offene Seiten damit neu

  if (role === 'display') {
    displays.add(ws);
    console.log('Spiel verbunden (Beamer-Seite)');
    for (const [id, c] of controllers) send(ws, { t: 'join', id, name: c.name });
    for (const o of optis.active()) send(ws, { t: 'join', id: o.id, name: o.name, remote: 1 });
    send(ws, { t: 'trainer', n: trainers.size, day: trainerDay });
    send(ws, optiStatus);
    if (system.on) send(ws, system.info());
    ws.on('message', (raw) => {
      const m = parse(raw);
      if (!m || !m.to) return;
      if (m.to === 'optis') {
        // Kalibrierung der Fernbedienungen, gesteuert vom Spiel
        if (m.t === 'calStart') optis.calStart();
        else if (m.t === 'calMark') optis.calMark(String(m.k || ''));
        else if (m.t === 'calSave') toDisplays(optis.calSave());
        else if (m.t === 'calCancel') optis.calCancel();
        else if (m.t === 'diagSpiel') optis.diagSpiel(m);
        return;
      }
      if (m.to === 'trainers') {
        for (const t of trainers) send(t, m);
        return;
      }
      const c = controllers.get(m.to);
      if (c) send(c.ws, m);
      if (c && m.t === 'kicked') controllers.delete(m.to);
    });
    ws.on('close', () => {
      displays.delete(ws);
      if (!displays.size) for (const c of controllers.values()) send(c.ws, { t: 'wait' });
    });
    return;
  }

  if (role === 'trainer') {
    trainers.add(ws);
    console.log('Trainer-Handy verbunden');
    send(ws, { t: 'ok', display: displays.size > 0 });
    toDisplays({ t: 'trainer', n: trainers.size, day: trainerDay });
    if (system.on) send(ws, system.info());
    ws.on('message', (raw) => {
      const m = parse(raw);
      if (!m) return;
      if (m.t === 'day') {
        trainerDay = String(m.day || '').slice(0, 10);
        toDisplays({ t: 'trainer', n: trainers.size, day: trainerDay });
        return;
      }
      if (m.t === 'sys') {
        system.command(m);
        return;
      }
      if (m.t !== 'cmd' || typeof m.a !== 'string') return;
      toDisplays({ t: 'cmd', a: m.a.slice(0, 20), m: String(m.m || '').slice(0, 20), id: String(m.id || '').slice(0, 24) });
    });
    ws.on('close', () => {
      trainers.delete(ws);
      toDisplays({ t: 'trainer', n: trainers.size, day: trainerDay });
    });
    return;
  }

  // Controller (Handy)
  let id = null;
  ws.on('message', (raw) => {
    const m = parse(raw);
    if (!m) return;
    if (m.t === 'join') {
      id = String(m.id || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 24);
      if (!id) return;
      const name = cleanName(m.name);
      const old = controllers.get(id);
      if (old && old.ws !== ws) old.ws.close();
      controllers.set(id, { ws, name });
      console.log('Mitspieler: ' + name);
      if (displays.size) toDisplays({ t: 'join', id, name });
      else send(ws, { t: 'wait' });
    } else if (m.t === 'vote' && id) {
      toDisplays({ t: 'vote', id, v: String(m.v || '').slice(0, 24) });
    } else if (m.t === 'in' && id) {
      const inp = { t: 'in', id, r: clamp(m.r, -1, 1), s: clamp(m.s, 0, 1) };
      if (Number.isFinite(m.ts)) inp.ts = m.ts; // Uhr vom Handy, fürs gleichmäßige Abspielen
      toDisplays(inp);
    }
  });
  ws.on('close', () => {
    const c = id && controllers.get(id);
    if (c && c.ws === ws) {
      controllers.delete(id);
      toDisplays({ t: 'leave', id });
    }
  });
});

// tote Verbindungen aufräumen (z. B. Handy im Standby)
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    try {
      ws.ping();
    } catch (e) {}
  }
}, 5000);

for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => process.exit(0)); // ordentlich beenden, Protokoll noch schreiben

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error('Port ' + PORT + ' ist schon belegt. Läuft das Spiel schon? Sonst: set PORT=8081 und neu starten.');
  } else console.error(e);
  process.exit(1);
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = lanAddresses();
  console.log('');
  console.log('  Opti-Segelspiel ' + VERSION + ' läuft.');
  console.log('');
  console.log('  Spiel (am Laptop/Beamer öffnen):  http://localhost:' + PORT);
  if (ips.length) {
    console.log('  Handys (gleiches WLAN):');
    for (const ip of ips) console.log('      http://' + ip + ':' + PORT + '/c');
    console.log('  Trainer-Handy:');
    for (const ip of ips) console.log('      http://' + ip + ':' + PORT + '/t');
  } else {
    console.log('  Kein Netzwerk gefunden – Handys können sich so nicht verbinden.');
  }
  console.log('');
  console.log('  Opti-Fernbedienungen: Empfänger (ESP8266 oder ESP32) einfach per USB anstecken, er wird von selbst gefunden.');
  console.log('');
  console.log('  Beenden mit Strg+C');
});
