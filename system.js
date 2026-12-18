'use strict';
/*
 * Opti-Segelspiel – Raspberry Pi: Updates, WLAN und Ausschalten vom Trainer-Handy aus
 *
 * Nur aktiv, wenn OPTI_PI=1 gesetzt ist (macht pi/system.sh). Auf Windows passiert hier nichts.
 * Die eigentliche Arbeit macht pi/update.sh als eigener Dienst (opti-update@…), damit ein Update auch dann zu Ende
 * läuft, wenn dieser Server dabei neu startet. Der Stand steht in <Daten-Ordner>/update-status.json.
 */
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { createAuslastung } = require('./auslastung');

function createSystem(hooks) {
  // hooks: { send(obj), trainers(obj) (gibt zurück, ob jemand da ist), log(text), version, data }
  const on = process.env.OPTI_PI === '1';
  const werte = on ? createAuslastung() : null;
  const FILE = path.join(hooks.data, 'update-status.json');
  let boot = '';
  try {
    boot = fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();
  } catch (e) {}
  let last = '', status = { state: 'idle', msg: '', ready: '', prev: '' }, note = '';

  function read() {
    try {
      const s = JSON.parse(fs.readFileSync(FILE, 'utf8'));
      const t = (v, n) => String(v == null ? '' : v).slice(0, n);
      status = { state: t(s.state, 10), msg: t(s.msg, 160), ready: t(s.ready, 30), prev: t(s.prev, 30) };
      // mitten im Update ausgesteckt: nach dem Einschalten läuft keins mehr
      if (status.state === 'busy' && s.boot !== boot) status = Object.assign(status, { state: 'error', msg: 'Das letzte Update wurde unterbrochen.' });
    } catch (e) {}
  }
  function info() {
    return { t: 'sys', v: hooks.version, state: status.state, msg: note || status.msg, ready: status.ready, prev: status.prev, hotspot: !!process.env.OPTI_WIFI_SSID };
  }
  function tick(force) {
    read();
    const s = JSON.stringify(info());
    if (!force && s === last) return;
    last = s;
    hooks.send(info());
  }
  function run(args, input, done) {
    const p = execFile('sudo', ['-n', ...args], { timeout: 60000 }, (err, so, se) => {
      if (err) hooks.log('System-Befehl fehlgeschlagen (' + args.join(' ') + '): ' + String(se || err.message).trim().slice(0, 200));
      if (done) done(err, String(so || '').trim());
    });
    if (input != null) p.stdin.end(input);
  }
  const JOBS = { check: 'check', install: 'install', rollback: 'rollback' };

  /** Befehl vom Trainer-Handy: { a: 'check' | 'install' | 'rollback' | 'wifi' | 'off' | 'reboot', ssid, pass } */
  function command(m) {
    if (!on) return;
    note = '';
    if (JOBS[m.a]) {
      if (status.state === 'busy') return;
      run(['/usr/bin/systemctl', 'start', '--no-block', 'opti-update@' + JOBS[m.a] + '.service']);
    } else if (m.a === 'off' || m.a === 'reboot') {
      hooks.log(m.a === 'off' ? 'Pi wird ausgeschaltet' : 'Pi startet neu');
      run(['/usr/bin/systemctl', m.a === 'off' ? 'poweroff' : 'reboot']);
    } else if (m.a === 'wifi') {
      const ssid = String(m.ssid || '').replace(/[\r\n\0]/g, '').trim(), pass = String(m.pass || '').replace(/[\r\n\0]/g, '');
      if (!ssid || Buffer.byteLength(ssid) > 32 || (pass && (pass.length < 8 || pass.length > 63))) {
        note = 'WLAN nicht gespeichert: Der Name fehlt oder das Passwort hat nicht 8 bis 63 Zeichen.';
        tick(true);
        return;
      }
      // über die Standardeingabe, damit das Passwort nicht in der Prozessliste steht
      run(['/usr/local/sbin/opti-wlan'], ssid + '\n' + pass + '\n', (err) => {
        note = err ? 'WLAN konnte nicht gespeichert werden.' : 'WLAN „' + ssid + '“ gespeichert.' + (process.env.OPTI_WIFI_SSID ? '' : ' Der Pi nimmt es, sobald es in der Nähe ist.');
        tick(true);
      });
    }
  }

  if (on) {
    tick(true);
    setInterval(tick, 1000);
    let dran = false;
    setInterval(() => {
      const soll = hooks.trainers(null); // nur messen, wenn ein Trainer-Handy verbunden ist
      if (soll) {
        const w = werte();
        if (dran) hooks.trainers(w); // der erste Wert hat noch keinen Vergleich
      }
      dran = soll;
    }, 2000);
  }
  // Bildfrequenz des Bildschirms (0 = unbekannt), damit das Spiel weiß, wie viele Bilder möglich sind
  const hz = () => ((on && werte.bild()) || { hz: 0 }).hz;
  return { on, command, hz, info: () => (read(), info()) };
}

module.exports = { createSystem };
