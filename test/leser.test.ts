import { describe, expect, it } from 'vitest';
import { NasLeser } from '../src/nas/leser.ts';
import {
  auszug, bogen, flaeche as geometrie, koordinatenangabe, linie, mehrteilig as mehrteiligeGeometrie, nba, objekt, QUADRAT,
} from './hilfe/nas.ts';

const inPosition = (xml: string) => `<position>${xml}</position>`;
const flaeche = (...ringe: [string, ...string[]]) => inPosition(geometrie(...ringe));
const mehrteilig = (...teile: string[]) => inPosition(mehrteiligeGeometrie(...teile));

function leseAlles(xml: string, stueck = xml.length) {
  const leser = new NasLeser();
  for (let i = 0; i < xml.length; i += stueck) leser.schreibe(xml.slice(i, i + stueck));
  return leser.beende();
}
const lies = (xml: string, stueck?: number) => leseAlles(xml, stueck).objekte;

describe('NasLeser', () => {
  it('liest Flurstück und Gebäude mit Kennung', () => {
    const objekte = lies(auszug(
      objekt('AX_Flurstueck', 'F1', flaeche(QUADRAT)),
      objekt('AX_Gebaeude', 'G1', flaeche(QUADRAT)),
    ));
    expect(objekte.map((o) => [o.typ, o.id])).toEqual([['AX_Flurstueck', 'F1'], ['AX_Gebaeude', 'G1']]);
    expect(objekte[0]!.flaechen[0]!.aussen).toHaveLength(4);
  });

  it('liefert bei beliebiger Stückelung dasselbe', () => {
    const xml = auszug(objekt('AX_Flurstueck', 'F1', flaeche(QUADRAT)));
    expect(lies(xml, 7)).toEqual(lies(xml));
  });

  it('trennt Außenring und Löcher', () => {
    const loch = linie('2 2 4 2 4 4 2 2');
    const [f] = lies(auszug(objekt('AX_Flurstueck', 'F1', flaeche(QUADRAT, loch, loch))));
    expect(f!.flaechen[0]!.innen.map((r) => r.length)).toEqual([3, 3]);
  });

  it('liest mehrteilige Flächen', () => {
    const [f] = lies(auszug(objekt('AX_Flurstueck', 'F1', mehrteilig(geometrie(QUADRAT), geometrie(QUADRAT)))));
    expect(f!.flaechen).toHaveLength(2);
  });

  it('liest Bögen', () => {
    const [g] = lies(auszug(objekt('AX_Gebaeude', 'G1', flaeche(linie('-1 0 1 0') + bogen('1 0 0 1 -1 0')))));
    expect(g!.flaechen[0]!.aussen[1]!.bulge).toBeCloseTo(1);
  });

  it('übernimmt keine Eigentümerdaten', () => {
    const objekte = lies(auszug(
      objekt('AX_Person', 'P1', '<nachnameOderFirma>Geheim</nachnameOderFirma>'),
      objekt('AX_Anschrift', 'A1', '<hausnummer>7</hausnummer>'),
      objekt('AX_Namensnummer', 'N1', '<laufendeNummerNachDIN1421>1</laufendeNummerNachDIN1421>'),
      objekt('AX_Flurstueck', 'F1', flaeche(QUADRAT)),
    ));
    expect(objekte.map((o) => o.typ)).toEqual(['AX_Flurstueck']);
    expect(JSON.stringify(objekte)).not.toContain('Geheim');
  });

  it('nennt bei fehlerhafter Geometrie das Objekt', () => {
    const xml = auszug(objekt('AX_Flurstueck', 'F9', flaeche(linie('0 0 10 0 10 10'))));
    expect(() => lies(xml)).toThrow(/AX_Flurstueck F9.*geschlossen.*Frag beim Amt/);
  });

  it('meldet nicht unterstützte Kurven, statt sie wegzulassen', () => {
    const spline = '<gml:curveMember><gml:Curve><gml:segments><gml:CubicSpline><gml:posList>0 0 1 1</gml:posList></gml:CubicSpline></gml:segments></gml:Curve></gml:curveMember>';
    expect(() => lies(auszug(objekt('AX_Gebaeude', 'G1', flaeche(spline))))).toThrow(/CubicSpline.*Frag beim Amt/);
  });

  it('lehnt andere Formatversionen ab', () => {
    expect(() => lies(auszug(objekt('AX_Flurstueck', 'F1', flaeche(QUADRAT))).replace('gid/7.1', 'gid/6.0'))).toThrow(/Format 6\.0.*Format 7.*Bitte das Amt/);
  });

  it('liest Format 6.0 nur, wenn es ausdrücklich erlaubt ist, wie beim Dienst in Sachsen', () => {
    const leser = new NasLeser({ auchFormat6: true });
    leser.schreibe(auszug(objekt('AX_Flurstueck', 'F1', flaeche(QUADRAT))).replace('gid/7.1', 'gid/6.0'));
    expect(leser.beende().objekte).toHaveLength(1);
    expect(() => new NasLeser({ auchFormat6: true }).schreibe(auszug().replace('gid/7.1', 'gid/5.1'))).toThrow(/Format 5\.1/);
  });

  it('merkt sich an Hausnummern Gebäude und Flurstück, an anderen Objekten nicht', () => {
    const verweise = '<beziehtSichAuf xlink:href="urn:adv:oid:G1"/><gehoertZu xlink:href="urn:adv:oid:F1"/>';
    const objekte = lies(auszug(objekt('AX_LagebezeichnungMitHausnummer', 'H1', verweise), objekt('AX_Gebaeude', 'G1', verweise)));
    expect(objekte.map((o) => o.verweise)).toEqual([{ beziehtSichAuf: ['G1'], gehoertZu: ['F1'] }, {}]);
  });

  it('lehnt andere Dateien und abgebrochene XML ab', () => {
    expect(() => lies('<html><body/></html>')).toThrow(/keine NAS-Datei.*richtige Datei/);
    expect(() => lies(auszug(objekt('AX_Gebaeude', 'G1', flaeche(QUADRAT))).slice(0, -40))).toThrow(/unvollständig.*noch einmal herunter/);
  });
});

describe('NBA-Lieferung', () => {
  const f1 = objekt('AX_Flurstueck', 'F1', flaeche(QUADRAT));

  it('liest reine Insert-Lieferungen', () => {
    const g1 = objekt('AX_Gebaeude', 'G1', flaeche(QUADRAT));
    expect(lies(nba(`<wfs:Insert>${f1}</wfs:Insert>`, `<wfs:Insert>${g1}</wfs:Insert>`)).map((o) => o.id)).toEqual(['F1', 'G1']);
  });

  it.each([
    ['Replace', `<wfs:Replace>${f1}<fes:Filter><fes:ResourceId rid="F1"/></fes:Filter></wfs:Replace>`],
    ['Replace', `<wfsext:Replace vendorId="AdV" safeToIgnore="false">${f1}</wfsext:Replace>`],
    ['Delete', '<wfs:Delete typeName="AX_Flurstueck"><fes:Filter><fes:ResourceId rid="F1"/></fes:Filter></wfs:Delete>'],
    ['Update', '<wfs:Update typeName="AX_Flurstueck"/>'],
  ])('lehnt Änderungen mit %s ab', (art, operation) => {
    expect(() => lies(nba(`<wfs:Insert>${f1}</wfs:Insert>`, operation))).toThrow(new RegExp(`Änderungen.*${art}.*vollständige`));
  });
});

describe('Koordinatensystem', () => {
  const UTM32 = 'urn:adv:crs:ETRS89_UTM32';
  const UTM33 = 'urn:adv:crs:ETRS89_UTM33';
  /** Flurstück, dessen Geometrie ihr Koordinatensystem selbst nennt. */
  const mitSystem = (id: string, system: string) =>
    objekt('AX_Flurstueck', id, flaeche(QUADRAT).replace('<gml:Surface>', `<gml:Surface srsName="${system}">`));
  const ohneSystem = objekt('AX_Flurstueck', 'F0', flaeche(QUADRAT));

  it('liest die Angabe an der Geometrie', () => {
    const ergebnis = leseAlles(auszug(mitSystem('F1', UTM33), mitSystem('F2', UTM33)));
    expect([ergebnis.koordinatensystem, ergebnis.hinweise]).toEqual(['ETRS89_UTM33', []]);
  });

  it('liest die zentrale Angabe, auch bei beliebiger Stückelung', () => {
    const xml = nba(koordinatenangabe(UTM32), `<wfs:Insert>${ohneSystem}</wfs:Insert>`);
    for (const stueck of [xml.length, 7]) {
      const ergebnis = leseAlles(xml, stueck);
      expect([ergebnis.koordinatensystem, ergebnis.hinweise]).toEqual(['ETRS89_UTM32', []]);
    }
  });

  it('beachtet nur die zentrale Angabe, die als Standard gilt', () => {
    const angaben = koordinatenangabe(UTM33, false) + koordinatenangabe(UTM32);
    expect(leseAlles(auszug(angaben, ohneSystem)).koordinatensystem).toBe('ETRS89_UTM32');
  });

  it('meldet eine fehlende Angabe', () => {
    for (const xml of [auszug(ohneSystem), auszug(koordinatenangabe(UTM32, false), ohneSystem)]) {
      const ergebnis = leseAlles(xml);
      expect(ergebnis.koordinatensystem).toBeUndefined();
      expect(ergebnis.hinweise).toEqual([expect.stringMatching(/kein Koordinatensystem/)]);
    }
  });

  it('meldet mehrere zentrale Standardangaben als nicht eindeutig', () => {
    const ergebnis = leseAlles(auszug(koordinatenangabe(UTM32) + koordinatenangabe(UTM33), ohneSystem));
    expect(ergebnis.koordinatensystem).toBeUndefined();
    expect(ergebnis.hinweise).toEqual([expect.stringMatching(/nicht eindeutig.*ETRS89_UTM32, ETRS89_UTM33/)]);
  });

  it('meldet, wenn die zentrale Angabe den Geometrien widerspricht', () => {
    const ergebnis = leseAlles(auszug(koordinatenangabe(UTM32), mitSystem('F1', UTM33)));
    expect(ergebnis.koordinatensystem).toBe('ETRS89_UTM33');
    expect(ergebnis.hinweise).toEqual([expect.stringMatching(/ETRS89_UTM32.*ETRS89_UTM33/)]);
  });

  it('meldet, wenn die Angabe nur an einem Teil der Geometrien steht', () => {
    const ergebnis = leseAlles(auszug(ohneSystem, mitSystem('F1', UTM33)));
    expect(ergebnis.koordinatensystem).toBe('ETRS89_UTM33');
    expect(ergebnis.hinweise).toEqual([expect.stringMatching(/^Nur ein Teil.*ETRS89_UTM33/)]);
  });

  it('lehnt Geometrien in verschiedenen Koordinatensystemen ab', () => {
    const gemischt = /verschiedene Koordinatensysteme.*ETRS89_UTM32, ETRS89_UTM33.*Bitte das Amt/;
    expect(() => lies(auszug(mitSystem('F1', UTM32), mitSystem('F2', UTM33)))).toThrow(gemischt);
    expect(() => lies(auszug(koordinatenangabe(UTM32), mitSystem('F2', UTM33), ohneSystem))).toThrow(gemischt);
  });

  it('übergeht Zusatzgeometrien, die nicht gezeichnet werden', () => {
    const zusatz = `<objektkoordinaten><gml:Point srsName="${UTM32}"><gml:pos>1 1</gml:pos></gml:Point></objektkoordinaten>`;
    const xml = mitSystem('F1', UTM33).replace('</AX_Flurstueck>', `${zusatz}</AX_Flurstueck>`);
    expect(leseAlles(auszug(xml)).koordinatensystem).toBe('ETRS89_UTM33');
  });
});
