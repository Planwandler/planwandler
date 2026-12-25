import { describe, expect, it } from 'vitest';
import { schreibeDxf } from '../src/dxf/schreiber.ts';
import type { Plan } from '../src/plan/modell.ts';
import { setzeNullpunkt } from '../src/plan/nullpunkt.ts';
import { leseAbschnitt, wert } from './hilfe/dxf.ts';

const plan: Plan = {
  fuellungen: [],
  linien: [{
    ebene: 'GRENZE', geschlossen: true,
    ecken: [{ x: 412345.678, y: 5652199.5, bulge: 0.5 }, { x: 412400, y: 5652150.25, bulge: 0 }],
  }],
  kreise: [{ ebene: 'GRENZPUNKT', x: 412345.678, y: 5652199.5, radius: 0.25 }],
  texte: [{ ebene: 'HAUSNUMMER', inhalt: '7', x: 412350, y: 5652160, hoehe: 0.875, drehung: 1, horizontal: 'mitte', vertikal: 'mitte' }],
  hinweise: ['Hinweis'],
};

describe('setzeNullpunkt', () => {
  const { plan: neu, versatz } = setzeNullpunkt(plan, 500, 'ETRS89_UTM32');

  it('verschiebt um volle hundert Meter an die linke untere Ecke', () => {
    expect(versatz).toEqual({ x: 412300, y: 5652100 });
  });

  it('verschiebt Linien, Kreise und Texte gleich und lässt alles andere unverändert', () => {
    expect(neu.linien[0]!.ecken[0]!.x).toBeCloseTo(45.678, 6);
    expect(neu.linien[0]!.ecken[0]!.y).toBeCloseTo(99.5, 6);
    expect(neu.linien[0]!.ecken[0]!.bulge).toBe(0.5);
    expect(neu.kreise[0]!.x).toBeCloseTo(45.678, 6);
    expect(neu.kreise[0]!.radius).toBe(0.25);
    expect(neu.texte[0]).toEqual({ ...plan.texte[0], x: 50, y: 60 });
    expect(neu.hinweise).toEqual(['Hinweis']);
  });

  it('verändert den ursprünglichen Plan nicht', () => {
    expect(plan.linien[0]!.ecken[0]!.x).toBe(412345.678);
    expect(plan.texte).toHaveLength(1);
  });

  it('notiert den Versatz unter dem Plan in der Zeichnung', () => {
    const notiz = leseAbschnitt(schreibeDxf(neu), 'ENTITIES').filter((e) => wert(e, 8) === 'NULLPUNKT');
    expect(notiz.map((e) => wert(e, 1))).toEqual(['Nullpunkt = Ost 412300 m, Nord 5652100 m (ETRS89_UTM32)']);
    expect(Number(wert(notiz[0]!, 20))).toBeLessThan(50.25);
  });

  it('kommt ohne bekanntes Koordinatensystem aus', () => {
    expect(setzeNullpunkt(plan, 500, undefined).plan.texte.at(-1)!.inhalt).toBe('Nullpunkt = Ost 412300 m, Nord 5652100 m');
  });
});
