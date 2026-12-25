import { describe, expect, it } from 'vitest';
import type { NasObjekt } from '../src/nas/leser.ts';
import { VereinfachtLeser, zerlegeLage } from '../src/nas/vereinfacht.ts';
import { DIENSTFEHLER } from './hilfe/nas.ts';
import { einfach, einfacheAntwort, rechteck, ring } from './hilfe/vereinfacht.ts';

const HAUS = rechteck(0, 0, 10, 10);
function lies(...objekte: string[]) {
  const leser = new VereinfachtLeser();
  leser.schreibe(einfacheAntwort(objekte));
  return leser.beende();
}
const vomTyp = (objekte: NasObjekt[], typ: string): NasObjekt[] => objekte.filter((objekt) => objekt.typ === typ);
/** Zu jedem Gebäude seine Adressen in Klartext. */
const adressen = (objekte: NasObjekt[]): Record<string, string[]> => {
  const nummern = new Map(vomTyp(objekte, 'AX_LagebezeichnungMitHausnummer').map(({ id, felder }) => [id, `${felder.unverschluesselt} ${felder.hausnummer}`]));
  return Object.fromEntries(vomTyp(objekte, 'AX_Gebaeude').map(({ id, verweise }) => [id, (verweise.zeigtAuf ?? []).map((ziel) => nummern.get(ziel)!)]));
};

describe('zerlegeLage', () => {
  it.each([
    ['Lindenweg 7', [['Lindenweg', ['7']]]],
    ['Lindenweg 7a, 7 B,9-11', [['Lindenweg', ['7a', '7 B', '9-11']]]],
    ['Ringstraße 3, 5; Am Teich 1', [['Ringstraße', ['3', '5']], ['Am Teich', ['1']]]],
    ['Ringstraße 3; Am Teich 1; Ringstraße 5', [['Ringstraße', ['3', '5']], ['Am Teich', ['1']]]],
    ['Marktweg 14,14, Ortsteil 0130', [['Marktweg', ['14']]]],
    ['Straße des 17. Juni 5', [['Straße des 17. Juni', ['5']]]],
    ['Siedlung 2 14', [['Siedlung 2', ['14']]]],
    ['Lindenweg', [['Lindenweg', []]]],
    ['Teichplatz 00, Ortsteil 0130', [['Teichplatz', []]]],
    ['Ringstraße 43, Ortsteil Großdorf-Süd', [['Ringstraße', ['43']]]],
    ['K 17; Lindenweg', [['K 17', []], ['Lindenweg', []]]],
    ['Lindenweg ; ', [['Lindenweg', []]]],
    ['', []],
  ])('versteht „%s“', (text, erwartet) => {
    expect(zerlegeLage(text).map(({ strasse, nummern }) => [strasse, nummern])).toEqual(erwartet);
  });
});

describe('VereinfachtLeser', () => {
  it('liest Flurstücke mit beiden Schreibweisen der Nummer', () => {
    const { objekte, koordinatensystem } = lies(
      einfach('Flurstueck', 'F1', HAUS, { flurstnr: '127/3' }), einfach('Flurstueck', 'F2', HAUS, { flurstnr: '44' }),
      einfach('Flurstueck', 'F3', HAUS, { flstnrzae: '643', flstnrnen: '4' }), einfach('Flurstueck', 'F4', HAUS, { flstnrzae: '12', flstnrnen: '' }));
    expect(koordinatensystem).toBe('ETRS89_UTM32');
    expect(objekte.map(({ typ, id, felder }) => [typ, id, felder])).toEqual([
      ['AX_Flurstueck', 'F1', { zaehler: '127', nenner: '3' }], ['AX_Flurstueck', 'F2', { zaehler: '44' }],
      ['AX_Flurstueck', 'F3', { zaehler: '643', nenner: '4' }], ['AX_Flurstueck', 'F4', { zaehler: '12' }]]);
    expect(objekte[0]!.flaechen[0]!.aussen).toHaveLength(4);
  });

  it('liest auch Feldnamen in Großbuchstaben', () => {
    const { objekte } = lies(einfach('Flurstueck', 'F1', HAUS, { flstnrzae: '7' }, 'SHAPE').replaceAll('ave:oid', 'ave:OID').replaceAll('ave:flstnrzae', 'ave:FLSTNRZAE'));
    expect(objekte).toMatchObject([{ id: 'F1', felder: { zaehler: '7' }, flaechen: [{ innen: [] }] }]);
  });

  it('behält Kreisbögen und Löcher', () => {
    const bogen = '<gml:Curve><gml:segments><gml:Arc><gml:posList>0 0 5 -5 10 0</gml:posList></gml:Arc><gml:LineStringSegment><gml:posList>10 0 10 10 0 10 0 0</gml:posList></gml:LineStringSegment></gml:segments></gml:Curve>';
    const flaeche = `<gml:MultiSurface srsName="urn:ogc:def:crs:EPSG::25832"><gml:surfaceMember><gml:Polygon><gml:exterior><gml:Ring><gml:curveMember>${bogen}</gml:curveMember></gml:Ring></gml:exterior>` +
      `<gml:interior>${ring('2 2 4 2 4 4 2 2')}</gml:interior></gml:Polygon></gml:surfaceMember></gml:MultiSurface>`;
    const { aussen, innen } = lies(einfach('Flurstueck', 'F1', flaeche)).objekte[0]!.flaechen[0]!;
    expect(aussen[0]!.bulge).toBeCloseTo(1);
    expect(innen).toHaveLength(1);
  });

  it.each([
    ['Gebäude', 'Wohngebäude', 'AX_Gebaeude', {}], ['Gebaeude', 'Wohngebäude', 'AX_Gebaeude', {}], ['Bauteil', 'Durchfahrt im Gebäude', 'AX_Bauteil', {}],
    ['Turm', '', 'AX_Turm', {}], ['Sonstiges Bauwerk Oder Sonstige Einrichtung', 'Überdachung', 'AX_SonstigesBauwerkOderSonstigeEinrichtung', { bauwerksfunktion: '1610' }],
    ['Bauwerk oder Anlage für Industrie und Gewerbe', '', 'AX_BauwerkOderAnlageFuerIndustrieUndGewerbe', {}],
  ])('ordnet „%s“ zu', (gebnutzbez, funktion, typ, felder) => {
    expect(lies(einfach('GebaeudeBauwerk', 'G1', HAUS, { gebnutzbez, funktion })).objekte).toMatchObject([{ typ, felder }]);
  });

  it('zeichnet unbekannte Bauwerke trotzdem und sagt das', () => {
    const { objekte, hinweise } = lies(einfach('GebaeudeBauwerk', 'G1', HAUS, { gebnutzbez: 'Luftschloss' }));
    expect(objekte).toMatchObject([{ typ: 'AX_SonstigesBauwerkOderSonstigeEinrichtung' }]);
    expect(hinweise.join()).toMatch(/1 Bauwerk .*unbekannt/);
  });

  it('übernimmt die Zahl der Geschosse', () => {
    expect(lies(einfach('GebaeudeBauwerk', 'G1', HAUS, { gebnutzbez: 'Gebäude', anzahlgs: '3' })).objekte[0]!.felder).toEqual({ anzahlDerOberirdischenGeschosse: '3' });
  });

  it.each([
    ['Straßenverkehr', 'AX_Strassenverkehr'], ['Strassenverkehr', 'AX_Strassenverkehr'], ['Sport-, Freizeit- und Erholungsfläche', 'AX_SportFreizeitUndErholungsflaeche'],
    ['Sport Freizeit Und Erholungsflaeche', 'AX_SportFreizeitUndErholungsflaeche'], ['Unland/Vegetationslose Fläche', 'AX_UnlandVegetationsloseFlaeche'], ['Fliessgewässer', 'AX_Fliessgewaesser'],
  ])('ordnet die Nutzung „%s“ zu', (nutzart, typ) => {
    expect(lies(einfach('Nutzung', 'N1', HAUS, { nutzart })).objekte).toMatchObject([{ typ }]);
  });

  it('nennt Nutzungen, die es nicht kennt', () => {
    const { objekte, hinweise } = lies(einfach('Nutzung', 'N1', HAUS, { nutzart: 'Wolke' }));
    expect(objekte).toEqual([]);
    expect(hinweise.join()).toMatch(/1 Nutzungsfläche .*weggelassen/);
  });

  it('fügt Teile mit derselben Kennung zusammen', () => {
    const { objekte } = lies(einfach('Nutzung', 'N1', HAUS, { nutzart: 'Wald' }), einfach('Nutzung', 'N1', rechteck(20, 0, 30, 10), { nutzart: 'Wald' }));
    expect(objekte).toHaveLength(1);
    expect(objekte[0]!.flaechen).toHaveLength(2);
  });

  it('liest Grenzpunkte mit ihrer Abmarkung', () => {
    const punkt = '<gml:Point srsName="urn:ogc:def:crs:EPSG::25832"><gml:pos>5 6</gml:pos></gml:Point>';
    const { objekte } = lies(einfach('Grenzpunkt', 'P1', punkt, { gml_id: 'P1', abmarkung_marke: '9500' }, 'the_geom'));
    expect(vomTyp(objekte, 'AX_Grenzpunkt')).toMatchObject([{ id: 'P1', felder: { abmarkung_Marke: '9500' } }]);
    expect(vomTyp(objekte, 'AX_PunktortTA')).toMatchObject([{ punkte: [{ x: 5, y: 6 }], verweise: { istTeilVon: ['P1'] } }]);
  });

  describe('verbindet Gebäude und Hausnummern', () => {
    const haus = (oid: string, lagebeztxt: string, breite = 10): string => einfach('GebaeudeBauwerk', oid, rechteck(0, 0, breite, 10), { gebnutzbez: 'Gebäude', lagebeztxt });

    it('über die Lagebezeichnung', () => {
      expect(adressen(lies(haus('G1', 'Lindenweg 7, 9; Am Teich 1'), haus('G2', ''), haus('G3', 'Lindenweg')).objekte))
        .toEqual({ G1: ['Lindenweg 7', 'Lindenweg 9', 'Am Teich 1'], G2: [], G3: [] });
    });

    it('auch wenn mehrere Gebäude dieselbe Nummer haben', () => {
      const { objekte } = lies(haus('G1', 'Lindenweg 7'), haus('G2', 'Lindenweg 7'));
      expect(adressen(objekte)).toEqual({ G1: ['Lindenweg 7'], G2: ['Lindenweg 7'] });
      expect(vomTyp(objekte, 'AX_LagebezeichnungMitHausnummer')).toHaveLength(1);
    });

    it('möglichst genau: Eine Nummer gehört zum Gebäude mit der kürzesten Liste', () => {
      expect(adressen(lies(haus('G1', 'Lindenweg 5b,5c'), haus('G2', 'Lindenweg 5c'), haus('G3', 'Lindenweg 5b')).objekte))
        .toEqual({ G1: [], G2: ['Lindenweg 5c'], G3: ['Lindenweg 5b'] });
    });

    it('und trennt gleiche Straßen verschiedener Gemeinden', () => {
      const in_ = (oid: string, gmdschl: string): string => einfach('GebaeudeBauwerk', oid, HAUS, { gebnutzbez: 'Gebäude', lagebeztxt: 'Lindenweg 7', gmdschl });
      expect(vomTyp(lies(in_('G1', '01'), in_('G2', '02')).objekte, 'AX_LagebezeichnungMitHausnummer')).toHaveLength(2);
    });
  });

  it('merkt sich zu Flurstücken Straßen, Gewässer und Gewanne als Lage', () => {
    const lage = (oid: string, lagebeztxt: string, tntxt: string): string => einfach('Flurstueck', oid, HAUS, { lagebeztxt, tntxt });
    const { objekte } = lies(
      lage('F1', 'B 9; Lindenweg', 'Platz;103|Straßenverkehr;2594'), lage('F2', 'Am Bach', 'Fliessgewaesser; 20'), lage('F3', 'Im Moos 2. Gewann', 'Landwirtschaft / Ackerland;500'),
      lage('F4', 'Lindenweg 7', 'Wohnbaufläche;239'), lage('F5', 'Lindenweg', 'Wohnbaufläche;239'), lage('F6', 'Gemarkung Astadt', 'Straßenverkehr;20'), lage('F7', 'K 17', 'Straßenverkehr;20'));
    const lagen = new Map(vomTyp(objekte, 'AX_LagebezeichnungOhneHausnummer').map(({ id, felder }) => [id, `${felder.art} ${felder.unverschluesselt}`]));
    expect(vomTyp(objekte, 'AX_Flurstueck').map(({ verweise }) => lagen.get(verweise.zeigtAuf?.[0] ?? '')))
      .toEqual(['Strasse Lindenweg', 'Fliessgewaesser Am Bach', 'Gewanne Im Moos 2. Gewann', undefined, undefined, undefined, 'Strasse K 17']);
  });

  it.each([
    ['Strassenverkehr/Fahrbahn;1876|Strassenverkehr/Begleitfläche Straßenverkehr;1190', 'Strasse'], ['Platz(funktion:null);36|Weg;4', 'Platz'],
    ['Fliessgewaesser/Kanal;2311|Strassenverkehr;93', 'Fliessgewaesser'], ['Sport-, Freizeit- und Erholungsfläche(funktion:Grünanlage);80|Straßenverkehr(funktion:null);39', undefined],
    ['Unland/Vegetationslose Fläche;80', undefined],
  ])('versteht auch genauere Nutzungen wie „%s“', (tntxt, art) => {
    const lagen = vomTyp(lies(einfach('Flurstueck', 'F1', HAUS, { lagebeztxt: 'Am Tor', tntxt })).objekte, 'AX_LagebezeichnungOhneHausnummer');
    expect(lagen.map(({ felder }) => felder.art)).toEqual(art ? [art] : []);
  });

  it('übernimmt nichts, was nicht auf der Liste steht', () => {
    const { objekte } = lies(einfach('Flurstueck', 'F1', HAUS, { flurstnr: '1', eigentuemer: 'Erika Beispiel' }), einfach('Eigentuemer', 'E1', '', { name: 'Erika Beispiel' }));
    expect(JSON.stringify(objekte)).not.toMatch(/Erika/);
    expect(objekte).toHaveLength(1);
  });

  it('meldet Fehlerantworten und kaputte Dateien', () => {
    expect(() => new VereinfachtLeser().schreibe(DIENSTFEHLER)).toThrow(/Fehlermeldung/);
    expect(() => { const leser = new VereinfachtLeser(); leser.schreibe(einfacheAntwort([]).slice(0, -9)); leser.beende(); }).toThrow(/unvollständig/);
    expect(() => lies(einfach('Flurstueck', 'F1', '<gml:Solid/>'))).toThrow(/F1|Solid/);
  });
});
