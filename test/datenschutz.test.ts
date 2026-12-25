import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NasLeser } from '../src/nas/leser.ts';
import { findeAdressen } from '../src/plan/adressen.ts';
import { erstellePlan } from '../src/plan/aufloesen.ts';
import { erstelleSchutzliste, OHNE_FUNDE, zaehleFunde, zaehleFundeImFehler, type Schutzliste } from './hilfe/datenschutz.ts';
import { auszug, flurstueck, gebaeude, hausnummer, nba, objekt, strasse, text } from './hilfe/nas.ts';
import { SH } from './hilfe/testdaten.ts';

const lies = (...stuecke: string[]) => {
  const leser = new NasLeser();
  for (const stueck of stuecke) leser.schreibe(stueck);
  return leser.beende();
};

function pruefe(xml: string) {
  const { objekte, hinweise } = lies(xml);
  const liste = erstelleSchutzliste([xml], new Set(objekte.map((o) => o.typ)));
  return { liste, objekte, hinweise, plan: erstellePlan(objekte, { massstab: 500 }) };
}

/** Erfundene Eigentümerdaten. Die Person heißt mit Nachnamen wie die Straße im Plan. */
const EIGENTUEMER = [
  objekt('AX_Person', 'PERSON1',
    '<nachnameOderFirma>Lindenweg</nachnameOderFirma><vorname>Quirinälde</vorname><geburtsdatum>1911-11-23</geburtsdatum>'),
  objekt('AX_Anschrift', 'ANSCHRIFT1',
    '<ort_Post>Xanderhausen</ort_Post><postleitzahlPostzustellung>98989</postleitzahlPostzustellung><strasse>Ypsilongasse</strasse><hausnummer>777</hausnummer>'),
  objekt('AX_Namensnummer', 'NAMENSNUMMER1',
    '<laufendeNummerNachDIN1421>0815.4711</laufendeNummerNachDIN1421><benennt xlink:href="urn:adv:oid:PERSON1"/>'),
  objekt('AX_Buchungsblatt', 'BLATT1', '<buchungsblattkennzeichen>019999_Z0042</buchungsblattkennzeichen>'),
  objekt('AX_Buchungsstelle', 'STELLE1',
    '<beschreibungDesSondereigentums>Dachgeschosswohnung</beschreibungDesSondereigentums><istBestandteilVon xlink:href="urn:adv:oid:BLATT1"/>'),
];
const PLANOBJEKTE = [
  strasse('S1', 'Lindenweg'),
  hausnummer('H1', '7'),
  gebaeude('G1', 'H1'),
  flurstueck('F1', '12', '3').replace('</AX_Flurstueck>', '<istGebucht xlink:href="urn:adv:oid:STELLE1"/></AX_Flurstueck>'),
  text('T1', { art: 'HNR', ziel: 'H1' }),
  text('T2', { art: 'Strasse', ziel: 'FEHLT' }),
];

describe('Datenschutz', () => {
  it.each([
    ['Bestandsdatenauszug', auszug(...EIGENTUEMER, ...PLANOBJEKTE)],
    ['NBA-Lieferung', nba(...[...PLANOBJEKTE, ...EIGENTUEMER].map((o) => `<wfs:Insert>${o}</wfs:Insert>`))],
  ])('hält Eigentümer- und Buchungsdaten aus allen Ausgaben heraus: %s', (_, xml) => {
    const { liste, objekte, hinweise, plan } = pruefe(xml);
    expect(liste.kennungen.size).toBe(5);
    expect(plan.texte.length).toBeGreaterThan(0);
    expect(hinweise.length + plan.hinweise.length).toBeGreaterThan(1);
    expect(zaehleFunde(liste, objekte, plan, hinweise)).toEqual(OHNE_FUNDE);
    // Die Anschrift einer Person ist keine Adresse im Plan.
    expect(findeAdressen(objekte)).toEqual([{ strasse: 'Lindenweg', hausnummer: '7', ort: expect.anything(), umrisse: expect.anything() }]);
  });

  it('nennt in Fehlermeldungen keine geschützten Inhalte', () => {
    const { liste } = pruefe(auszug(...EIGENTUEMER, ...PLANOBJEKTE));
    const kaputt = objekt('AX_Flurstueck', 'F9', '<position><gml:Unbekannt/></position>');
    for (const eigentuemer of EIGENTUEMER) {
      const ganz = auszug(...PLANOBJEKTE, eigentuemer);
      const faelle = {
        abgebrochen: ganz.slice(0, ganz.lastIndexOf('</')).replace(/<\/[^<]*<\/enthaelt>$/, ''),
        ungueltig: ganz.replace(eigentuemer, eigentuemer.replace('</', ' & <</')),
        geometrie: auszug(eigentuemer, kaputt),
        ersetzung: nba(`<wfs:Insert>${eigentuemer}</wfs:Insert>`, `<wfs:Replace>${eigentuemer}</wfs:Replace>`),
      };
      for (const [fall, xml] of Object.entries(faelle)) {
        expect({ fall, funde: zaehleFundeImFehler(liste, () => lies(xml)) }).toEqual({ fall, funde: 0 });
      }
    }
  });

  describe('Suche nach Lecks', () => {
    const { liste, objekte, hinweise, plan } = pruefe(auszug(...EIGENTUEMER, ...PLANOBJEKTE));
    const mitText = (inhalt: string) => ({ ...plan, texte: [{ ...plan.texte[0]!, inhalt }] });

    it('findet Lecks an jeder Stelle', () => {
      const leck = { ...objekte[0]!, id: 'PERSON1' };
      expect(zaehleFunde(liste, [leck], plan, hinweise)).toMatchObject({ objekte: 1, modell: 1 });
      expect(zaehleFunde(liste, [{ ...objekte[0]!, felder: { bezeichnung: 'Frau Quirinälde' } }], plan, [])).toMatchObject({ modell: 1 });
      expect(zaehleFunde(liste, objekte, mitText('geb. 1911-11-23'), [])).toMatchObject({ plan: 1, dxf: 1 });
      expect(zaehleFunde(liste, objekte, mitText('Quirinälde'), [])).toMatchObject({ plan: 1, dxf: 1 });
      expect(zaehleFunde(liste, objekte, plan, ['Ypsilongasse fehlt'])).toMatchObject({ hinweise: 1 });
      expect(zaehleFundeImFehler(liste, () => { throw new Error('x', { cause: new Error('Blatt 019999_Z0042') }); })).toBeGreaterThan(0);
    });

    it('hält einen Straßennamen nicht für den gleichlautenden Personennamen', () => {
      expect(zaehleFunde(liste, objekte, mitText('Lindenweg'), [])).toEqual(OHNE_FUNDE);
    });
  });
});

describe.skipIf(!existsSync(SH))('Datenschutz mit der Datei aus Schleswig-Holstein', () => {
  it('hält Eigentümer- und Buchungsdaten aus allen Ausgaben heraus', { timeout: 120_000 }, () => {
    const xml = readFileSync(SH, 'utf8');
    const { liste, objekte, hinweise, plan } = pruefe(xml);
    // Belegt, dass wirklich etwas zum Vergleichen da ist.
    expect(liste.anzahl).toMatchObject({ AX_Person: 859, AX_Anschrift: 758, AX_Namensnummer: 1008, AX_Buchungsblatt: 614, AX_Buchungsstelle: 627 });
    expect(liste.woerter.size).toBeGreaterThan(1000);
    expect(zaehleFunde(liste, objekte, plan, hinweise)).toEqual(OHNE_FUNDE);
    expect(fundeBeiAbbruch(xml, liste)).toEqual([0, 0, 0, 0, 0]);
  });
});

/** Bricht die Datei mitten im ersten Objekt jeder geschützten Art ab. */
function fundeBeiAbbruch(xml: string, liste: Schutzliste): number[] {
  const kopf = xml.slice(0, xml.indexOf('<wfs:Insert'));
  return ['AX_Person', 'AX_Anschrift', 'AX_Namensnummer', 'AX_Buchungsblatt', 'AX_Buchungsstelle'].map((typ) => {
    const anfang = xml.indexOf(`<${typ} `);
    const ende = xml.indexOf(`</${typ}>`, anfang);
    return zaehleFundeImFehler(liste, () => lies(kopf, xml.slice(anfang, ende), '& <<'));
  });
}
