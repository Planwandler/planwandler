import { describe, expect, it } from 'vitest';
import { flaeche, gebaeudeMitGeschossen, grenzpunkt, linie, objekt, punktort, QUADRAT, text } from './hilfe/nas.ts';
import { plane } from './hilfe/plan.ts';

describe('Geschosszahlen', () => {
  it.each([['1', 'I'], ['4', 'IV'], ['9', 'IX'], ['14', 'XIV'], ['40', 'XL']])('schreibt %s als %s', (zahl, roemisch) => {
    expect(plane(gebaeudeMitGeschossen('G1', zahl, QUADRAT)).texte).toMatchObject([{ ebene: 'GESCHOSSE', inhalt: roemisch }]);
  });

  it('lässt Gebäude ohne brauchbare Angabe unbeschriftet', () => {
    expect(plane(gebaeudeMitGeschossen('G1', '0', QUADRAT)).texte).toEqual([]);
  });

  it('liegt auch bei winkligem Grundriss im Gebäude', () => {
    const winkel = linie('0 0 20 0 20 4 4 4 4 20 0 20 0 0');
    const [t] = plane(gebaeudeMitGeschossen('G1', '2', winkel)).texte;
    expect(t!.x > 0 && t!.y > 0 && t!.x < 20 && t!.y < 20).toBe(true);
    expect(t!.x < 4 || t!.y < 4).toBe(true);
  });

  it('weicht der Hausnummer aus', () => {
    const haus = objekt('AX_Gebaeude', 'G1', `<position>${flaeche(QUADRAT)}</position><anzahlDerOberirdischenGeschosse>2</anzahlDerOberirdischenGeschosse><zeigtAuf xlink:href="urn:adv:oid:H1"/>`);
    const nummer = objekt('AX_LagebezeichnungMitHausnummer', 'H1', '<lagebezeichnung><AX_Lagebezeichnung><unverschluesselt>A</unverschluesselt></AX_Lagebezeichnung></lagebezeichnung><hausnummer>12</hausnummer>');
    const plan = plane(haus, nummer, text('T1', { art: 'HNR', ziel: 'H1', pos: '5 5' }));
    const g = plan.texte.find((t) => t.ebene === 'GESCHOSSE')!;
    expect(Math.hypot(g.x - 5, g.y - 5)).toBeGreaterThan(1.5);
  });

  it('verkleinert die Zahl in schmalen Gebäuden', () => {
    const [t] = plane(gebaeudeMitGeschossen('G1', '1', linie('0 0 10 0 10 0.8 0 0.8 0 0'))).texte;
    expect(t!.hoehe).toBeLessThan(0.8);
  });
});

describe('Grenzpunkte', () => {
  it('zeichnet Punkte mit Marke größer als Punkte ohne Marke', () => {
    const plan = plane(grenzpunkt('P1', '1000'), punktort('O1', 'P1', '3 4'), punktort('O2', 'P2', '5 6'), grenzpunkt('P2', '9500'));
    expect(plan.kreise.map((k) => [k.ebene, k.x, k.y])).toEqual([['GRENZPUNKT', 3, 4], ['GRENZPUNKT', 5, 6]]);
    expect(plan.kreise[0]!.radius).toBeGreaterThan(plan.kreise[1]!.radius);
  });
  it('übergeht Orte anderer Punkte und solche, die nicht in die Karte sollen', () => {
    const plan = plane(grenzpunkt('P1', '1000'), punktort('O1', 'P1', '3 4', false), punktort('O2', 'GEBAEUDEPUNKT', '5 6'));
    expect(plan.kreise).toEqual([]);
    expect(plan.hinweise).toEqual([]);
  });
  it('meldet Grenzpunkte ohne Koordinate', () => {
    expect(plane(grenzpunkt('P1', '1000')).hinweise).toEqual(['1 Grenzpunkt ohne Koordinate weggelassen']);
  });
});

describe('Nutzung', () => {
  it.each(['AX_Wohnbauflaeche', 'AX_Strassenverkehr', 'AX_Wald', 'AX_Fliessgewaesser'])('zeichnet den Umriss von %s', (typ) => {
    const plan = plane(objekt(typ, 'N1', `<position>${flaeche(QUADRAT)}</position>`));
    expect(plan.linien.map((l) => l.ebene)).toEqual(['NUTZUNG_UMRISS']);
  });
});
