import { describe, expect, it } from 'vitest';
import { schreibeDxf } from '../src/dxf/schreiber.ts';
import { leseAbschnitt, wert, werte } from './hilfe/dxf.ts';
import { flaeche, flurstueck, gebaeude, linie, objekt, QUADRAT, verbund } from './hilfe/nas.ts';
import { plane } from './hilfe/plan.ts';

const lage = (geometrie: string) => `<position>${geometrie}</position>`;
const kurve = (posList: string) => lage(linie(posList).replace(/<\/?gml:curveMember>/g, ''));
const grenze = (id: string, geometrie: string, ...arten: string[]) => objekt('AX_BesondereFlurstuecksgrenze', id,
  geometrie + arten.map((art) => `<artDerFlurstuecksgrenze>${art}</artDerFlurstuecksgrenze>`).join(''));
const bauwerk = (typ: string, geometrie: string, art = '1740') =>
  objekt(typ, 'B1', `${geometrie}<bauwerksfunktion>${art}</bauwerksfunktion>`);
const punkt = lage('<gml:Point><gml:pos>5 5</gml:pos></gml:Point>');

describe('Gebäudeteile', () => {
  it('zeichnet Bauteile und besondere Gebäudelinien', () => {
    const { linien } = plane(
      objekt('AX_Bauteil', 'T1', lage(flaeche(QUADRAT))),
      objekt('AX_BesondereGebaeudelinie', 'L1', kurve('0 0 10 0')),
    );
    expect(linien.map((l) => [l.ebene, l.geschlossen])).toEqual([['GEBAEUDETEIL', true], ['GEBAEUDETEIL', false]]);
  });
});

describe('Bauwerke', () => {
  it('zeichnet Flächen geschlossen und Linien offen', () => {
    const typ = 'AX_SonstigesBauwerkOderSonstigeEinrichtung';
    expect(plane(bauwerk(typ, lage(flaeche(QUADRAT)))).linien).toMatchObject([{ ebene: 'BAUWERK', geschlossen: true }]);
    expect(plane(bauwerk(typ, kurve('0 0 10 0'))).linien).toMatchObject([{ ebene: 'BAUWERK', geschlossen: false }]);
  });

  it('strichelt nur Überdachungen', () => {
    const typ = 'AX_SonstigesBauwerkOderSonstigeEinrichtung';
    const strich = (art: string) => plane(bauwerk(typ, lage(flaeche(QUADRAT)), art)).linien[0]!.strichlaenge;
    expect([strich('1610'), strich('1611'), strich('1740')]).toEqual([0.5, 0.5, undefined]);
  });

  it.each(['AX_VorratsbehaelterSpeicherbauwerk', 'AX_BauwerkImGewaesserbereich', 'AX_BauwerkImVerkehrsbereich', 'AX_Turm'])('kennt %s', (typ) => {
    expect(plane(bauwerk(typ, lage(flaeche(QUADRAT)))).linien).toHaveLength(1);
  });

  it('markiert Bauwerke, die nur als Punkt vorliegen, mit Kreis und Kreuz', () => {
    const plan = plane(bauwerk('AX_Turm', punkt));
    expect(plan.linien.map((l) => [l.ebene, l.geschlossen])).toEqual([['BAUWERK', true], ['BAUWERK', false], ['BAUWERK', false]]);
    for (const { x, y } of plan.linien.flatMap((l) => l.ecken)) expect(Math.hypot(x - 5, y - 5)).toBeCloseTo(0.5);
    expect(plan.hinweise).toEqual([]);
  });

  it('meldet Bauwerke ganz ohne Lage', () => {
    expect(plane(bauwerk('AX_Turm', '')).hinweise).toEqual(['1 Bauwerk ohne Lage in der Datei weggelassen']);
  });
});

describe('Wege', () => {
  it('zeichnet Flächen und meldet Wege, die nur als Mittellinie vorliegen', () => {
    const plan = plane(
      objekt('AX_WegPfadSteig', 'W1', lage(flaeche(QUADRAT))), objekt('AX_WegPfadSteig', 'W2', kurve('0 0 10 0')),
    );
    expect(plan.linien.map((l) => l.ebene)).toEqual(['WEG']);
    expect(plan.hinweise).toEqual(['1 Weg nur als Mittellinie angegeben und nicht gezeichnet']);
  });
});

describe('Flur- und Gemeindegrenzen', () => {
  it.each([
    [['3000'], 'FLURGRENZE'], [['7003'], 'FLURGRENZE'], [['3000', '7003', '7106'], 'GEMEINDEGRENZE'],
    [['7106', '7003', '3000'], 'GEMEINDEGRENZE'], [['7104'], 'GEMEINDEGRENZE'], [['7101', '7003'], 'GEMEINDEGRENZE'],
  ])('ordnet %s der Ebene %s zu', (arten, ebene) => {
    expect(plane(grenze('S1', kurve('0 0 10 0'), ...arten)).linien.map((l) => l.ebene)).toEqual([ebene]);
  });

  it('übergeht andere besondere Grenzen, sie sind als Flurstücksgrenze schon gezeichnet', () => {
    expect(plane(grenze('S1', kurve('0 0 10 0'), '2001')).linien).toEqual([]);
  });

  it('liest zusammengesetzte Kurven als einen Linienzug', () => {
    const [l, ...weitere] = plane(grenze('S1', lage(verbund('0 0 10 0', '10 0 10 10')), '3000')).linien;
    expect(weitere).toEqual([]);
    expect(l!.ecken.map(({ x, y }) => [x, y])).toEqual([[0, 0], [10, 0], [10, 10]]);
  });

  it('liegt breit über den Flurstücksgrenzen, aber unter den Gebäuden', () => {
    const plan = plane(gebaeude('G1'), flurstueck('F1', '1'), grenze('S1', kurve('0 0 10 0'), '3000'));
    expect(plan.linien.map((l) => [l.ebene, l.breite])).toEqual([['GRENZE', undefined], ['FLURGRENZE', 0.5], ['GEBAEUDE', undefined]]);
  });
});

describe('DXF', () => {
  it('schreibt Strichlänge und Linienbreite und legt den Linientyp an', () => {
    const plan = plane(
      bauwerk('AX_SonstigesBauwerkOderSonstigeEinrichtung', lage(flaeche(QUADRAT)), '1610'), grenze('S1', kurve('0 0 10 0'), '3000'),
    );
    const dxf = schreibeDxf(plan);
    const [dach, grenzlinie] = leseAbschnitt(dxf, 'ENTITIES');
    expect([wert(dach!, 6), wert(dach!, 48)]).toEqual(['DASHEDTINY', '0.5']);
    expect([wert(grenzlinie!, 6), wert(grenzlinie!, 43)]).toEqual([undefined, '0.5']);
    const typ = leseAbschnitt(dxf, 'TABLES').find((e) => e.typ === 'LTYPE' && wert(e, 2) === 'DASHEDTINY')!;
    expect([wert(typ, 73), wert(typ, 40), werte(typ, 49)]).toEqual(['2', '1.5', ['1', '-0.5']]);
  });
});
