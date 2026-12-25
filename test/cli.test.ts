import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { eckpunkte, leseAbschnitt, wert } from './hilfe/dxf.ts';
import {
  auszug, flurstueck, gebaeudeMitGeschossen, grenzpunkt, koordinatenangabe, nba, punktort, QUADRAT, text,
} from './hilfe/nas.ts';

const ordner = mkdtempSync(join(tmpdir(), 'planwandler-'));
afterAll(() => rmSync(ordner, { recursive: true }));

const starte = (...argumente: string[]) =>
  spawnSync(process.execPath, ['src/cli.ts', ...argumente], { encoding: 'utf8' });

function konvertiere(name: string, xml: string, ...optionen: string[]) {
  const [eingabe, ziel] = [join(ordner, `${name}.xml`), join(ordner, `${name}.dxf`)];
  writeFileSync(eingabe, xml);
  const { status, stdout, stderr } = starte(eingabe, ziel, ...optionen);
  return { status, stdout, stderr, ziel };
}

describe('Kommandozeile', () => {
  it('nennt das Koordinatensystem', () => {
    const { status, stdout, ziel } = konvertiere('utm', auszug(koordinatenangabe('urn:adv:crs:ETRS89_UTM32'), flurstueck('F1', '12')));
    expect(status).toBe(0);
    expect(stdout).toMatch(/^Koordinatensystem: ETRS89_UTM32$/m);
    expect(readFileSync(ziel, 'latin1')).toContain('LWPOLYLINE');
  });

  it('weist auf ein fehlendes Koordinatensystem hin', () => {
    const { status, stdout } = konvertiere('ohne', auszug(flurstueck('F1', '12')));
    expect(status).toBe(0);
    expect(stdout).toMatch(/^Koordinatensystem: unbekannt$/m);
    expect(stdout).toMatch(/^Hinweis: Die Datei nennt kein Koordinatensystem/m);
  });

  it('schreibt bei einer Änderungslieferung keinen Plan', () => {
    const { status, stderr, ziel } = konvertiere('aenderung', nba(`<wfs:Replace>${flurstueck('F1', '12')}</wfs:Replace>`));
    expect(status).toBe(1);
    expect(stderr).toMatch(/^Fehler: Die Datei enthält Änderungen/);
    expect(existsSync(ziel)).toBe(false);
  });

  it('nennt Maßstab, Größe und Anzahl der gezeichneten Inhalte', () => {
    const { stdout } = konvertiere('summe', auszug(
      flurstueck('F1', '12'), text('T1', { art: 'ZAE_NEN', ziel: 'F1' }),
      grenzpunkt('P1', '1100'), punktort('O1', 'P1', '0 0'), gebaeudeMitGeschossen('G1', '2', QUADRAT),
    ));
    expect(stdout).toMatch(/^Flurstücke: 1, Gebäude: 1, Hausnummern: 0$/m);
    expect(stdout).toMatch(/^Grenzpunkte: 1, Geschosszahlen: 1, Straßennamen: 0$/m);
    expect(stdout).toMatch(/^Größe: 10 m × 10 m$/m);
    expect(stdout).toMatch(/^Maßstab: 1:500$/m);
  });

  it.each(['1000', '1:1000'])('richtet die Textgröße nach --massstab %s', (massstab) => {
    const xml = auszug(flurstueck('F1', '12'), text('T1', { art: 'ZAE_NEN', ziel: 'F1' }));
    const { status, stdout, ziel } = konvertiere('massstab', xml, '--massstab', massstab);
    expect(status).toBe(0);
    expect(stdout).toMatch(/^Maßstab: 1:1000$/m);
    const nummer = leseAbschnitt(readFileSync(ziel, 'latin1'), 'ENTITIES').find((e) => e.typ === 'TEXT')!;
    expect(wert(nummer, 40)).toBe('2.5');
  });

  it.each(['abc', '0', '-500', '2.5', '1:', '2:500', '99999999'])('lehnt den Maßstab %s ab', (massstab) => {
    const { status, stderr, ziel } = konvertiere('falsch', auszug(flurstueck('F1', '12')), `--massstab=${massstab}`);
    expect(status).toBe(1);
    expect(stderr).toMatch(/^Fehler: Der Maßstab .*zum Beispiel --massstab 1000/);
    expect(existsSync(ziel)).toBe(false);
  });

  it('verschiebt mit --nullpunkt und nennt den Versatz', () => {
    const fern = flurstueck('F1', '12').replaceAll('0 0 10 0 10 10 0 10 0 0', '350 720 360 720 360 730 350 720');
    const { stdout, ziel } = konvertiere('nullpunkt', auszug(fern), '--nullpunkt');
    expect(stdout).toMatch(/^Nullpunkt verschoben: .*Ost 300 m.*Nord 700 m/m);
    expect(eckpunkte(leseAbschnitt(readFileSync(ziel, 'latin1'), 'ENTITIES'), 'GRENZE'))
      .toEqual(new Set(['50.000 20.000', '60.000 20.000', '60.000 30.000']));
  });

  it('füllt Flächen nur mit --fuellung', () => {
    const xml = auszug(gebaeudeMitGeschossen('G1', '2', QUADRAT));
    const mitFuellung = (...optionen: string[]) => readFileSync(konvertiere('fuellung', xml, ...optionen).ziel, 'latin1').includes('HATCH');
    expect([mitFuellung(), mitFuellung('--fuellung')]).toEqual([false, true]);
  });

  describe('verständliche Fehler', () => {
    const fehlerBei = (...argumente: string[]) => {
      const { status, stderr } = starte(...argumente);
      expect(status).toBe(1);
      expect(stderr).not.toMatch(/E[A-Z]{4,}|ERR_|no such|illegal/);
      return stderr;
    };
    const vorhanden = join(ordner, 'vorhanden.xml');
    writeFileSync(vorhanden, auszug(flurstueck('F1', '12')));

    it('ohne Angaben: zeigt den Aufruf mit Optionen', () => {
      expect(fehlerBei()).toMatch(/Aufruf:[\s\S]*--massstab[\s\S]*--nullpunkt/);
    });
    it('unbekannte oder unvollständige Option', () => {
      expect(fehlerBei(vorhanden, '--masstab', '1000')).toMatch(/Option.*[\s\S]*Aufruf:/);
      expect(fehlerBei(vorhanden, '--massstab')).toMatch(/Option.*[\s\S]*Aufruf:/);
    });
    it('Pfad mit Leerzeichen ohne Anführungszeichen', () => {
      expect(fehlerBei('C:\\Meine', 'Plaene\\a.xml', 'b.dxf')).toMatch(/Anführungszeichen/);
    });
    it('Datei fehlt', () => {
      expect(fehlerBei(join(ordner, 'fehlt.xml'))).toMatch(/nicht gefunden.*fehlt\.xml/);
    });
    it('Ordner statt Datei', () => {
      expect(fehlerBei(ordner)).toMatch(/ist ein Ordner/);
    });
    it('ZIP-Archiv', () => {
      const zip = join(ordner, 'daten.zip');
      writeFileSync(zip, 'PK');
      expect(fehlerBei(zip)).toMatch(/entpacken/);
    });
    it('Ziel lässt sich nicht schreiben', () => {
      const ziel = join(ordner, 'belegt.dxf');
      mkdirSync(ziel);
      expect(fehlerBei(vorhanden, ziel)).toMatch(/nicht gespeichert.*belegt\.dxf/);
      expect(fehlerBei(vorhanden, join(vorhanden, 'unter', 'a.dxf'))).toMatch(/nicht gespeichert/);
    });
  });
});
