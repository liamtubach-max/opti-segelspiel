#!/usr/bin/python3
"""Opti-Segelspiel: Ein Druck auf den Einschaltknopf des Pi 5 (oder einen Taster an J2) schaltet ihn sauber aus.

Ohne diesen Dienst öffnet ein einzelner Druck nur ein Menü auf dem Desktop, und das liegt hinter dem Vollbild.
Der Knopf wird hier exklusiv gelesen, der Desktop bekommt davon nichts mehr mit. Läuft als Dienst opti-knopf.
"""
import fcntl
import glob
import os
import struct
import subprocess
import sys
import time

SYS = os.environ.get('OPTI_KNOPF_SYS', '/sys/class/input')       # nur für Tests änderbar
DEV = os.environ.get('OPTI_KNOPF_DEV', '/dev/input')
BEFEHL = os.environ.get('OPTI_KNOPF_BEFEHL', 'systemctl poweroff').split()
EVENT = struct.Struct('llHHi')  # Zeit (2x), Art, Taste, Wert
EV_KEY, KEY_POWER = 1, 116
EVIOCGRAB = 0x40044590
WORT = struct.calcsize('l') * 8


def tasten(event):
    """Nummern aller Tasten, die ein Eingabegerät hat."""
    with open(os.path.join(event, 'device/capabilities/key')) as f:
        worte = [int(w, 16) for w in f.read().split()]
    zahl = 0
    for w in worte:  # das höchste Wort steht vorn
        zahl = (zahl << WORT) | w
    return {i for i in range(zahl.bit_length()) if zahl >> i & 1}


def knopf_suchen():
    """Das Gerät, das nur aus dem Einschaltknopf besteht. Tastaturen und die HDMI-Fernsteuerung haben zwar auch eine
    Einschalttaste, aber viele andere dazu: die zählen nicht, sonst könnte der Beamer den Pi ausschalten."""
    for event in sorted(glob.glob(os.path.join(SYS, 'event*'))):
        try:
            t = tasten(event)
        except (OSError, ValueError):
            continue
        if KEY_POWER in t and len(t) <= 2:
            return os.path.join(DEV, os.path.basename(event))
    return None


def main():
    geraet, gemeldet = knopf_suchen(), False
    while not geraet:
        if not gemeldet:
            print('Kein Einschaltknopf gefunden, ich sehe weiter nach.', flush=True)
            gemeldet = True
        time.sleep(30)
        geraet = knopf_suchen()
    with open(geraet, 'rb', buffering=0) as f:
        try:
            fcntl.ioctl(f, EVIOCGRAB, 1)
        except OSError as e:
            print('Knopf lässt sich nicht allein belegen:', e, flush=True)
        print('Einschaltknopf:', geraet, flush=True)
        while True:
            daten = f.read(EVENT.size)
            if len(daten) < EVENT.size:
                return 1  # Gerät weg: der Dienst startet neu
            _, _, art, taste, wert = EVENT.unpack(daten)
            if art == EV_KEY and taste == KEY_POWER and wert == 1:
                print('Knopf gedrückt: Pi wird ausgeschaltet.', flush=True)
                subprocess.call(BEFEHL)


if __name__ == '__main__':
    sys.exit(main())
