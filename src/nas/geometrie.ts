export interface Punkt {
  x: number;
  y: number;
}

/** Eckpunkt eines Linienzugs. `bulge` beschreibt den Bogen bis zur nächsten Ecke, 0 ist eine Gerade. */
export interface Ecke extends Punkt {
  bulge: number;
}

/** Achsenparalleles Rechteck. */
export interface Bereich {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Folge von Ecken. Geschlossen führt sie von der letzten zur ersten zurück. */
export interface Zug {
  ecken: Ecke[];
  geschlossen: boolean;
}

export type Kante = readonly [Punkt, Punkt];

export interface Segment {
  art: 'linie' | 'bogen';
  punkte: Punkt[];
}

/** Ringe sind geschlossen, der Anfangspunkt wird am Ende nicht wiederholt. */
export interface Flaeche {
  aussen: Ecke[];
  innen: Ecke[][];
}

/** Halber Millimeter: Katasterkoordinaten sind auf Millimeter angegeben. */
const TOLERANZ = 0.0005;

export function leseKoordinaten(text: string): Punkt[] {
  const zahlen = text.trim().split(/\s+/).map((teil) => (teil === '' ? NaN : Number(teil)));
  if (zahlen.length % 2 !== 0 || zahlen.some((zahl) => !Number.isFinite(zahl))) {
    throw new Error('Koordinaten sind nicht lesbar');
  }
  const punkte: Punkt[] = [];
  for (let i = 0; i < zahlen.length; i += 2) punkte.push({ x: zahlen[i]!, y: zahlen[i + 1]! });
  return punkte;
}

/**
 * Bogen durch drei Punkte als DXF-Bulge (Tangens des viertel Öffnungswinkels, positiv gegen den Uhrzeigersinn).
 * Der Richtungswechsel am Zwischenpunkt ist immer der halbe Öffnungswinkel, egal wo auf dem Bogen er liegt.
 */
export function bogenBulge(anfang: Punkt, mitte: Punkt, ende: Punkt): number {
  const ux = mitte.x - anfang.x;
  const uy = mitte.y - anfang.y;
  const vx = ende.x - mitte.x;
  const vy = ende.y - mitte.y;
  return Math.tan(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) / 2);
}

const gleich = (a: Punkt, b: Punkt): boolean => Math.abs(a.x - b.x) < TOLERANZ && Math.abs(a.y - b.y) < TOLERANZ;

/** Fügt Segmente zu einem offenen Linienzug mit Anfangs- und Endpunkt zusammen. */
export function verbindeZuLinie(segmente: Segment[]): Ecke[] {
  const ecken: Ecke[] = [];
  let ende: Punkt | undefined;
  for (const { art, punkte } of segmente) {
    const anfang = punkte[0];
    if (!anfang || punkte.length < 2) throw new Error('Kurve hat zu wenige Punkte');
    if (ende && !gleich(ende, anfang)) throw new Error('Lücke zwischen zwei Kurvenstücken');
    if (art === 'bogen') {
      const [a, m, e] = punkte;
      if (punkte.length !== 3 || gleich(a!, e!)) throw new Error('Bogen ist nicht durch drei Punkte bestimmt');
      ecken.push({ ...a!, bulge: bogenBulge(a!, m!, e!) });
    } else {
      for (const punkt of punkte.slice(0, -1)) ecken.push({ ...punkt, bulge: 0 });
    }
    ende = punkte.at(-1);
  }
  if (!ende) throw new Error('Kurve ist leer');
  ecken.push({ ...ende, bulge: 0 });
  return ecken;
}

export function verbindeZuRing(segmente: Segment[]): Ecke[] {
  const ecken = verbindeZuLinie(segmente);
  const ende = ecken.pop()!;
  if (ecken.length < 2 || !gleich(ende, ecken[0]!)) throw new Error('Ring ist nicht geschlossen');
  return ecken;
}

export const abstand = (a: Punkt, b: Punkt): number => Math.hypot(b.x - a.x, b.y - a.y);

/** Ersetzt Bögen durch kurze Geraden und entfernt doppelte Punkte. */
export function begradige(ecken: Ecke[]): Punkt[] {
  const TEILE = 32;
  const punkte: Punkt[] = [];
  ecken.forEach((a, i) => {
    punkte.push(a);
    const b = ecken[i + 1];
    if (!b || a.bulge === 0) return;
    // Mittelpunkt des Kreises aus Sehne und Bulge (Tangens des Viertelwinkels)
    const h = (1 - a.bulge ** 2) / (4 * a.bulge);
    const mitte = { x: (a.x + b.x) / 2 - h * (b.y - a.y), y: (a.y + b.y) / 2 + h * (b.x - a.x) };
    for (let k = 1; k < TEILE; k++) {
      const winkel = (4 * Math.atan(a.bulge) * k) / TEILE;
      const [dx, dy] = [a.x - mitte.x, a.y - mitte.y];
      punkte.push({
        x: mitte.x + dx * Math.cos(winkel) - dy * Math.sin(winkel),
        y: mitte.y + dx * Math.sin(winkel) + dy * Math.cos(winkel),
      });
    }
  });
  return punkte.filter((p, i) => i === 0 || abstand(punkte[i - 1]!, p) > 0.001);
}

/** Liegt der Punkt in der Fläche mit diesen Kanten? Die Kanten von Löchern gehören dazu. */
export function liegtInnen({ x, y }: Punkt, kanten: Kante[]): boolean {
  let innen = false;
  for (const [a, b] of kanten) {
    if (a.y > y !== b.y > y && x < a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y)) innen = !innen;
  }
  return innen;
}

export function kantenVon({ ecken, geschlossen }: Zug): Kante[] {
  const punkte = begradige(geschlossen ? [...ecken, ecken[0]!] : ecken);
  return punkte.slice(1).map((punkt, i) => [punkte[i]!, punkt] as const);
}

/** Ein Punkt sicher in der Fläche. Die Mitte eines Hauses in L-Form läge sonst vielleicht beim Nachbarn. */
export function punktIn({ flaechen }: { flaechen: Flaeche[] }): Punkt | undefined {
  const ecken = flaechen.flatMap(({ aussen }) => aussen);
  if (ecken.length === 0) return undefined;
  const hoehen = ecken.map(({ y }) => y);
  const y = (Math.min(...hoehen) + Math.max(...hoehen)) / 2;
  const schnitte = flaechen.flatMap(({ aussen, innen }) => [aussen, ...innen]).flatMap((ring) => kantenVon({ ecken: ring, geschlossen: true }))
    .filter(([a, b]) => (a.y > y) !== (b.y > y))
    .map(([a, b]) => a.x + (y - a.y) / (b.y - a.y) * (b.x - a.x))
    .sort((a, b) => a - b);
  let [links, rechts] = [schnitte[0]!, schnitte[1]!];
  for (let i = 2; i + 1 < schnitte.length; i += 2) {
    if (schnitte[i + 1]! - schnitte[i]! > rechts - links) [links, rechts] = [schnitte[i]!, schnitte[i + 1]!];
  }
  return { x: (links + rechts) / 2, y };
}
