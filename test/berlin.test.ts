import { describe, expect, it } from 'vitest';
import type { NasObjekt } from '../src/nas/leser.ts';
import { umwandler } from '../src/umwandeln.ts';
import { richteHaussucheEin } from '../web/hauslage.ts';
import { LAENDER } from '../web/laender.ts';
import { ladeUmgebung } from '../web/landesdienst.ts';
import { flach, flacherDienst, linie, punkt } from './hilfe/flach.ts';
import { rechteck } from './hilfe/vereinfacht.ts';

const ORT = { x: 400000, y: 5700000 };
const GRUNDSTUECK = rechteck(399980, 5699980, 400020, 5700020);
const HAUS = rechteck(399990, 5699990, 400005, 5700000);
const BESTAND = {
  flurstuecke: [flach('flurstuecke', { uuid: 'F1', zae: '558', nen: '' }, GRUNDSTUECK), flach('flurstuecke', { uuid: 'F2', zae: '12', nen: '3' }, rechteck(399900, 5700020, 400100, 5700040))],
  gebaeudeflaechen: [
    flach('gebaeudeflaechen', { uuid: 'G1', bezeich: 'AX_Gebaeude', gfk: '1010', aog: '4', namlag: 'Lindenstraße 43, 44' }, HAUS),
    flach('gebaeudeflaechen', { uuid: 'B1', bezeich: 'AX_Bauteil', gfk: '', aog: '2', namlag: '' }, HAUS)],
  bauwerkeflaechen: [
    flach('bauwerkeflaechen', { uuid: 'W1', bezeich: 'AX_SonstigesBauwerkOderSonstigeEinrichtung', bwf: '1610' }, HAUS),
    flach('bauwerkeflaechen', { uuid: 'W2', bezeich: 'AX_WegPfadSteig' }, HAUS), flach('bauwerkeflaechen', { uuid: 'W3', bezeich: 'AX_Bahnverkehrsanlage' }, HAUS)],
  bauwerkelinien: [flach('bauwerkelinien', { uuid: 'L1', bezeich: 'AX_BauwerkImVerkehrsbereich', bwf: '1845' }, linie('399990 5700000 400010 5700000'))],
  gebaeudelinien: [flach('gebaeudelinien', { uuid: 'L2', bezeich: 'AX_BesondereGebaeudelinie' }, linie('399990 5699990 400005 5700000'))],
  // Eine Grenze, die mehreres zugleich ist, kommt mehrmals.
  besondereflurstuecksgrenzen: ['3000', '7003', '7106'].map((arf) => flach('besondereflurstuecksgrenzen', { uuid: 'Z1', arf }, linie('399980 5699980 400020 5699980'), `Z1-${arf}`)),
  tatsaechlichenutzungflaechen: [flach('tatsaechlichenutzungflaechen', { uuid: 'N1', bezeich: 'AX_Wohnbauflaeche' }, GRUNDSTUECK)],
  c_strassenabschnitte: [
    flach('c_strassenabschnitte', { strassenname: 'Lindenstraße' }, linie('399800 5700030 399990 5700030'), 'S1'),
    flach('c_strassenabschnitte', { strassenname: 'Lindenstraße' }, linie('399990 5700030 400200 5700030'), 'S2'),
    flach('c_strassenabschnitte', { strassenname: 'Fernweg' }, linie('401000 5700030 401200 5700030'), 'S3')],
};
const vomTyp = (objekte: NasObjekt[], typ: string): NasObjekt[] => objekte.filter((objekt) => objekt.typ === typ);
const lade = (bestand: Record<string, string[]> = BESTAND) => ladeUmgebung(LAENDER.BE, ORT, 200, flacherDienst(bestand).hole);

describe('Kataster von Berlin', () => {
  it('wird zum selben Modell wie eine NAS-Datei', async () => {
    const { objekte } = await lade();
    expect(vomTyp(objekte, 'AX_Flurstueck').map(({ id, felder }) => [id, felder])).toEqual([['F1', { zaehler: '558' }], ['F2', { zaehler: '12', nenner: '3' }]]);
    expect(vomTyp(objekte, 'AX_Gebaeude')).toMatchObject([{ id: 'G1', felder: { anzahlDerOberirdischenGeschosse: '4', gebaeudefunktion: '1010' } }]);
    expect(vomTyp(objekte, 'AX_LagebezeichnungMitHausnummer').map(({ felder }) => `${felder.unverschluesselt} ${felder.hausnummer}`)).toEqual(['Lindenstraße 43', 'Lindenstraße 44']);
    expect(vomTyp(objekte, 'AX_SonstigesBauwerkOderSonstigeEinrichtung')).toMatchObject([{ felder: { bauwerksfunktion: '1610' } }]);
    for (const typ of ['AX_Bauteil', 'AX_WegPfadSteig', 'AX_BauwerkImVerkehrsbereich', 'AX_BesondereGebaeudelinie', 'AX_Wohnbauflaeche']) expect(vomTyp(objekte, typ)).toHaveLength(1);
    expect(objekte.map(({ id }) => id)).not.toContain('W3');
  });

  it('fasst eine Grenze zusammen, die mehreres zugleich ist', async () => {
    const [grenze, ...weitere] = vomTyp((await lade()).objekte, 'AX_BesondereFlurstuecksgrenze');
    expect(weitere).toEqual([]);
    expect(grenze).toMatchObject({ felder: { artDerFlurstuecksgrenze: '3000 7003 7106' } });
    expect(grenze!.linien).toHaveLength(1);
  });

  it('schreibt jeden Straßennamen einmal und längs auf die Straße, aber nicht außerhalb der Umgebung', async () => {
    const namen = vomTyp((await lade()).objekte, 'AP_PTO').filter(({ felder }) => felder.art === 'Strasse');
    expect(namen).toHaveLength(1);
    expect(namen[0]!.punkte[0]!.y).toBeCloseTo(5700030);
    expect(Math.abs(namen[0]!.punkte[0]!.x - ORT.x)).toBeLessThan(100);
    expect(Number(namen[0]!.felder.drehwinkel)).toBeCloseTo(0);
  });

  it('hält Namen kreuzender Straßen auseinander', async () => {
    const { objekte } = await lade({ ...BESTAND, c_strassenabschnitte: [['Lange Straße', '399800 5700000 400200 5700000'], ['Querweg', '400000 5699960 400000 5700040']].map(([strassenname, posList], i) =>
      flach('c_strassenabschnitte', { strassenname: strassenname! }, linie(posList!), String(i))) });
    const [a, b] = vomTyp(objekte, 'AP_PTO').filter(({ felder }) => felder.art === 'Strasse').map(({ punkte }) => punkte[0]!);
    expect(Math.hypot(a!.x - b!.x, a!.y - b!.y)).toBeGreaterThan(30);
  });

  it('dreht Namen nie auf den Kopf', async () => {
    const richtung = async (posList: string) => Number(vomTyp((await lade({ ...BESTAND, c_strassenabschnitte: [flach('c_strassenabschnitte', { strassenname: 'Am Hang' }, linie(posList), 'S1')] })).objekte, 'AP_PTO')
      .find(({ felder }) => felder.art === 'Strasse')!.felder.drehwinkel);
    expect(await richtung('400050 5700050 399950 5699950')).toBeCloseTo(Math.PI / 4);
    expect(await richtung('399950 5700050 400050 5699950')).toBeCloseTo(-Math.PI / 4);
  });

  it('ergibt eine DXF mit Quelle und nennt, was fehlt', async () => {
    const { plan, dxf } = umwandler(await lade(), 'Quelle: Berlin')({ massstab: 500 });
    const auf = (ebene: string) => plan.texte.filter((text) => text.ebene === ebene).map(({ inhalt }) => inhalt);
    expect(auf('FLURSTUECKSNUMMER')).toEqual(expect.arrayContaining(['558', '12', '3']));
    expect(auf('HAUSNUMMER')).toEqual(['43, 44']);
    expect(auf('STRASSENNAME')).toEqual(['Lindenstraße']);
    expect(plan.linien.some(({ ebene }) => ebene === 'GEMEINDEGRENZE')).toBe(true);
    expect(dxf).toContain('Quelle: Berlin');
    expect((await lade()).hinweise.join()).toContain('Es fehlen Grenzpunkte, Böschungen, Symbole und die Bodenschätzung');
  });

  it('kommt damit zurecht, wenn es etwas dort nicht gibt', async () => {
    const { objekte } = await lade({ flurstuecke: BESTAND.flurstuecke });
    expect(vomTyp(objekte, 'AX_Flurstueck')).toHaveLength(2);
  });

  it('fragt nie mehr als vier Dinge gleichzeitig, sonst bricht der Dienst Verbindungen ab', async () => {
    const { hole, stand, anfragen } = flacherDienst(BESTAND);
    await ladeUmgebung(LAENDER.BE, ORT, 200, hole);
    expect(anfragen.length).toBeGreaterThan(4);
    expect(stand.hoechstens).toBe(4);
  });

  it('fragt nur nach Feldern, die gebraucht werden', async () => {
    const { hole, anfragen } = flacherDienst(BESTAND);
    await ladeUmgebung(LAENDER.BE, ORT, 200, hole);
    for (const { body, url } of anfragen) {
      expect(url).toMatch(/^https:\/\/gdi\.berlin\.de\//);
      expect(body).toContain('<wfs:PropertyName>');
      expect(body).not.toMatch(/Person|Anschrift|Namensnummer|Buchung|Eigent/i);
    }
  });
});

describe('Adressen in Berlin', () => {
  const haus = (id: string, strasse: string, nummer: string, ortsteil: string, zusatz = ''): string =>
    flach('adressen_berlin', { str_name: strasse, hnr: nummer, hnr_zusatz: zusatz, plz: '10000', ort_name: ortsteil }, punkt(400000, 5700000), id);
  const suche = () => {
    const dienst = flacherDienst({ adressen_berlin: [haus('1', 'Hauptstraße', '5', 'Mitte'), haus('2', 'Hauptstraße', '5', 'Buch'), haus('3', 'Hauptstraße', '7', 'Buch', 'A')] });
    return { ...dienst, ...richteHaussucheEin(LAENDER.BE, dienst.hole) };
  };

  it('nennen den Ortsteil, denn viele Straßen gibt es mehrmals', async () => {
    const { schlageVor, findeHaus, anfragen } = suche();
    expect((await schlageVor('Hauptstr')).map(({ text }) => text)).toEqual(['Hauptstraße, Berlin-Buch', 'Hauptstraße, Berlin-Mitte']);
    const { genau, vorschlaege } = await findeHaus('Hauptstr. 5, Berlin');
    expect(genau).toBeUndefined();
    expect(vorschlaege.map(({ gemeinde }) => gemeinde).sort()).toEqual(['Berlin-Buch', 'Berlin-Mitte']);
    expect(anfragen).toHaveLength(1);
  });

  it('sind mit Ortsteil oder mit einer einmaligen Nummer eindeutig', async () => {
    const { findeHaus, holeLage } = suche();
    expect((await findeHaus('Hauptstraße 5, Berlin-Mitte')).genau).toMatchObject({ gemeinde: 'Berlin-Mitte' });
    const { genau } = await findeHaus('Hauptstr. 7a, Berlin');
    expect(await holeLage(genau!)).toMatchObject({ hausnummer: '7A', ort: { minX: 400000, minY: 5700000 } });
  });
});
