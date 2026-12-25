import { describe, expect, it } from 'vitest';
import { bogenBulge, leseKoordinaten, verbindeZuRing } from '../src/nas/geometrie.ts';

describe('leseKoordinaten', () => {
  it('liest Paare und verträgt Zeilenumbrüche', () => {
    expect(leseKoordinaten(' 1.5 2\n3 4.25 ')).toEqual([{ x: 1.5, y: 2 }, { x: 3, y: 4.25 }]);
  });
  it('lehnt ungerade Anzahl, Leeres und Unlesbares ab', () => {
    expect(() => leseKoordinaten('1 2 3')).toThrow(/Koordinaten/);
    expect(() => leseKoordinaten('  ')).toThrow(/Koordinaten/);
    expect(() => leseKoordinaten('1 abc')).toThrow(/Koordinaten/);
  });
});

describe('bogenBulge', () => {
  const p = (x: number, y: number) => ({ x, y });
  const w = Math.SQRT1_2;
  it('Halbkreis gegen den Uhrzeigersinn ergibt 1', () => {
    expect(bogenBulge(p(1, 0), p(0, 1), p(-1, 0))).toBeCloseTo(1);
  });
  it('Halbkreis im Uhrzeigersinn ergibt -1', () => {
    expect(bogenBulge(p(1, 0), p(0, -1), p(-1, 0))).toBeCloseTo(-1);
  });
  it('Viertelkreis ergibt tan(90°/4)', () => {
    expect(bogenBulge(p(1, 0), p(w, w), p(0, 1))).toBeCloseTo(Math.tan(Math.PI / 8));
  });
  it('Dreiviertelkreis ergibt tan(270°/4)', () => {
    expect(bogenBulge(p(1, 0), p(-w, w), p(0, -1))).toBeCloseTo(Math.tan((3 * Math.PI) / 8));
  });
  it('Zwischenpunkt außerhalb der Bogenmitte ändert nichts', () => {
    const q = p(Math.cos(0.3), Math.sin(0.3));
    expect(bogenBulge(p(1, 0), q, p(0, 1))).toBeCloseTo(Math.tan(Math.PI / 8));
  });
  it('drei Punkte auf einer Geraden ergeben 0', () => {
    expect(bogenBulge(p(0, 0), p(1, 0), p(2, 0))).toBe(0);
  });
});

describe('verbindeZuRing', () => {
  const l = (s: string) => ({ art: 'linie' as const, punkte: leseKoordinaten(s) });
  const b = (s: string) => ({ art: 'bogen' as const, punkte: leseKoordinaten(s) });
  it('fügt Segmente ohne doppelte Eckpunkte zusammen', () => {
    const ring = verbindeZuRing([l('0 0 10 0'), l('10 0 10 10 0 0')]);
    expect(ring.map((e) => [e.x, e.y])).toEqual([[0, 0], [10, 0], [10, 10]]);
  });
  it('speichert den Bogen am Startpunkt und lässt den Zwischenpunkt weg', () => {
    const ring = verbindeZuRing([l('-1 0 1 0'), b('1 0 0 1 -1 0')]);
    expect(ring.map((e) => [e.x, e.y])).toEqual([[-1, 0], [1, 0]]);
    expect(ring[0]!.bulge).toBe(0);
    expect(ring[1]!.bulge).toBeCloseTo(1);
  });
  it('meldet Lücken und offene Ringe', () => {
    expect(() => verbindeZuRing([l('0 0 10 0'), l('11 0 0 0')])).toThrow(/Lücke/);
    expect(() => verbindeZuRing([l('0 0 10 0 10 10')])).toThrow(/geschlossen/);
  });
});
