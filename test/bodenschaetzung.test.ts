import { describe, expect, it } from 'vitest';
import { NasLeser } from '../src/nas/leser.ts';
import { erstellePlan } from '../src/plan/aufloesen.ts';
import type { Plan } from '../src/plan/modell.ts';
import { auszug, flaeche, objekt, pfeil, QUADRAT, text } from './hilfe/nas.ts';
import { plane } from './hilfe/plan.ts';

const LAGE = `<position>${flaeche(QUADRAT)}</position>`;
const felder = (werte: Record<string, string | string[]>) =>
  Object.entries(werte).flatMap(([name, wert]) => [wert].flat().map((w) => `<${name}>${w}</${name}>`)).join('');
const boden = (werte: Record<string, string | string[]>) => objekt('AX_Bodenschaetzung', 'B1', LAGE + felder(werte));
const ACKER = {
  nutzungsart: '1000', bodenart: '2100', zustandsstufe: '1300', entstehungsart: '1000',
  bodenzahlOderGruenlandgrundzahl: '44', ackerzahlOderGruenlandzahl: '45',
};
const WIESE = {
  nutzungsart: '3000', bodenart: '2100', bodenstufe: '2200', klimastufe: '6100', wasserverhaeltnisse: '7300',
  bodenzahlOderGruenlandgrundzahl: '37', ackerzahlOderGruenlandzahl: '37',
};
const BESCHRIFTUNG = text('T1', { art: 'BSA', ziel: 'B1', pos: '100 200', vertikal: 'Basis' });
const texte = (plan: Plan) => plan.texte.filter((t) => t.ebene === 'BODENSCHAETZUNG');
const zeilen = (werte: Record<string, string | string[]>) => texte(plane(boden(werte), BESCHRIFTUNG)).map((t) => t.inhalt);

/** Format 6.0 fasst Angaben zu Acker und Wiese in gemeinsamen Feldern zusammen. */
describe('Bodenschätzung im Format 6.0', () => {
  const plane6 = (...objekte: string[]): Plan => {
    const leser = new NasLeser({ auchFormat6: true });
    leser.schreibe(auszug(...objekte).replace('gid/7.1', 'gid/6.0'));
    return erstellePlan(leser.beende().objekte, { massstab: 500 });
  };
  const zahlen = { bodenzahlOderGruenlandgrundzahl: '44', ackerzahlOderGruenlandzahl: '45' };

  it.each([
    ['Ackerland', { kulturart: '1000', zustandsstufeOderBodenstufe: '1300', entstehungsartOderKlimastufeWasserverhaeltnisse: ['1000', '3000'] }, 'lS3DAl'],
    ['Grünland-Acker', { kulturart: '4000', zustandsstufeOderBodenstufe: '2200', entstehungsartOderKlimastufeWasserverhaeltnisse: ['6100', '7300'] }, '(lSIIa3)'],
    ['unbekannte Schlüssel', { kulturart: '1000', zustandsstufeOderBodenstufe: '9999', entstehungsartOderKlimastufeWasserverhaeltnisse: '9999' }, 'lS??'],
  ])('%s', (_name, werte, erwartet) => {
    expect(texte(plane6(boden({ bodenart: '2100', ...werte, ...zahlen }), BESCHRIFTUNG)).map(({ inhalt }) => inhalt)).toEqual([erwartet, '44/45']);
  });

  it('liest die Wertzahl am Grabloch', () => {
    const loch = objekt('AX_GrablochDerBodenschaetzung', 'L1', LAGE + felder({ bodenzahlOderGruenlandgrundzahl: '66' }));
    expect(texte(plane6(loch, text('T1', { art: 'WGL_TEXT', ziel: 'L1' })))).toMatchObject([{ inhalt: '66' }]);
  });
});

describe('Bodenschätzung', () => {
  it('zeichnet den Umriss der bewerteten Fläche', () => {
    expect(plane(boden(ACKER)).linien).toMatchObject([{ ebene: 'BODENSCHAETZUNG', geschlossen: true }]);
  });

  it('schreibt das Klassenzeichen über die Wertzahlen', () => {
    expect(texte(plane(boden(ACKER), BESCHRIFTUNG))).toMatchObject([
      { inhalt: 'lS3D', x: 100, y: 202.5, hoehe: 1.75, horizontal: 'mitte', vertikal: 'basis' },
      { inhalt: '44/45', x: 100, y: 200 },
    ]);
  });

  it.each([
    ['Ackerland', ACKER, 'lS3D'],
    ['Acker-Grünland in Klammern', { ...ACKER, nutzungsart: '2000' }, '(lS3D)'],
    ['Grünland mit Boden-, Klima- und Wasserstufe', WIESE, 'lSIIa3'],
    ['Grünland-Acker in Klammern', { ...WIESE, nutzungsart: '4000' }, '(lSIIa3)'],
    ['Mischböden', { ...WIESE, bodenart: '6210', bodenstufe: '2400' }, 'MoS-a3'],
    ['Schichtböden', { ...ACKER, bodenart: '7110', zustandsstufe: '1800' }, 'S/sL-D'],
    ['mehrere Entstehungsarten', { ...ACKER, entstehungsart: ['2000', '3000'] }, 'lS3LöAl'],
  ])('bildet das Klassenzeichen: %s', (_, werte, erwartet) => {
    expect(zeilen(werte)[0]).toBe(erwartet);
  });

  it('nennt sonstige Angaben in einer dritten Zeile', () => {
    const plan = plane(boden({ ...ACKER, sonstigeAngaben: ['1300', '3000'] }), BESCHRIFTUNG);
    expect(texte(plan)[2]).toMatchObject({ inhalt: 'Wa gt N', y: 197.5 });
  });

  it('kommt ohne Wertzahlen aus', () => {
    const { bodenzahlOderGruenlandgrundzahl: _, ackerzahlOderGruenlandzahl: __, ...ohne } = ACKER;
    expect(zeilen(ohne)).toEqual(['lS3D']);
    expect(zeilen({ ...ohne, bodenzahlOderGruenlandgrundzahl: '44' })).toEqual(['lS3D', '44']);
  });

  it('zeigt unbekannte Schlüssel als Fragezeichen und meldet sie', () => {
    const plan = plane(boden({ ...ACKER, bodenart: '9999' }), BESCHRIFTUNG);
    expect(texte(plan)[0]!.inhalt).toBe('?3D');
    expect(plan.hinweise).toEqual(['1 Bodenschätzung mit unbekanntem Schlüssel, im Plan mit „?“ gekennzeichnet']);
  });

  it('ordnet Pfeile und Haken der Bodenschätzung ihrer Ebene zu', () => {
    const haken = objekt('AP_PPO', 'S1', '<position><gml:Point><gml:pos>100 200</gml:pos></gml:Point></position><art>Haken</art><dientZurDarstellungVon xlink:href="urn:adv:oid:B1"/>');
    const { linien } = plane(boden(ACKER), pfeil('P1', 'B1', '0 0 5 5'), haken);
    // Umriss, Schaft und Spitze des Pfeils, Haken
    expect(linien.map((l) => l.ebene)).toEqual(Array(4).fill('BODENSCHAETZUNG'));
  });
});

describe('Grabloch', () => {
  it('bekommt ein Kreuz am Standort und die Wertzahl im Kreis daneben', () => {
    const plan = plane(
      objekt('AX_GrablochDerBodenschaetzung', 'G1',
        '<position><gml:Point><gml:pos>110 200</gml:pos></gml:Point></position><bodenzahlOderGruenlandgrundzahlGrabloch>36</bodenzahlOderGruenlandgrundzahlGrabloch>'),
      objekt('AP_PPO', 'S1', '<position><gml:Point><gml:pos>100 200</gml:pos></gml:Point></position><art>WGL</art><dientZurDarstellungVon xlink:href="urn:adv:oid:G1"/>'),
      text('T1', { art: 'WGL_TEXT', ziel: 'G1', pos: '100 200' }),
    );
    expect(plan.linien.map((l) => [l.ebene, l.geschlossen])).toEqual([
      ['BODENSCHAETZUNG', false], ['BODENSCHAETZUNG', false], ['BODENSCHAETZUNG', true],
    ]);
    for (const { x, y } of plan.linien.slice(0, 2).flatMap((l) => l.ecken)) expect(Math.hypot(x - 110, y - 200)).toBeCloseTo(0.75);
    expect(texte(plan)).toMatchObject([{ inhalt: '36', x: 100, y: 200, horizontal: 'mitte', vertikal: 'mitte' }]);
    expect(plan.hinweise).toEqual([]);
  });
});

describe('Bewertung und Musterstücke', () => {
  it('zeichnet bewertete Flächen gestrichelt und ohne ihre Klassifizierung', () => {
    const plan = plane(objekt('AX_Bewertung', 'W1', `${LAGE}<klassifizierung>3410</klassifizierung>`), text('T1', { art: 'KLA', ziel: 'W1' }));
    expect(plan.linien).toMatchObject([{ ebene: 'BEWERTUNG', geschlossen: true, strichlaenge: 1.5 }]);
    expect(plan.texte).toEqual([]);
  });

  it('meldet Musterstücke, die noch nicht gezeichnet werden', () => {
    expect(plane(objekt('AX_MusterUndVergleichsstueck', 'M1', LAGE)).hinweise)
      .toEqual(['1 Musterstück der Bodenschätzung nicht gezeichnet']);
  });
});
