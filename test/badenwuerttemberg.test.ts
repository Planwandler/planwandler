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
const lagebezeichnung = (id: string, hausnummer: string, nummernart = '1', wo = punkt(399995, 5699995)): string =>
  flach('v_al_lagebezeichnung', { gml_id: id, gesamtschluessel: '0800000100010', gemeinde_id: '8000001', lagebezeichnung: 'Lindenweg', hausnummer, nummernart }, wo);
const nummer = (id: string, art: string, drehwinkel: string, ziel: string, wo = punkt(400000, 5700010)): string =>
  flach('v_al_label_nummer1', { gml_id: id, inhalt: '?', art, drehwinkel, referenz_gml_id: ziel }, wo);
const bauwerk = (id: string, objektname: string, unterart_typ: string, unterart_id: string, geometrie: string, art = 'v_al_bauwerk_einrichtung_f'): string =>
  flach(art, { gml_id: id, objektname, unterart_typ, unterart_id }, geometrie);
const BESTAND = {
  v_al_flurstueck: [flach('v_al_flurstueck', { gml_id: 'F1', zaehler: '1932', nenner: '7' }, GRUNDSTUECK), flach('v_al_flurstueck', { gml_id: 'F2', zaehler: '42', nenner: '0' }, rechteck(400020, 5699980, 400300, 5700020))],
  v_al_gebaeude: [flach('v_al_gebaeude', { gml_id: 'G1', gebaeudefunktion_id: '1010' }, HAUS)],
  v_al_lagebezeichnung: [lagebezeichnung('H1', '4A'), lagebezeichnung('H2', '6'), lagebezeichnung('P1', '4', '2'), lagebezeichnung('H9', '99', '1', punkt(400150, 5700000))],
  v_al_label_nummer1: [
    nummer('T1', 'ZAE_NEN', '90.0', 'F1'), nummer('T2', 'ZAE_NEN', '360.0', 'F2', punkt(400160, 5700000)), nummer('T3', 'ZAE_NEN', '0.0', 'FERN', punkt(400190, 5700000)),
    nummer('T4', 'HNR', '0.0', 'H1'), nummer('T5', 'HNR', '0.0', 'H2'), nummer('T6', 'HNR', '0.0', 'H9', punkt(400150, 5700000))],
  v_al_label_name1: [['T7', 'Lindenweg', 'Strasse', 'S1'], ['T8', 'L', 'BSA', 'Q1'], ['T9', 'Whs', 'GFK', 'G1']].map(([gml_id, inhalt, art, referenz_gml_id]) =>
    flach('v_al_label_name1', { gml_id: gml_id!, inhalt: inhalt!, art: art!, drehwinkel: '45.0', referenz_gml_id: referenz_gml_id! }, punkt(400000, 5700015))),
  v_al_grenzpunkt: [flach('v_al_grenzpunkt', { gml_id: 'P5', abmarkung_id: '9500', darstellung: 'true' }, punkt(399980, 5699980)), flach('v_al_grenzpunkt', { gml_id: 'P6', abmarkung_id: '1000', darstellung: 'false' }, punkt(400020, 5699980))],
  v_al_tatsaechliche_nutzung: [flach('v_al_tatsaechliche_nutzung', { gml_id: 'N1', objektname: 'Industrie- und Gewerbefläche' }, GRUNDSTUECK)],
  v_al_bauwerk_einrichtung_f: [
    bauwerk('W1', 'Bauteil', 'BAT (Bauart)', '2500', HAUS), bauwerk('W2', 'sonstiges Bauwerk oder sonstige Einrichtung', 'BWF (Bauwerksfunktion)', '1610', HAUS)],
  v_al_bauwerk_einrichtung_l: [
    bauwerk('L1', 'Besondere Gebäudelinie', 'BES (Beschaffenheit)', '1000', linie('399990 5699990 400005 5699990'), 'v_al_bauwerk_einrichtung_l'),
    bauwerk('L2', 'Topographische Linie', 'LDS (Liniendarstellung)', '1000', linie('399990 5699990 400005 5699990'), 'v_al_bauwerk_einrichtung_l')],
  v_al_grenzlinie: [flach('v_al_grenzlinie', { gml_id: 'Z1', art_id: '7106' }, linie('399980 5699980 400020 5699980'))],
  v_al_bodenschaetzung_f: [flach('v_al_bodenschaetzung_f', { gml_id: 'Q1', nutzungsart_id: '3000', bodenart_id: '3100', bodenstufe_id: '2200', klima_id: '6300', wasser_id: '7310', bodenzahl: '45', ackerzahl: '41' }, GRUNDSTUECK)],
  v_al_grabloch: [flach('v_al_grabloch', { gml_id: 'Q2', bodenzahl: '47' }, punkt(400010, 5700005)), flach('v_al_grabloch', { gml_id: 'Q3', bodenzahl: '0' }, punkt(400012, 5700005))],
  v_al_zuordnung_lagebezeichnung: [['G1', 'H1'], ['G1', 'H2'], ['F2', 'S1']].map(([von, zu], i) =>
    flach('v_al_zuordnung_lagebezeichnung', { gml_id_fachobjekt: von!, gml_id_lagebezeichnung: zu! }, '', String(i))),
};
const vomTyp = (objekte: NasObjekt[], typ: string): NasObjekt[] => objekte.filter((objekt) => objekt.typ === typ);
const lade = () => ladeUmgebung(LAENDER.BW, ORT, 200, flacherDienst(BESTAND).hole);

describe('Kataster von Baden-Württemberg', () => {
  it('wird zum selben Modell wie eine NAS-Datei', async () => {
    const { objekte } = await lade();
    expect(vomTyp(objekte, 'AX_Flurstueck').map(({ felder }) => felder)).toEqual([{ zaehler: '1932', nenner: '7' }, { zaehler: '42' }]);
    expect(vomTyp(objekte, 'AX_Gebaeude')).toMatchObject([{ id: 'G1', felder: { gebaeudefunktion: '1010' }, verweise: { zeigtAuf: ['H1', 'H2'] } }]);
    expect(vomTyp(objekte, 'AX_SonstigesBauwerkOderSonstigeEinrichtung')).toMatchObject([{ felder: { bauwerksfunktion: '1610' } }]);
    expect(vomTyp(objekte, 'AX_BesondereFlurstuecksgrenze')).toMatchObject([{ felder: { artDerFlurstuecksgrenze: '7106' } }]);
    for (const typ of ['AX_Bauteil', 'AX_BesondereGebaeudelinie', 'AX_IndustrieUndGewerbeflaeche', 'AX_Bodenschaetzung']) expect(vomTyp(objekte, typ)).toHaveLength(1);
    expect(objekte.map(({ id }) => id)).not.toContain('L2');
  });

  it('nimmt echte Hausnummern, keine Pseudonummern und keine von fremden Häusern jenseits der Umgebung', async () => {
    expect(vomTyp((await lade()).objekte, 'AX_LagebezeichnungMitHausnummer').map(({ felder }) => `${felder.unverschluesselt} ${felder.hausnummer}`)).toEqual(['Lindenweg 4A', 'Lindenweg 6']);
  });

  it('behält die amtlichen Textstellen, auch knapp außerhalb, aber nur zu geladenen Flurstücken', async () => {
    const texte = new Map(vomTyp((await lade()).objekte, 'AP_PTO').map((text) => [text.id, text]));
    expect([...texte.keys()].filter((id) => /^T\d$/.test(id)).sort()).toEqual(['T1', 'T2', 'T4', 'T5', 'T7', 'T8']);
    // Das Land rechnet in Grad im Uhrzeigersinn, der Plan im Bogenmaß dagegen.
    expect(Number(texte.get('T1')!.felder.drehwinkel)).toBeCloseTo(-Math.PI / 2);
    expect(Number(texte.get('T2')!.felder.drehwinkel)).toBeCloseTo(0);
    expect(texte.get('T1')!.punkte).toEqual([{ x: 400000, y: 5700010 }]);
  });

  it('zeichnet Grenzpunkte, Bodenschätzung und Namen und nennt die Quelle', async () => {
    const { plan, dxf } = umwandler(await lade(), 'Quelle: LGL')({ massstab: 500 });
    const auf = (ebene: string) => plan.texte.filter((text) => text.ebene === ebene).map(({ inhalt }) => inhalt);
    expect(plan.kreise.filter(({ ebene }) => ebene === 'GRENZPUNKT')).toHaveLength(1);
    expect(auf('HAUSNUMMER').sort()).toEqual(['4A', '6']);
    expect(auf('STRASSENNAME')).toEqual(['Lindenweg']);
    expect(auf('BODENSCHAETZUNG').sort()).toEqual(['45/41', '47', 'LIIc3-']);
    expect(plan.hinweise.join()).not.toMatch(/ohne|unbekannt/);
    expect(dxf).toContain('Quelle: LGL');
  });

  it('nimmt Namen nur aus der ausgeschriebenen Liste, die andere wiederholt sie für einen anderen Maßstab', async () => {
    const { hole, anfragen } = flacherDienst(BESTAND);
    await ladeUmgebung(LAENDER.BW, ORT, 200, hole);
    expect(anfragen.map(({ art }) => art).filter((art) => art.startsWith('v_al_label')).sort()).toEqual(['v_al_label_name1', 'v_al_label_nummer1']);
  });

  it('nennt nur, was wirklich fehlt', async () => {
    const hinweise = (await lade()).hinweise.join();
    expect(hinweise).toContain('Es fehlen Böschungen und Symbole');
    expect(hinweise).toContain('keine Geschosszahl');
    expect(hinweise).not.toContain('berechneten Stellen');
  });

  it('fragt nie nach Buchungen oder Eigentümern und höchstens viermal gleichzeitig', async () => {
    const { hole, stand, anfragen } = flacherDienst(BESTAND);
    await ladeUmgebung(LAENDER.BW, ORT, 200, hole);
    expect(stand.hoechstens).toBe(4);
    for (const { body } of anfragen) {
      expect(body).toContain('<wfs:PropertyName>');
      expect(body).not.toMatch(/gebucht|Person|Anschrift|Namensnummer|Buchung|Eigent/i);
    }
  });
});

describe('Adressen in Baden-Württemberg', () => {
  const strasse = (schluessel: string, name: string): string => flach('v_al_strasse_gewann', { gesamtschluessel: schluessel, lagebezeichnung: name });
  const suche = () => {
    const dienst = flacherDienst({
      v_al_gemeinde: [flach('v_al_gemeinde', { gemeinde_id: '8000001', gemeinde_name: 'Astadt' }), flach('v_al_gemeinde', { gemeinde_id: '8000002', gemeinde_name: 'Bdorf (Neckar)' })],
      v_al_strasse_gewann: [strasse('0800000100010', 'Lindenweg'), strasse('0800000200010', 'Lindenweg'), strasse('08000001Y0010', 'Lindenäcker')],
      v_al_lagebezeichnung: [lagebezeichnung('H1', '4A'), lagebezeichnung('H2', '6')],
    });
    return { ...dienst, ...richteHaussucheEin(LAENDER.BW, dienst.hole) };
  };

  it('kommen aus dem Straßenverzeichnis, ohne die Namen von Feldern', async () => {
    const { schlageVor, anfragen } = suche();
    expect((await schlageVor('linden')).map(({ text }) => text)).toEqual(['Lindenweg, Astadt', 'Lindenweg, Bdorf (Neckar)']);
    // Leere Bedingungen lehnt der Dienst ab.
    for (const { body } of anfragen) expect(body).not.toContain('<fes:Filter></fes:Filter>');
  });

  it('führen zur Lage des Hauses', async () => {
    const { findeHaus, holeLage, anfragen } = suche();
    const { genau } = await findeHaus('Lindenweg 4a, Astadt');
    expect(await holeLage(genau!)).toMatchObject({ hausnummer: '4A', gemeinde: 'Astadt', ort: { minX: 399995, minY: 5699995 } });
    expect(anfragen.at(-1)!.body).toContain('<fes:Literal>0800000100010<');
    // Mit Ort sucht der Dienst nur dort, dann passt die Antwort auch bei häufigen Namen.
    expect(anfragen.find(({ art }) => art === 'v_al_strasse_gewann')!.body).toContain('<fes:Literal>08000001*<');
  });
});
