import { describe, expect, it } from 'vitest';
import { NasLeser } from '../src/nas/leser.ts';
import { findeAdressen, type Adresse } from '../src/plan/adressen.ts';
import { umwandler } from '../src/umwandeln.ts';
import { bezeichne, suche } from '../web/suche.ts';
import { auszug, flurstueck, gebaeude, hausnummer, objekt, strasse, text } from './hilfe/nas.ts';

const lies = (...objekte: string[]) => {
  const leser = new NasLeser();
  leser.schreibe(auszug(...objekte));
  return leser.beende();
};
const adressen = (...objekte: string[]) => findeAdressen(lies(...objekte).objekte);
const inGemeinde = (xml: string, gemeinde: string): string => xml.replaceAll('<gemeinde>135</gemeinde>', `<gemeinde>${gemeinde}</gemeinde>`);
const gemeinde = (id: string, nummer: string, name: string): string =>
  objekt('AX_Gemeinde', id, `<bezeichnung>${name}</bezeichnung><gemeindekennzeichen><AX_Gemeindekennzeichen><land>01</land>` +
    `<regierungsbezirk>0</regierungsbezirk><kreis>58</kreis><gemeinde>${nummer}</gemeinde></AX_Gemeindekennzeichen></gemeindekennzeichen>`);

describe('findeAdressen', () => {
  it('nennt Straße, Hausnummer und das Rechteck um das Gebäude', () => {
    expect(adressen(strasse('S1', 'Lindenweg'), hausnummer('H1', '7'), gebaeude('G1', 'H1'), text('T1', { art: 'HNR', ziel: 'H1', pos: '50 50' })))
      .toEqual([{
        strasse: 'Lindenweg', hausnummer: '7', ort: { minX: 0, minY: 0, maxX: 10, maxY: 10 },
        umrisse: [[[0, 0], [10, 0], [10, 10], [0, 10]].map(([x, y]) => ({ x, y, bulge: 0 }))],
      }]);
  });

  it('nimmt ohne Gebäude die Stelle, an der die Nummer steht', () => {
    const [adresse] = adressen(strasse('S1', 'Lindenweg'), hausnummer('H1', '7'), text('T1', { art: 'HNR', ziel: 'H1', pos: '50 60' }));
    expect(adresse).toMatchObject({ ort: { minX: 50, minY: 60, maxX: 50, maxY: 60 }, umrisse: [] });
  });

  it('lässt weg, was keine Stelle oder keine Straße hat', () => {
    expect(adressen(strasse('S1', 'Lindenweg'), hausnummer('H1', '7'), hausnummer('H2', '9', '00002'), gebaeude('G2', 'H2'))).toEqual([]);
  });

  it('ordnet nach Straße und Hausnummer, wie man zählt', () => {
    const haeuser = [['H1', '10'], ['H2', '2'], ['H3', '2a']].flatMap(([id, nummer]) => [hausnummer(id!, nummer!), gebaeude(`G${id}`, id!)]);
    const liste = adressen(strasse('S1', 'Lindenweg'), strasse('S2', 'Ahornweg', '00002'), ...haeuser, hausnummer('H4', '5', '00002'), gebaeude('G4', 'H4'));
    expect(liste.map(bezeichne)).toEqual(['Ahornweg 5', 'Lindenweg 2', 'Lindenweg 2a', 'Lindenweg 10']);
  });

  it('nennt die Gemeinde nur, wenn es die Straße mehrmals gibt', () => {
    const liste = adressen(
      gemeinde('A', '135', 'Astadt'), gemeinde('B', '136', 'Bedorf'),
      strasse('S1', 'Hauptstraße'), hausnummer('H1', '1'), gebaeude('G1', 'H1'),
      ...[strasse('S2', 'Hauptstraße'), hausnummer('H2', '1')].map((xml) => inGemeinde(xml, '136')), gebaeude('G2', 'H2'),
      strasse('S3', 'Lindenweg', '00002'), hausnummer('H3', '7', '00002'), gebaeude('G3', 'H3'),
    );
    expect(liste.map(bezeichne)).toEqual(['Hauptstraße 1, Astadt', 'Hauptstraße 1, Bedorf', 'Lindenweg 7']);
  });

  it('bleibt bei verschobenem Nullpunkt und ausgeblendeten Ebenen in amtlicher Lage', () => {
    const wandle = umwandler(lies(strasse('S1', 'Lindenweg'), hausnummer('H1', '7'), gebaeude('G1', 'H1'), flurstueck('F1', '12')));
    const { adressen: alle } = wandle({ massstab: 500 });
    expect(alle).toHaveLength(1);
    expect(wandle({ massstab: 500, nullpunkt: true, ausgeblendet: ['GEBAEUDE', 'HAUSNUMMER'] }).adressen).toEqual(alle);
  });
});

describe('suche', () => {
  const ort = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  const liste: Adresse[] = [
    ['Am Musterplatz', '7'], ['Größe Straße', '1'], ['Musterstraße', '7'], ['Musterstraße', '7a'], ['Musterstraße', '17'], ['Musterstraße', '70'],
    ['Straße des 17. Juni', '4'],
  ].map(([strasse_, nummer]) => ({ strasse: strasse_!, hausnummer: nummer!, ort, umrisse: [] }));
  const finde = (eingabe: string): string[] => suche(liste, eingabe).map(bezeichne);

  it('findet die genaue Hausnummer zuerst und danach ähnliche', () => {
    expect(finde('Musterstraße 7')).toEqual(['Musterstraße 7', 'Musterstraße 7a', 'Musterstraße 70']);
  });

  it('nimmt den Anfang des Straßennamens wichtiger als die Mitte', () => {
    expect(finde('muster 7').slice(0, 2)).toEqual(['Musterstraße 7', 'Am Musterplatz 7']);
  });

  it.each(['musterstr. 7a', 'MUSTERSTRASSE 7 A', 'Muster Str 7a', ' musterstraße  7a '])('versteht übliche Schreibweisen: %s', (eingabe) => {
    expect(finde(eingabe)).toEqual(['Musterstraße 7a']);
  });

  it.each(['große', 'groesse', 'grösse str'])('versteht Umlaute und ß auch umschrieben: %s', (eingabe) => {
    expect(finde(eingabe)).toEqual(eingabe === 'große' ? [] : ['Größe Straße 1']);
  });

  it('kommt mit Zahlen im Straßennamen zurecht', () => {
    expect(finde('straße des 17')).toEqual(['Straße des 17. Juni 4']);
    expect(finde('straße des 17. juni 4')).toEqual(['Straße des 17. Juni 4']);
  });

  it('findet ohne Eingabe und bei Unbekanntem nichts', () => {
    expect([finde(''), finde('   '), finde('Nirgendweg 3')]).toEqual([[], [], []]);
  });

  it('begrenzt die Zahl der Vorschläge', () => {
    const viele = Array.from({ length: 50 }, (_, i): Adresse => ({ strasse: 'Lindenweg', hausnummer: String(i + 1), ort, umrisse: [] }));
    expect(suche(viele, 'linden')).toHaveLength(8);
  });

  it('ist auch mit der Gemeinde zu finden', () => {
    const doppelt = ['Astadt', 'Bedorf'].map((name): Adresse => ({ strasse: 'Hauptstraße', hausnummer: '1', gemeinde: name, ort, umrisse: [] }));
    expect(suche(doppelt, 'Hauptstraße 1, Bedorf').map(bezeichne)).toEqual(['Hauptstraße 1, Bedorf']);
  });
});
