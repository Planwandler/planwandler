/** Das erfundene Beispiel der Webseite soll zeigen, was Planwandler kann, und keine Fragen aufwerfen. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NasLeser } from '../src/nas/leser.ts';
import { flurstueckAn } from '../src/plan/flurstueck.ts';
import type { Ebene } from '../src/plan/modell.ts';
import { wandleUm, type Einstellungen } from '../src/umwandeln.ts';

const XML = readFileSync(new URL('../web/beispiel.xml', import.meta.url), 'utf8');
const leser = new NasLeser();
leser.schreibe(XML);
const nas = leser.beende();
const wandle = (einstellungen: Partial<Einstellungen> = {}) => wandleUm(nas, { massstab: 500, ...einstellungen });

const { plan, flurstuecke, ebenen, zusammenfassung } = wandle({ fuellung: true });
const inhalte = (ebene: Ebene, von = plan) => von.texte.filter((text) => text.ebene === ebene).map(({ inhalt }) => inhalt);

describe('Beispiel', () => {
  it('ergibt einen Plan ohne Hinweise', () => {
    expect(zusammenfassung.filter((zeile) => zeile.startsWith('Hinweis:'))).toEqual([]);
    expect(zusammenfassung).toContain('Koordinatensystem: ETRS89_UTM32');
  });

  it('zeigt eine Straße mit Häusern, einen Weg und einen Bach', () => {
    expect(inhalte('STRASSENNAME').sort()).toEqual(['Musterstraße', 'Probeweg']);
    expect(inhalte('GEWAESSERNAME')).toEqual(['Beispielbach']);
    expect(inhalte('HAUSNUMMER').length).toBeGreaterThanOrEqual(12);
    expect(inhalte('GESCHOSSE')).toEqual(expect.arrayContaining(['I', 'II']));
    expect(ebenen).toEqual(expect.arrayContaining(['GRENZE', 'GRENZPUNKT', 'GEBAEUDE', 'WEG', 'FLIESSRICHTUNG', 'NUTZUNG_UMRISS', 'FUELLUNG_GEWAESSER']));
  });

  it('enthält einfache Nummern und Bruchnummern', () => {
    // Der Strich gehört nur zu Bruchnummern.
    const brueche = plan.linien.filter(({ ebene }) => ebene === 'FLURSTUECKSNUMMER').length;
    expect(brueche).toBeGreaterThanOrEqual(5);
    expect(inhalte('FLURSTUECKSNUMMER').length).toBeGreaterThan(2 * brueche);
  });

  it('sagt auch im Plan selbst, dass der Ort erfunden ist', () => {
    expect(inhalte('LAGENAME')).toContain('Erfundenes Feld');
  });

  it('lässt sich Haus für Haus anklicken', () => {
    for (const { inhalt, x, y } of plan.texte.filter(({ ebene }) => ebene === 'HAUSNUMMER')) {
      const treffer = [...new Set(flurstuecke.map(({ gruppe }) => gruppe))]
        .filter((id) => flurstueckAn(flurstuecke.filter(({ gruppe }) => gruppe === id), { x, y }));
      expect(treffer, `Haus ${inhalt} liegt auf genau einem Flurstück`).toHaveLength(1);
      const einzeln = wandle({ ausschnitt: { flurstueck: treffer[0]! } }).plan;
      expect(inhalte('HAUSNUMMER', einzeln)).toContain(inhalt);
      expect(einzeln.linien.some(({ ebene }) => ebene === 'GEBAEUDE')).toBe(true);
    }
  });

  it('enthält keine Personen- oder Buchungsdaten', () => {
    expect(XML).not.toMatch(/AX_(Person|Anschrift|Namensnummer|Buchung)/);
  });
});
