import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Bereich, Ecke } from '../src/nas/geometrie.ts';
import type { Plan, PlanText } from '../src/plan/modell.ts';
import { passeEin, type Ansicht } from '../web/ansicht.ts';
import { bereiteVor, zeichne, zeichneMarke, zeichneRahmen, type Markierung, type Stift } from '../web/vorschau.ts';

const ecke = (x: number, y: number, bulge = 0): Ecke => ({ x, y, bulge });
const quadrat = (x: number, y: number, seite: number): Ecke[] =>
  [ecke(x, y), ecke(x + seite, y), ecke(x + seite, y + seite), ecke(x, y + seite)];
const text = (angaben: Partial<PlanText> = {}): PlanText =>
  ({ ebene: 'HAUSNUMMER', inhalt: '7', x: 50, y: 50, hoehe: 2, drehung: 0, horizontal: 'links', vertikal: 'basis', ...angaben });
/** 1000 Pixel für 100 Meter. */
const ANSICHT: Ansicht = { x: 50, y: 50, pixelJeMeter: 10, breite: 1000, hoehe: 1000 };

type Matrix = Record<'a' | 'd' | 'e' | 'f', number>;

/** Ersatz für den Browser: merkt sich die Befehle und rechnet wie dort nur mit 32 Bit. */
class Pfad {
  befehle: [name: string, werte: number[]][] = [];
  moveTo(...werte: number[]): void { this.merke('moveTo', werte); }
  lineTo(...werte: number[]): void { this.merke('lineTo', werte); }
  bezierCurveTo(...werte: number[]): void { this.merke('bezierCurveTo', werte); }
  closePath(): void { this.merke('closePath', []); }
  addPath({ befehle }: Pfad, { a, d, e, f }: Matrix): void {
    for (const [name, werte] of befehle) this.merke(name, werte.map((wert, i) => (i % 2 === 0 ? a * wert + e : d * wert + f)));
  }
  private merke(name: string, werte: number[]): void {
    this.befehle.push([name, werte.map(Math.fround)]);
  }
}
beforeAll(() => void vi.stubGlobal('Path2D', Pfad));
afterAll(() => void vi.unstubAllGlobals());

/** Schreibt mit, was gezeichnet wird, samt der dabei gültigen Einstellungen. */
const planAus = (teile: Partial<Plan>): Plan => ({ fuellungen: [], linien: [], kreise: [], texte: [], hinweise: [], ...teile });

function zeichneMit(teile: Partial<Plan>, ansicht = ANSICHT, umgebung?: Partial<Plan>, rahmen?: Bereich, marke?: Markierung) {
  const befehle: { name: string; werte: unknown[]; strich: number[]; breite: number; farbe: unknown }[] = [];
  let strich: number[] = [];
  const stift = new Proxy({ lineWidth: 0, strokeStyle: '', fillStyle: '' } as Record<string, unknown>, {
    get: (ziel, name: string) => (name in ziel ? ziel[name] : (...werte: unknown[]) => {
      if (name === 'setLineDash') strich = werte[0] as number[];
      const merke = (befehl: string, angaben: unknown[]): void =>
        void befehle.push({ name: befehl, werte: angaben, strich, breite: ziel.lineWidth as number, farbe: name === 'stroke' ? ziel.strokeStyle : ziel.fillStyle });
      const [pfad, ...rest] = werte;
      if (!(pfad instanceof Pfad)) return merke(name, werte);
      for (const teil of pfad.befehle) merke(...teil);
      merke(name, rest);
    }),
  }) as unknown as Stift;
  zeichne(stift, bereiteVor(planAus(teile)), ansicht, 1, umgebung && bereiteVor(planAus(umgebung)));
  if (rahmen) zeichneRahmen(stift, rahmen, ansicht, 1);
  if (marke) zeichneMarke(stift, marke, ansicht, 1);
  return (...namen: string[]) => befehle.filter((b) => namen.includes(b.name));
}

describe('Vorschau', () => {
  it('zeichnet Linien in der Farbe ihrer Ebene und schließt nur geschlossene', () => {
    const befehle = zeichneMit({ linien: [
      { ebene: 'GEBAEUDE', ecken: quadrat(10, 10, 20), geschlossen: true },
      { ebene: 'GRENZE', ecken: [ecke(0, 0), ecke(50, 0)], geschlossen: false },
    ] });
    expect(befehle('stroke').map((b) => b.farbe)).toEqual(['#ff0000', '#000000']);
    expect(befehle('closePath')).toHaveLength(1);
    expect(befehle('moveTo')[0]!.werte).toEqual([100, 900]);
  });

  it('zeichnet auch den Bogen zurück zum Anfang', () => {
    const ecken = [ecke(10, 10), ecke(30, 10, 1)];
    expect(zeichneMit({ linien: [{ ebene: 'GRENZE', ecken, geschlossen: true }] })('bezierCurveTo').at(-1)!.werte.slice(4)).toEqual([100, 900]);
    expect(zeichneMit({ linien: [{ ebene: 'GRENZE', ecken, geschlossen: false }] })('bezierCurveTo')).toHaveLength(0);
  });

  it('zeichnet Breite und Strichelung in Metern, aber nie dünner als die feinste Linie', () => {
    const zug = { ebene: 'BAUWERK', ecken: quadrat(10, 10, 20), geschlossen: true } as const;
    const befehle = zeichneMit({ linien: [{ ...zug, breite: 0.5 }, { ...zug, strichlaenge: 1 }, { ...zug, breite: 0.01 }] });
    expect(befehle('stroke').map(({ breite, strich }) => [breite, strich])).toEqual([[5, []], [1, [10, 5]], [1, []]]);
  });

  it('zieht zu feine Strichelung durch', () => {
    const linien = [{ ebene: 'BAUWERK', ecken: quadrat(0, 0, 90), geschlossen: true, strichlaenge: 0.5 } as const];
    expect(zeichneMit({ linien }, { ...ANSICHT, pixelJeMeter: 1 })('stroke')[0]!.strich).toEqual([]);
  });

  it('füllt Flächen unter den Linien und spart Löcher aus', () => {
    const befehle = zeichneMit({
      fuellungen: [{ ebene: 'FUELLUNG_VERKEHR', ringe: [quadrat(10, 10, 40), quadrat(20, 20, 10)] }],
      linien: [{ ebene: 'GRENZE', ecken: quadrat(10, 10, 40), geschlossen: true }],
    });
    expect(befehle('fill').map((b) => [b.farbe, b.werte])).toEqual([['#dbdbdb', ['evenodd']]]);
    expect(befehle('stroke')[0]!.farbe).toBe('#545454');
  });

  it('zeichnet Kreise', () => {
    const [kreis] = zeichneMit({ kreise: [{ ebene: 'GRENZPUNKT', x: 50, y: 60, radius: 0.5 }] })('arc');
    expect(kreis!.werte.slice(0, 3)).toEqual([500, 400, 5]);
  });

  it('dreht Texte gegen den Uhrzeigersinn', () => {
    // Die Schreibrichtung zeigt auf dem Bildschirm nach oben.
    const lage = zeichneMit({ texte: [text({ drehung: Math.PI / 2 })] })('setTransform').map((b) => b.werte as number[]).find((w) => w[1] !== 0);
    expect(lage![0]).toBeCloseTo(0);
    expect(lage![1]).toBeLessThan(0);
  });

  it('richtet Texte an der Höhe der Großbuchstaben aus', () => {
    const versatz = (vertikal: PlanText['vertikal']) => zeichneMit({ texte: [text({ vertikal })] })('fillText')[0]!.werte[2] as number;
    expect(versatz('basis')).toBe(0);
    expect(versatz('oben')).toBeGreaterThan(0);
    expect(versatz('mitte')).toBeCloseTo(versatz('oben') / 2);
  });

  it('lässt zu kleine Texte aus', () => {
    expect(zeichneMit({ texte: [text()] })('fillText')).toHaveLength(1);
    expect(zeichneMit({ texte: [text()] }, { ...ANSICHT, pixelJeMeter: 1 })('fillText')).toHaveLength(0);
  });

  it('lässt mit den Flurstücksnummern auch ihre Bruchstriche weg', () => {
    const plan = {
      texte: [text({ ebene: 'FLURSTUECKSNUMMER' })],
      linien: [{ ebene: 'FLURSTUECKSNUMMER', ecken: [ecke(48, 50), ecke(52, 50)], geschlossen: false }],
    } satisfies Partial<Plan>;
    expect(zeichneMit(plan)('stroke')).toHaveLength(1);
    expect(zeichneMit(plan, { ...ANSICHT, pixelJeMeter: 1 })('stroke')).toHaveLength(0);
  });

  it('überspringt, was außerhalb liegt', () => {
    const befehle = zeichneMit({
      fuellungen: [{ ebene: 'FUELLUNG_VERKEHR', ringe: [quadrat(500, 500, 9)] }],
      linien: [{ ebene: 'GRENZE', ecken: quadrat(500, 500, 9), geschlossen: true }],
      kreise: [{ ebene: 'GRENZPUNKT', x: 500, y: 0, radius: 1 }],
      texte: [text({ x: 500 })],
    });
    for (const name of ['fill', 'moveTo', 'arc', 'fillText']) expect(befehle(name)).toHaveLength(0);
  });

  it('zeichnet Bögen und Texte, die nur in den Ausschnitt hineinragen', () => {
    // Beide Ecken liegen links außerhalb, der Bogen wölbt sich nach rechts hinein.
    const ecken = [ecke(-5, 20, 1), ecke(-5, 80)];
    expect(zeichneMit({ linien: [{ ebene: 'GRENZE', ecken, geschlossen: false }] })('moveTo')).toHaveLength(1);
    expect(zeichneMit({ texte: [text({ x: -3, inhalt: 'Hauptstraße' })] })('fillText')).toHaveLength(1);
  });

  it('zeichnet die Umgebung zuerst und blasst sie ab, bevor der Ausschnitt darüber kommt', () => {
    const [haus, grenze] = (['GEBAEUDE', 'GRENZE'] as const).map((ebene) => ({ ebene, ecken: quadrat(10, 10, 20), geschlossen: true }));
    const befehle = zeichneMit({ linien: [haus!] }, ANSICHT, { linien: [haus!, grenze!], texte: [text({ drehung: 1 })] });
    expect(befehle('clearRect', 'stroke', 'fillText', 'fillRect').map(({ name }) => name))
      .toEqual(['clearRect', 'stroke', 'stroke', 'fillText', 'fillRect', 'stroke']);
    expect(befehle('fillRect')[0]!.werte).toEqual([0, 0, 1000, 1000]);
    // Sonst läge der Schleier schräg, denn der letzte Text ist gedreht.
    expect(befehle('setTransform', 'fillRect').at(-2)!.werte).toEqual([1, 0, 0, 1, 0, 0]);
  });

  it('umrahmt den Ausschnitt', () => {
    const befehle = zeichneMit({}, ANSICHT, undefined, { minX: 10, minY: 20, maxX: 30, maxY: 60 });
    expect(befehle('strokeRect').at(-1)!.werte).toEqual([100, 400, 200, 400]);
  });

  describe('Markierung einer Adresse', () => {
    const haus: Markierung = { ort: { minX: 40, minY: 40, maxX: 60, maxY: 60 }, umrisse: [quadrat(40, 40, 20)] };
    /** Die Nadel erkennt man an ihrem hellen Punkt. */
    const nadeln = (marke: Markierung, ansicht = ANSICHT) => zeichneMit({}, ansicht, undefined, undefined, marke)('arc').length;

    it('färbt das Gebäude durchscheinend ein und zieht den Umriss nach', () => {
      const befehle = zeichneMit({}, ANSICHT, undefined, undefined, haus);
      expect(befehle('moveTo')[0]!.werte).toEqual([400, 600]);
      expect(befehle('fill')[0]!.farbe).toMatch(/%/);
      expect(befehle('stroke').length).toBeGreaterThan(0);
      expect(nadeln(haus)).toBe(0);
    });

    it('zeigt eine Nadel, wenn das Gebäude zu klein zum Erkennen ist oder fehlt', () => {
      expect(nadeln(haus, { ...ANSICHT, pixelJeMeter: 0.5 })).toBe(1);
      expect(nadeln({ ort: { minX: 50, minY: 50, maxX: 50, maxY: 50 }, umrisse: [] })).toBe(1);
    });
  });

  it('bleibt bei amtlichen Koordinaten genau', () => {
    const ecken = [ecke(541000.123, 6018000.456), ecke(541010, 6018000)];
    const ansicht = passeEin({ minX: 541000.123, minY: 6018000.456, maxX: 541000.123, maxY: 6018000.456 }, 200, 100);
    const [x, y] = zeichneMit({ linien: [{ ebene: 'GRENZE', ecken, geschlossen: false }] }, ansicht)('moveTo')[0]!.werte as number[];
    expect(x).toBeCloseTo(100, 3);
    expect(y).toBeCloseTo(50, 3);
  });
});
