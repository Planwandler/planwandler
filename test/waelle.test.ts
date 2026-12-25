import { describe, expect, it } from 'vitest';
import type { Plan } from '../src/plan/modell.ts';
import { bogen, flaeche, linie, objekt, QUADRAT } from './hilfe/nas.ts';
import { plane } from './hilfe/plan.ts';

const kurve = (stueck: string) => `<position>${stueck.replace(/<\/?gml:curveMember>/g, '')}</position>`;
const wall = (art: string, geometrie: string) => objekt('AX_DammWallDeich', 'W1', `${geometrie}<art>${art}</art>`);
const GERADE = kurve(linie('0 0 10 0'));

const linien = (plan: Plan) => plan.linien.filter((l) => l.ebene === 'WALL');
/** Mitte und Form der Zeichen entlang des Walls, im Maßstab 1:500 also alle 1,5 m. */
const zeichen = (plan: Plan) => linien(plan).slice(1).map(({ ecken, geschlossen }) => ({
  form: geschlossen ? 'kreis' : 'strich',
  x: Number(((ecken[0]!.x + ecken[1]!.x) / 2).toFixed(3)), y: Number(((ecken[0]!.y + ecken[1]!.y) / 2).toFixed(3)),
}));

describe('Wälle', () => {
  it('zeichnet einen gewöhnlichen Wall nur als Linie, eine Fläche als Umriss', () => {
    expect(linien(plane(wall('1990', GERADE)))).toMatchObject([{ geschlossen: false }]);
    expect(linien(plane(wall('1910', `<position>${flaeche(QUADRAT)}</position>`)))).toMatchObject([{ geschlossen: true }]);
  });

  it.each(['2000', '2003'])('setzt bei Art %s abwechselnd Kreise und Querstriche auf die Knicklinie', (art) => {
    const plan = plane(wall(art, GERADE));
    expect(linien(plan)[0]!.ecken).toEqual([{ x: 0, y: 0, bulge: 0 }, { x: 10, y: 0, bulge: 0 }]);
    expect(zeichen(plan)).toEqual([
      { form: 'kreis', x: 1.45, y: 0 }, { form: 'strich', x: 2.95, y: 0 }, { form: 'kreis', x: 4.45, y: 0 },
      { form: 'strich', x: 5.95, y: 0 }, { form: 'kreis', x: 7.45, y: 0 }, { form: 'strich', x: 8.95, y: 0 },
    ]);
    const strich = linien(plan)[2]!.ecken;
    expect([strich[0]!.x - strich[1]!.x, Math.abs(strich[0]!.y - strich[1]!.y)].map((n) => Number(n.toFixed(6)))).toEqual([0, 1]);
  });

  it('rückt die Zeichen bei Knickkanten auf die Seite des Walls, die Linie bleibt an ihrer vermessenen Lage', () => {
    for (const [art, y] of [['2001', -0.85], ['2002', 0.85]] as const) {
      const plan = plane(wall(art, GERADE));
      expect(linien(plan)[0]!.ecken.map((e) => e.y)).toEqual([0, 0]);
      expect(new Set(zeichen(plan).map((z) => z.y))).toEqual(new Set([y]));
    }
  });

  it('folgt Ecken und Bögen', () => {
    const ecke = zeichen(plane(wall('2003', kurve(linie('0 0 2 0 2 10')))));
    expect(ecke.slice(0, 2)).toEqual([{ form: 'kreis', x: 1.45, y: 0 }, { form: 'strich', x: 2, y: 0.95 }]);
    // Halbkreis um 10/0 mit Radius 10
    const halbkreis = zeichen(plane(wall('2003', kurve(bogen('0 0 10 10 20 0')))));
    expect(halbkreis).toHaveLength(20);
    for (const { x, y } of halbkreis) expect(Math.abs(Math.hypot(x - 10, y) - 10)).toBeLessThan(0.05);
  });

  it('kommt mit umkehrenden Linien und doppelten Punkten zurecht', () => {
    for (const { x, y } of zeichen(plane(wall('2001', kurve(linie('0 0 10 0 10 0 0 0')))))) {
      expect(x).toBeGreaterThan(-5);
      expect(x).toBeLessThan(15);
      expect(Math.abs(y)).toBeLessThan(5);
    }
  });
});

describe('Böschungen', () => {
  it('meldet, dass sie fehlen', () => {
    const plan = plane(objekt('AX_BoeschungKliff', 'B1', ''), objekt('AX_BoeschungKliff', 'B2', ''));
    expect(plan.hinweise).toEqual(['2 Böschungen nicht gezeichnet']);
  });
});
