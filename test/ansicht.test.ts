import { describe, expect, it } from 'vitest';
import type { Punkt } from '../src/nas/geometrie.ts';
import { alsKurven, greife, passeEin, spanneAuf, sichtbar, springeZu, verschiebe, versetze, zoome, zuBild, zuPlan } from '../web/ansicht.ts';

/** Lage wie in amtlichen Plänen, damit Rundungsfehler auffallen. */
const BEREICH = { minX: 540000, minY: 6018000, maxX: 540200, maxY: 6018100 };
const ANSICHT = passeEin(BEREICH, 1000, 800);
const nahe = (ist: Punkt, soll: Punkt, stellen = 6): void => {
  expect(ist.x).toBeCloseTo(soll.x, stellen);
  expect(ist.y).toBeCloseTo(soll.y, stellen);
};

describe('Ansicht', () => {
  it('zeigt den ganzen Bereich mittig und mit Rand', () => {
    nahe(zuBild(ANSICHT, { x: 540100, y: 6018050 }), { x: 500, y: 400 });
    const links = zuBild(ANSICHT, { x: BEREICH.minX, y: BEREICH.minY }).x;
    expect(links).toBeGreaterThan(5);
    expect(links).toBeLessThan(100);
  });

  it('richtet sich bei hohen Bereichen nach der Höhe', () => {
    const { y } = zuBild(passeEin({ minX: 0, minY: 0, maxX: 10, maxY: 1000 }, 1000, 800), { x: 0, y: 1000 });
    expect(y).toBeGreaterThan(5);
  });

  it('kommt mit einem Bereich ohne Ausdehnung zurecht', () => {
    expect(passeEin({ minX: 5, minY: 5, maxX: 5, maxY: 5 }, 100, 100).pixelJeMeter).toBeLessThan(Infinity);
  });

  it('wandert mit, wenn der Plan einen anderen Nullpunkt bekommt', () => {
    const nah = zoome(ANSICHT, 7, { x: 120, y: 90 }, { min: 0, max: 1000 });
    const versatz = { x: 539900, y: 6017900 };
    const verschoben = versetze(nah, undefined, versatz);
    nahe(zuBild(verschoben, { x: 120, y: 180 }), zuBild(nah, { x: 540020, y: 6018080 }), 4);
    expect(verschoben.pixelJeMeter).toBe(nah.pixelJeMeter);
    nahe(versetze(verschoben, versatz, undefined), nah);
    expect(versetze(nah, versatz, versatz)).toEqual(nah);
  });

  it('spannt ein Rechteck auf, egal in welche Richtung gezogen wird', () => {
    const soll = { minX: 1, minY: 2, maxX: 5, maxY: 9 };
    const ecken = [[1, 2], [5, 9], [1, 9], [5, 2]].map(([x, y]) => ({ x: x!, y: y! }));
    for (const [a, b] of [[0, 1], [1, 0], [2, 3], [3, 2]] as const) expect(spanneAuf(ecken[a]!, ecken[b]!)).toEqual(soll);
  });

  it('zeigt Norden oben', () => {
    expect(zuBild(ANSICHT, { x: 540100, y: 6018060 }).y).toBeLessThan(400);
  });

  it('rechnet vom Bildschirm zurück in den Plan', () => {
    nahe(zuBild(ANSICHT, zuPlan(ANSICHT, { x: 123, y: 456 })), { x: 123, y: 456 }, 4);
  });

  it('hält beim Zoomen den Punkt unter dem Mauszeiger fest', () => {
    const zeiger = { x: 200, y: 650 };
    const naeher = zoome(ANSICHT, 3, zeiger, { min: 0, max: 1000 });
    expect(naeher.pixelJeMeter).toBeCloseTo(ANSICHT.pixelJeMeter * 3);
    nahe(zuPlan(naeher, zeiger), zuPlan(ANSICHT, zeiger));
  });

  it('bleibt an den Zoomgrenzen stehen, ohne zu wandern', () => {
    const grenze = { min: ANSICHT.pixelJeMeter / 2, max: ANSICHT.pixelJeMeter };
    const danach = zoome(ANSICHT, 5, { x: 0, y: 0 }, grenze);
    expect(danach.pixelJeMeter).toBe(ANSICHT.pixelJeMeter);
    nahe(danach, ANSICHT);
    expect(zoome(ANSICHT, 0.01, { x: 0, y: 0 }, grenze).pixelJeMeter).toBe(grenze.min);
  });

  it('verschiebt den Plan mit der Maus', () => {
    const vorher = zuPlan(ANSICHT, { x: 100, y: 100 });
    nahe(zuBild(verschiebe(ANSICHT, 30, -20), vorher), { x: 130, y: 80 }, 4);
  });

  it('springt zu einem Ort und zeigt seine Umgebung', () => {
    const haus = { minX: 540010, minY: 6018010, maxX: 540020, maxY: 6018030 };
    const dort = springeZu(ANSICHT, haus, 80);
    nahe(zuBild(dort, { x: 540015, y: 6018020 }), { x: 500, y: 400 });
    expect(dort.pixelJeMeter).toBe(10);
    // Ein sehr großes Gebäude bleibt mit etwas Umgebung ganz im Bild.
    const { minX, maxX } = sichtbar(springeZu(ANSICHT, { ...haus, maxX: 540310 }, 80));
    expect(minX).toBeLessThan(540010);
    expect(maxX).toBeGreaterThan(540310);
  });

  it('nennt den sichtbaren Bereich', () => {
    const { minX, maxY } = sichtbar(ANSICHT);
    nahe({ x: minX, y: maxY }, zuPlan(ANSICHT, { x: 0, y: 0 }));
  });
});

describe('Zwei Finger', () => {
  const OFFEN = { min: 0, max: 1000 };
  const VORHER: [Punkt, Punkt] = [{ x: 300, y: 400 }, { x: 500, y: 400 }];

  it('hält beim Spreizen beide Planpunkte unter den Fingern fest', () => {
    const nachher: [Punkt, Punkt] = [{ x: 250, y: 420 }, { x: 650, y: 420 }];
    const danach = greife(ANSICHT, VORHER, nachher, OFFEN);
    expect(danach.pixelJeMeter).toBeCloseTo(ANSICHT.pixelJeMeter * 2);
    for (const i of [0, 1] as const) nahe(zuPlan(danach, nachher[i]), zuPlan(ANSICHT, VORHER[i]));
  });

  it('verkleinert, wenn die Finger zusammenrücken', () => {
    const danach = greife(ANSICHT, VORHER, [{ x: 350, y: 400 }, { x: 450, y: 400 }], OFFEN);
    expect(danach.pixelJeMeter).toBeCloseTo(ANSICHT.pixelJeMeter / 2);
  });

  it('verschiebt nur, wenn der Abstand gleich bleibt', () => {
    const danach = greife(ANSICHT, VORHER, [{ x: 340, y: 370 }, { x: 540, y: 370 }], OFFEN);
    expect(danach.pixelJeMeter).toBeCloseTo(ANSICHT.pixelJeMeter);
    nahe(danach, verschiebe(ANSICHT, 40, -30));
  });

  it('verschiebt an der Zoomgrenze weiter', () => {
    const grenze = { min: 0, max: ANSICHT.pixelJeMeter };
    const danach = greife(ANSICHT, VORHER, [{ x: 200, y: 450 }, { x: 700, y: 450 }], grenze);
    expect(danach.pixelJeMeter).toBe(ANSICHT.pixelJeMeter);
    nahe(danach, verschiebe(ANSICHT, 50, 50));
  });

  it('bleibt gültig, wenn beide Finger auf demselben Punkt liegen', () => {
    const punkt = { x: 400, y: 400 };
    for (const [vorher, nachher] of [[[punkt, punkt], VORHER], [VORHER, [punkt, punkt]]] as [Punkt, Punkt][][]) {
      const { x, y, pixelJeMeter } = greife(ANSICHT, vorher!, nachher!, OFFEN);
      expect([x, y, pixelJeMeter].every(Number.isFinite)).toBe(true);
      expect(pixelJeMeter).toBeGreaterThan(0);
    }
  });
});

describe('Bögen als Kurven', () => {
  /** Punkt auf der kubischen Kurve bei t. */
  const auf = (a: Punkt, [p, q, b]: readonly [Punkt, Punkt, Punkt], t: number): Punkt => {
    const misch = (k: 'x' | 'y') => (1 - t) ** 3 * a[k] + 3 * (1 - t) ** 2 * t * p[k] + 3 * (1 - t) * t * t * q[k] + t ** 3 * b[k];
    return { x: misch('x'), y: misch('y') };
  };

  it.each([1, -1, 0.3, -2.5])('folgt dem Kreis bei Bulge %s', (bulge) => {
    const [a, b] = [{ x: 540000, y: 6018000, bulge }, { x: 540010, y: 6018000 }];
    const radius = (10 * (1 + bulge ** 2)) / (4 * Math.abs(bulge));
    const mitte = { x: 540005, y: 6018000 + (10 * (1 - bulge ** 2)) / (4 * bulge) };
    const kurven = alsKurven(a, b);
    let anfang: Punkt = a;
    for (const kurve of kurven) {
      for (const t of [0.25, 0.5, 1]) {
        const p = auf(anfang, kurve, t);
        expect(Math.abs(Math.hypot(p.x - mitte.x, p.y - mitte.y) - radius)).toBeLessThan(radius * 0.0005);
      }
      anfang = kurve[2];
    }
    expect(anfang).toEqual(b);
  });

  it('wölbt sich bei positivem Bulge gegen den Uhrzeigersinn', () => {
    const [erste] = alsKurven({ x: 0, y: 0, bulge: 1 }, { x: 10, y: 0 });
    expect(erste![2].y).toBeCloseTo(-5);
  });
});
