import { describe, expect, it } from 'vitest';
import type { Plan } from '../src/plan/modell.ts';
import { flaeche, flurstueck, objekt, QUADRAT } from './hilfe/nas.ts';
import { plane } from './hilfe/plan.ts';

const symbol = (id: string, art: string, ziel: string, drehwinkel?: string, ...orte: string[]) => objekt('AP_PPO', id,
  '<position>' + (orte.length > 1
    ? `<gml:MultiPoint>${orte.map((o) => `<gml:pointMember><gml:Point><gml:pos>${o}</gml:pos></gml:Point></gml:pointMember>`).join('')}</gml:MultiPoint>`
    : `<gml:Point><gml:pos>${orte[0] ?? '100 200'}</gml:pos></gml:Point>`) +
  `</position><art>${art}</art><dientZurDarstellungVon xlink:href="urn:adv:oid:${ziel}"/>` +
  (drehwinkel ? `<drehwinkel uom="urn:adv:uom:rad">${drehwinkel}</drehwinkel>` : ''));
const ziel = (typ: string, feld = '', wert = '') =>
  objekt(typ, 'Z1', `<position>${flaeche(QUADRAT)}</position>` + (feld ? `<${feld}>${wert}</${feld}>` : ''));
const auf = (plan: Plan, ebene: string) => plan.linien.filter((l) => l.ebene === ebene);
const gerundet = (ecken: { x: number; y: number }[]) => ecken.map(({ x, y }) => [Number(x.toFixed(3)), Number(y.toFixed(3))]);

describe('Zuordnungshaken', () => {
  it('beginnt an der Grenze und steht senkrecht dazu', () => {
    const [haken] = auf(plane(flurstueck('F1', '1'), symbol('S1', 'Haken', 'F1', '0')), 'ZUORDNUNGSHAKEN');
    expect(haken!.geschlossen).toBe(false);
    expect(gerundet(haken!.ecken)).toEqual([[100, 200], [100, 201], [100.5, 200.5]]);
  });

  it('dreht sich gegen den Uhrzeigersinn', () => {
    const [haken] = auf(plane(flurstueck('F1', '1'), symbol('S1', 'Haken', 'F1', String(Math.PI / 2))), 'ZUORDNUNGSHAKEN');
    expect(gerundet(haken!.ecken)).toEqual([[100, 200], [99, 200], [99.5, 200.5]]);
  });

  it('lässt Haken anderer Objekte stillschweigend weg', () => {
    const plan = plane(flurstueck('F1', '1'), symbol('S1', 'Haken', 'BODEN'));
    expect(auf(plan, 'ZUORDNUNGSHAKEN')).toEqual([]);
    expect(plan.hinweise.join()).not.toMatch(/Symbol/);
  });
});

describe('Fließrichtung', () => {
  it('zeigt ohne Drehung nach links', () => {
    const linien = auf(plane(ziel('AX_Fliessgewaesser'), symbol('S1', 'Fließpfeil', 'Z1')), 'FLIESSRICHTUNG');
    const spitze = Math.min(...linien.flatMap((l) => l.ecken.map((e) => e.x)));
    expect(spitze).toBeCloseTo(98.5);
    // Schaft und Pfeilspitze treffen sich dort.
    expect(linien.filter((l) => l.ecken.some((e) => e.x === spitze))).toHaveLength(2);
  });
});

describe('Symbole für Gebäude und Nutzung', () => {
  it.each([
    ['GFK', 'AX_Gebaeude', 'gebaeudefunktion', '2523'],
    ['GFK', 'AX_Gebaeude', 'gebaeudefunktion', '3065'],
    ['GFK', 'AX_Gebaeude', 'gebaeudefunktion', '2461'],
    ['GFK', 'AX_Gebaeude', 'gebaeudefunktion', '2462'],
    ['FKT', 'AX_Platz', 'funktion', '5310'],
    ['FKT', 'AX_SportFreizeitUndErholungsflaeche', 'funktion', '4440'],
    ['FKT', 'AX_TagebauGrubeSteinbruch', '', ''],
    ['Sumpf', 'AX_Sumpf', '', ''],
  ])('zeichnet %s an %s %s=%s aufrecht rund um die Position', (art, typ, feld, wert) => {
    const plan = plane(ziel(typ, feld, wert), symbol('S1', art, 'Z1', '1'));
    const ecken = auf(plan, 'SYMBOL').flatMap((l) => l.ecken);
    expect(ecken.length).toBeGreaterThan(0);
    for (const { x, y } of ecken) expect(Math.max(Math.abs(x - 100), Math.abs(y - 200))).toBeLessThanOrEqual(2);
    expect(plan.linien.filter((l) => l.ebene === 'SYMBOL')).toEqual(
      plane(ziel(typ, feld, wert), symbol('S1', art, 'Z1')).linien.filter((l) => l.ebene === 'SYMBOL'));
    expect(plan.hinweise).toEqual([]);
  });

  it('schreibt ein P an Parkplätze und Parkhäuser', () => {
    const p = (typ: string, art: string, feld: string, wert: string) =>
      plane(ziel(typ, feld, wert), symbol('S1', art, 'Z1')).texte.filter((t) => t.ebene === 'SYMBOL');
    expect(p('AX_Platz', 'FKT', 'funktion', '5310')).toMatchObject([{ inhalt: 'P', x: 100, horizontal: 'mitte', drehung: 0 }]);
    expect(p('AX_Gebaeude', 'GFK', 'gebaeudefunktion', '2461')).toHaveLength(1);
    expect(p('AX_Gebaeude', 'GFK', 'gebaeudefunktion', '2523')).toEqual([]);
  });

  it('beachtet die Größe aus der Datei', () => {
    const halb = symbol('S1', 'FKT', 'Z1').replace('</AP_PPO>', '<skalierung>0.5</skalierung></AP_PPO>');
    const plan = plane(ziel('AX_Platz', 'funktion', '5310'), halb);
    expect(gerundet(auf(plan, 'SYMBOL')[0]!.ecken)).toEqual([[99.5, 199.5], [100.5, 199.5], [100.5, 200.5], [99.5, 200.5]]);
    expect(plan.texte.find((t) => t.ebene === 'SYMBOL')!.hoehe).toBeCloseTo(0.75);
  });

  it('zeichnet jede Position, aber doppelte Angaben nur einmal', () => {
    const anzahl = (...objekte: string[]) => auf(plane(ziel('AX_Sumpf'), ...objekte), 'SYMBOL').length;
    const einzeln = anzahl(symbol('S1', 'Sumpf', 'Z1'));
    expect(einzeln).toBe(2);
    expect(anzahl(symbol('S1', 'Sumpf', 'Z1', undefined, '1 1', '9 9'))).toBe(2 * einzeln);
    expect(anzahl(symbol('S1', 'Sumpf', 'Z1'), symbol('S2', 'Sumpf', 'Z1'))).toBe(einzeln);
  });

  it('meldet unbekannte Symbole', () => {
    const plan = plane(ziel('AX_Gebaeude', 'gebaeudefunktion', '9998'), symbol('S1', 'GFK', 'Z1'));
    expect(auf(plan, 'SYMBOL')).toEqual([]);
    expect(plan.hinweise).toEqual(['1 Symbol weggelassen, noch nicht unterstützt']);
  });
});
