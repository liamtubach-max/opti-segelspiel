'use strict';
/*
 * Opti-Segelspiel – Raspberry Pi: Wie ausgelastet ist der Pi? Für das Trainer-Menü, Reiter „Pi“.
 *
 * Liest nur, ändert nichts. Was es auf dem Gerät nicht gibt, bleibt weg (null).
 *   cpu    Prozessor in % (alle Kerne zusammen)      gpu   Grafik in % (die am stärksten belegte Einheit)
 *   temp   °C                                        mem   benutzter Speicher in MB, memAll: eingebauter
 *   volt   1 = Netzteil gerade zu schwach, 2 = war es seit dem Einschalten schon einmal, 0 = gut
 *   heat   1 = Pi bremst gerade wegen Hitze
 *   net    'kabel' oder 'wlan', sig: Empfang in dBm
 *   bild   was der Bildschirm bekommt, z. B. { w: 1920, h: 1080, hz: 60 } (schreibt pi/kiosk.sh)
 */
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');

function createAuslastung(root = process.env.OPTI_TESTROOT || '') {
  const read = (f) => {
    try {
      return fs.readFileSync(root + f, 'utf8');
    } catch (e) {
      return '';
    }
  };
  const GPU = ['/sys/devices/platform/axi/1002000000.v3d/gpu_stats', '/sys/devices/platform/v3dbus/fec00000.v3d/gpu_stats'];
  const BILD = '/run/user/' + (process.getuid ? process.getuid() : 0) + '/opti-bild';
  let cpuLast = null, gpuLast = null, power = { volt: null, heat: null }, sigIw = null;

  function cpu() {
    let idle = 0, all = 0;
    for (const c of os.cpus()) {
      for (const k in c.times) all += c.times[k];
      idle += c.times.idle;
    }
    const l = cpuLast;
    cpuLast = { idle, all };
    return l && all > l.all ? Math.round(100 * (1 - (idle - l.idle) / (all - l.all))) : null;
  }
  // Zeilen „Einheit, Zeitpunkt, Aufträge, Laufzeit“ (beides in ns). Auslastung = Laufzeit je vergangener Zeit.
  function gpu() {
    const txt = GPU.map(read).find((t) => t);
    if (!txt) return null;
    const now = {};
    for (const line of txt.split('\n')) {
      const p = line.trim().split(/\s+/);
      if (p.length === 4 && /^\d+$/.test(p[1])) now[p[0]] = { t: +p[1], r: +p[3] };
    }
    const l = gpuLast;
    gpuLast = now;
    if (!l) return null;
    let max = null;
    for (const k in now) {
      const dt = l[k] ? now[k].t - l[k].t : 0;
      if (dt > 0) max = Math.max(max || 0, (100 * (now[k].r - l[k].r)) / dt);
    }
    return max == null ? null : Math.max(0, Math.min(100, Math.round(max)));
  }
  function mem() {
    const t = read('/proc/meminfo'), n = (k) => +((t.match(new RegExp('^' + k + ':\\s+(\\d+)', 'm')) || [])[1] || 0) / 1024;
    const all = n('MemTotal'), free = n('MemAvailable');
    return all && free ? { mem: Math.round(all - free), memAll: Math.round(all) } : { mem: null, memAll: null };
  }
  function net() {
    const def = read('/proc/net/route').split('\n').map((l) => l.split(/\s+/)).filter((p) => p[1] === '00000000').sort((a, b) => +a[6] - +b[6])[0];
    if (!def) return { net: null, sig: null };
    if (!/^wl/.test(def[0])) return { net: 'kabel', sig: null };
    const w = read('/proc/net/wireless').split('\n').find((l) => l.trim().startsWith(def[0] + ':'));
    const sig = w ? Math.round(parseFloat(w.trim().split(/\s+/)[3])) : NaN;
    if (sig < 0) return { net: 'wlan', sig };
    execFile('iw', ['dev', def[0], 'link'], { timeout: 3000, env: { ...process.env, PATH: (process.env.PATH || '') + ':/usr/sbin:/sbin' } }, (e, so) => {
      const m = !e && String(so).match(/signal:\s*(-\d+)/);
      sigIw = m ? +m[1] : null;
    }).on('error', () => {});
    return { net: 'wlan', sig: sigIw };
  }
  function bild() {
    const m = read(BILD).match(/^(\d+)x(\d+) ([\d.]+)/);
    return m && +m[3] ? { w: +m[1], h: +m[2], hz: Math.round(+m[3]) } : null;
  }
  function askPower() {
    execFile('vcgencmd', ['get_throttled'], { timeout: 3000 }, (e, so) => {
      const m = !e && String(so).match(/throttled=0x([0-9a-f]+)/i);
      if (!m) return;
      const b = parseInt(m[1], 16);
      // Bit 0: gerade zu wenig Spannung, 16: war es schon; 3: Hitzegrenze erreicht; 2: gebremst (auch bei zu wenig Spannung)
      power = { volt: b & 1 ? 1 : b & 0x10000 ? 2 : 0, heat: b & 8 || (b & 4 && !(b & 1)) ? 1 : 0 };
    }).on('error', () => {});
  }
  function werte() {
    askPower(); // Antwort kommt gleich danach und steht in der nächsten Meldung
    const t = +read('/sys/class/thermal/thermal_zone0/temp');
    return { t: 'pi', cpu: cpu(), gpu: gpu(), temp: t ? Math.round(t / 1000) : null, ...mem(), ...power, ...net(), bild: bild() };
  }
  werte.bild = bild;
  return werte;
}

module.exports = { createAuslastung };
