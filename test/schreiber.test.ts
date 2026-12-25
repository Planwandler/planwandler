import { describe, expect, it } from 'vitest';
import { schreibeDxf } from '../src/dxf/schreiber.ts';
import type { Plan } from '../src/plan/modell.ts';
import { leseAbschnitt, wert, werte } from './hilfe/dxf.ts';

const plan: Plan = {
  fuellungen: [],
  texte: [
    { ebene: 'FLURSTUECKSNUMMER', inhalt: 'Maß 1', x: 5, y: 6, hoehe: 1.25, drehung: Math.PI / 2, horizontal: 'mitte', vertikal: 'basis' },
  ],
  hinweise: [],
  kreise: [{ ebene: 'GRENZPUNKT', x: 7, y: 8, radius: 0.25 }],
  linien: [
    { ebene: 'GRENZE', ecken: [{ x: 500000.123, y: 5600000, bulge: 0 }, { x: 500010, y: 5600000, bulge: 1 }], geschlossen: true },
    { ebene: 'GEBAEUDE', ecken: [{ x: 1, y: 2, bulge: 0 }, { x: 3, y: 4, bulge: 0 }], geschlossen: false },
  ],
};

describe('schreibeDxf', () => {
  const dxf = schreibeDxf(plan);
  const elemente = leseAbschnitt(dxf, 'ENTITIES');

  it('schreibt je Linienzug eine Polylinie auf der richtigen Ebene', () => {
    expect(elemente.filter((e) => e.typ === 'LWPOLYLINE').map((e) => [e.typ, wert(e, 8)])).toEqual([['LWPOLYLINE', 'GRENZE'], ['LWPOLYLINE', 'GEBAEUDE']]);
  });
  it('erhält Millimeter, Bögen und Geschlossenheit', () => {
    const [a, b] = elemente;
    expect(Number(wert(a!, 10))).toBe(500000.123);
    expect(werte(a!, 42).map(Number)).toEqual([1]);
    expect(wert(a!, 90)).toBe('2');
    expect(wert(a!, 70)).toBe('1');
    expect(wert(b!, 70)).toBe('0');
  });
  it('schreibt Text mit Umlaut, Höhe, Drehung und Ausrichtung', () => {
    const t = elemente.find((e) => e.typ === 'TEXT')!;
    expect(wert(t, 8)).toBe('FLURSTUECKSNUMMER');
    expect(wert(t, 1)).toBe('Ma\\U+00DF 1');
    expect([40, 50, 72, 73, 11, 21].map((c) => Number(wert(t, c)))).toEqual([1.25, 90, 1, 0, 5, 6]);
  });
  it('schreibt Kreise mit Mittelpunkt und Radius', () => {
    const k = elemente.find((e) => e.typ === 'CIRCLE')!;
    expect([wert(k, 8), ...[10, 20, 40].map((c) => Number(wert(k, c)))]).toEqual(['GRENZPUNKT', 7, 8, 0.25]);
  });
  it('legt jede verwendete Ebene an', () => {
    const ebenen = leseAbschnitt(dxf, 'TABLES').filter((e) => e.typ === 'LAYER').map((e) => wert(e, 2));
    expect(ebenen).toEqual(expect.arrayContaining(['0', 'GRENZE', 'GEBAEUDE']));
  });
  it('verweist an jeder Ebene auf einen vorhandenen Plotstil, sonst lehnt AutoCAD die Datei ab', () => {
    const stile = leseAbschnitt(dxf, 'OBJECTS').filter((e) => e.typ === 'ACDBPLACEHOLDER').map((e) => wert(e, 5));
    const ebenen = leseAbschnitt(dxf, 'TABLES').filter((e) => e.typ === 'LAYER');
    expect(stile).toHaveLength(1);
    expect(ebenen.map((e) => wert(e, 390))).toEqual(ebenen.map(() => stile[0]));
  });

  it('gibt Meter als Einheit an', () => {
    expect(dxf).toMatch(/\$INSUNITS\r\n70\r\n6\r\n/);
  });
  it('vergibt jede Kennung nur einmal', () => {
    const kennungen = ['TABLES', 'BLOCKS', 'ENTITIES', 'OBJECTS']
      .flatMap((a) => leseAbschnitt(dxf, a))
      .flatMap((e) => werte(e, e.typ === 'DIMSTYLE' ? 105 : 5));
    expect(kennungen.length).toBeGreaterThan(10);
    expect(new Set(kennungen).size).toBe(kennungen.length);
  });
  it('lehnt einen leeren Plan ab', () => {
    expect(() => schreibeDxf({ fuellungen: [], linien: [], texte: [], kreise: [], hinweise: [] })).toThrow(/keine/);
  });
});
