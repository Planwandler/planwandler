import { describe, expect, it } from 'vitest';
import { flurstueckAn, nurFlurstueck } from '../src/plan/flurstueck.ts';
import type { Ebene, Plan } from '../src/plan/modell.ts';
import { flaeche, grenzpunkt, hausnummer, linie, mehrteilig, objekt, pfeil, punktort, text } from './hilfe/nas.ts';
import { plane } from './hilfe/plan.ts';

const rechteck = (x: number, y: number, breite: number, hoehe = breite): string =>
  linie(`${x} ${y} ${x + breite} ${y} ${x + breite} ${y + hoehe} ${x} ${y + hoehe} ${x} ${y}`);
const mitFlaeche = (typ: string, id: string, geometrie: string, zusatz = ''): string =>
  objekt(typ, id, `<position>${geometrie}</position>${zusatz}`);
const grundstueck = (id: string, geometrie: string, zaehler = id): string =>
  mitFlaeche('AX_Flurstueck', id, geometrie, `<flurstuecksnummer><AX_Flurstuecksnummer><zaehler>${zaehler}</zaehler></AX_Flurstuecksnummer></flurstuecksnummer>`);
const haus = (id: string, geometrie: string, nummer = `N${id}`): string =>
  mitFlaeche('AX_Gebaeude', id, geometrie, `<anzahlDerOberirdischenGeschosse>2</anzahlDerOberirdischenGeschosse><zeigtAuf xlink:href="urn:adv:oid:${nummer}"/>`);
const kurve = (posList: string): string => `<position>${linie(posList).replace(/<\/?gml:curveMember>/g, '')}</position>`;
const gruppen = (plan: Plan, ebene: Ebene) => plan.linien.filter((l) => l.ebene === ebene).map(({ gruppe }) => gruppe);
const inhalte = (plan: Plan): string[] => plan.texte.map(({ inhalt }) => inhalt).sort();

/** Zwei Nachbarn, die Grenze liegt bei x = 100. */
const F1 = grundstueck('F1', flaeche(rechteck(0, 0, 100)));
const F2 = grundstueck('F2', flaeche(rechteck(100, 0, 100)));

describe('nurFlurstueck', () => {
  it('behält nur das gewählte Flurstück mit seiner Nummer, auch wenn sie daneben steht', () => {
    const plan = plane(F1, F2, text('T1', { art: 'ZAE_NEN', ziel: 'F1', pos: '150 20' }), pfeil('P', 'F1', '90 20 140 20'),
      text('T2', { art: 'ZAE_NEN', ziel: 'F2', pos: '50 50' }));
    const neu = nurFlurstueck(plan, 'F1');
    expect(gruppen(neu, 'GRENZE')).toEqual(['F1']);
    expect(gruppen(neu, 'ZUORDNUNGSPFEIL')).toHaveLength(2);
    // Die Nummer des Nachbarn steht auf dem Flurstück, gehört aber nicht dazu.
    expect(inhalte(neu)).toEqual(['F1']);
  });

  it('behält das Haus mit Hausnummer und Geschosszahl, nicht aber das Nachbarhaus an der Grenze', () => {
    const plan = plane(F1, F2, haus('G1', flaeche(rechteck(80, 10, 20))), haus('G2', flaeche(rechteck(100, 10, 20))),
      hausnummer('NG1', '1'), hausnummer('NG2', '2'),
      text('T1', { art: 'HNR', ziel: 'NG1', pos: '105 5' }), text('T2', { art: 'HNR', ziel: 'NG2', pos: '95 5' }));
    const neu = nurFlurstueck(plan, 'F1');
    expect(gruppen(neu, 'GEBAEUDE')).toEqual(['G1']);
    expect(inhalte(neu)).toEqual(['1', 'II']);
  });

  it('behält ein Haus auf der Grenze bei beiden Flurstücken, einen kleinen Überstand aber nicht', () => {
    const plan = plane(F1, F2, haus('G1', flaeche(rechteck(85, 10, 20))), haus('G2', flaeche(rechteck(99, 50, 20))));
    expect(gruppen(nurFlurstueck(plan, 'F1'), 'GEBAEUDE')).toEqual(['G1']);
    expect(gruppen(nurFlurstueck(plan, 'F2'), 'GEBAEUDE')).toEqual(['G1', 'G2']);
  });

  it('behält Gebäudeteile nur mit ihrem Gebäude', () => {
    const plan = plane(F1, F2, haus('G1', flaeche(rechteck(80, 10, 20))), haus('G2', flaeche(rechteck(100, 10, 20))),
      mitFlaeche('AX_Bauteil', 'B1', flaeche(rechteck(90, 10, 10))), mitFlaeche('AX_Bauteil', 'B2', flaeche(rechteck(100, 10, 10))));
    expect(gruppen(nurFlurstueck(plan, 'F1'), 'GEBAEUDETEIL')).toEqual(['B1']);
  });

  it('lässt große Nutzungsflächen weg, samt Füllung, behält aber solche auf dem Flurstück', () => {
    const plan = plane(F1, F2, mitFlaeche('AX_Wohnbauflaeche', 'W', flaeche(rechteck(-500, -500, 1000))),
      mitFlaeche('AX_StehendesGewaesser', 'T', flaeche(rechteck(10, 60, 20))));
    plan.fuellungen = plan.linien.filter(({ ebene }) => ebene === 'NUTZUNG_UMRISS')
      .map(({ gruppe, ecken }) => ({ ebene: 'FUELLUNG_SIEDLUNG', gruppe: gruppe!, ringe: [ecken] }));
    const neu = nurFlurstueck(plan, 'F1');
    expect(gruppen(neu, 'NUTZUNG_UMRISS')).toEqual(['T']);
    expect(neu.fuellungen.map(({ gruppe }) => gruppe)).toEqual(['T']);
  });

  it('behält Grenzpunkte auf der Grenze, keine anderen', () => {
    const plan = plane(F1, F2, ...['0 0', '100 100', '200 0'].flatMap((pos, i) => [grenzpunkt(`P${i}`, '1000'), punktort(`O${i}`, `P${i}`, pos)]));
    expect(nurFlurstueck(plan, 'F1').kreise.map(({ x }) => x)).toEqual([0, 100]);
  });

  it('behält Mauern auf und an der Grenze, aber keine, die nur ein Stück hineinragt', () => {
    const mauer = (id: string, posList: string) => objekt('AX_SonstigesBauwerkOderSonstigeEinrichtung', id, kurve(posList));
    const plan = plane(F1, F2, mauer('M1', '100 0 100 50'), mauer('M2', '10 10 60 10'), mauer('M3', '90 20 190 20'));
    expect(gruppen(nurFlurstueck(plan, 'F1'), 'BAUWERK')).toEqual(['M1', 'M2']);
  });

  it('behält alle Teile und Löcher, lässt aber weg, was im Loch liegt', () => {
    const plan = plane(grundstueck('F', mehrteilig(flaeche(rechteck(0, 0, 100), rechteck(40, 40, 20)), flaeche(rechteck(300, 0, 50)))),
      haus('G1', flaeche(rechteck(45, 45, 5))), haus('G2', flaeche(rechteck(310, 10, 10))));
    const neu = nurFlurstueck(plan, 'F');
    expect(gruppen(neu, 'GRENZE')).toEqual(['F', 'F', 'F']);
    expect(gruppen(neu, 'GEBAEUDE')).toEqual(['G2']);
  });

  it('behält Straßennamen nur beim Straßenflurstück', () => {
    const strasse = mitFlaeche('AX_Flurstueck', 'S', flaeche(rechteck(0, -20, 200, 20)), '<zeigtAuf xlink:href="urn:adv:oid:L"/>');
    const plan = plane(F1, strasse, objekt('AX_LagebezeichnungOhneHausnummer', 'L', ''),
      text('T', { art: 'Strasse', ziel: 'L', pos: '50 -10', schriftinhalt: 'Weg' }));
    expect(inhalte(nurFlurstueck(plan, 'F1'))).toEqual([]);
    expect(inhalte(nurFlurstueck(plan, 'S'))).toEqual(['Weg']);
  });

  it('behält Notiz und Hinweise und verändert den ursprünglichen Plan nicht', () => {
    const notiz = { ebene: 'NULLPUNKT', inhalt: 'x', x: 0, y: -9, hoehe: 1, drehung: 0, horizontal: 'links', vertikal: 'basis' } as const;
    const plan: Plan = { ...plane(F1, F2), texte: [notiz] };
    const vorher = structuredClone(plan);
    const neu = nurFlurstueck(plan, 'F1');
    expect(neu.texte).toEqual([notiz]);
    expect(neu.hinweise).toEqual(plan.hinweise);
    expect(plan).toEqual(vorher);
  });
});

describe('flurstueckAn', () => {
  const { linien } = plane(F2, grundstueck('F', flaeche(rechteck(0, 0, 100), rechteck(40, 40, 20))), haus('G', flaeche(rechteck(300, 0, 10))));
  it.each([[10, 10, 'F'], [150, 50, 'F2'], [50, 50, undefined], [305, 5, undefined]])('findet an der Stelle %d/%d: %s', (x, y, id) => {
    expect(flurstueckAn(linien, { x, y })).toBe(id);
  });
});
