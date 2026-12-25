/** Öffnet erzeugte Pläne mit der Konsole von DWG TrueView. Sie prüft strenger als LibreCAD und läuft nur, wo sie installiert ist. */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { schreibeDxf } from '../src/dxf/schreiber.ts';
import { blendeAus, schneideZu } from '../src/plan/auswahl.ts';
import type { Plan } from '../src/plan/modell.ts';

const AUTODESK = 'C:/Program Files/Autodesk';
const KONSOLE = (existsSync(AUTODESK) ? readdirSync(AUTODESK) : [])
  .map((ordner) => join(AUTODESK, ordner, 'accoreconsole.exe')).find((pfad) => existsSync(pfad));

/** Ausgabe der Konsole beim Öffnen der Datei, ohne die Nullbytes der UTF-16-Zeichen. */
function oeffne(dxf: string): { status: number | null; ausgabe: string } {
  const ordner = mkdtempSync(join(tmpdir(), 'planwandler-'));
  try {
    writeFileSync(join(ordner, 'plan.dxf'), dxf, 'latin1');
    writeFileSync(join(ordner, 'ende.scr'), '_.QUIT\n_Y\n');
    const { status, stdout } = spawnSync(KONSOLE!, ['/i', join(ordner, 'plan.dxf'), '/s', join(ordner, 'ende.scr'), '/l', 'en-US'],
      { cwd: ordner, encoding: 'latin1', timeout: 60_000 });
    return { status, ausgabe: stdout.replaceAll('\0', '') };
  } finally {
    rmSync(ordner, { recursive: true, force: true });
  }
}

const ecke = (x: number, y: number, bulge = 0) => ({ x, y, bulge });
const QUADRAT = [ecke(0, 0), ecke(10, 0), ecke(10, 10, 0.5), ecke(0, 10)];
/** Enthält jede Art von Element, die der Schreiber kennt. */
const PLAN: Plan = {
  fuellungen: [{ ebene: 'FUELLUNG_GEBAEUDE', ringe: [QUADRAT, [ecke(2, 2), ecke(4, 2), ecke(4, 4)]] }],
  linien: [
    { ebene: 'GRENZE', ecken: QUADRAT, geschlossen: true },
    { ebene: 'BAUWERK', ecken: QUADRAT, geschlossen: false, strichlaenge: 0.5 },
    { ebene: 'FLURGRENZE', ecken: [ecke(0, 0), ecke(10, 10)], geschlossen: false, breite: 0.5 },
  ],
  kreise: [{ ebene: 'GRENZPUNKT', x: 0, y: 0, radius: 0.25 }],
  texte: [{ ebene: 'STRASSENNAME', inhalt: 'Größe 5', x: 5, y: 5, hoehe: 1, drehung: 0.3, horizontal: 'mitte', vertikal: 'mitte' }],
  hinweise: [],
};

const AUSSCHNITT = { minX: 4, minY: 4, maxX: 6, maxY: 6 };
const TEIL = schneideZu(PLAN, AUSSCHNITT);

describe.skipIf(!KONSOLE)('DWG TrueView', () => {
  it.each([['mit Füllung', PLAN], ['nur Linien', { ...PLAN, fuellungen: [] }],
    ['Ausschnitt mit ausgeblendeten Ebenen', blendeAus(TEIL, ['GRENZE', 'FUELLUNG_GEBAEUDE'])], ['Ausschnitt ohne Linien', { ...TEIL, linien: [] }]] satisfies [string, Plan][])('öffnet den Plan ohne Fehler: %s', { timeout: 70_000 }, (_, plan) => {
    const { status, ausgabe } = oeffne(schreibeDxf(plan, AUSSCHNITT));
    expect(ausgabe.split(/\r?\n/).filter((zeile) => /error|invalid|did not|discarded|expected/i.test(zeile))).toEqual([]);
    expect(ausgabe).toMatch(/Regenerating/);
    expect(status).toBe(0);
  });
});
