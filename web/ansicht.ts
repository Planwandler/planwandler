/** Umrechnung zwischen Plan (Meter, Norden oben) und Bildschirm (Pixel, Nullpunkt oben links). */
import { abstand, type Bereich, type Ecke, type Punkt } from '../src/nas/geometrie.ts';

/** Ausschnitt des Plans. `x` und `y` liegen in der Bildmitte, damit sie beim Ändern der Fenstergröße dort bleibt. */
export interface Ansicht extends Punkt {
  pixelJeMeter: number;
  breite: number;
  hoehe: number;
}

/** Der Plan soll den Rand der Zeichenfläche nicht berühren. */
const RAND = 1.05;
const AMTLICH: Punkt = { x: 0, y: 0 };

export function passeEin({ minX, minY, maxX, maxY }: Bereich, breite: number, hoehe: number): Ansicht {
  // Ein einzelner Punkt hat keine Ausdehnung, dann reicht ein Meter.
  const pixelJeMeter = Math.min(breite / Math.max(maxX - minX, 1), hoehe / Math.max(maxY - minY, 1)) / RAND;
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, pixelJeMeter, breite, hoehe };
}

export const zuBild = ({ x, y, pixelJeMeter, breite, hoehe }: Ansicht, punkt: Punkt): Punkt =>
  ({ x: breite / 2 + (punkt.x - x) * pixelJeMeter, y: hoehe / 2 - (punkt.y - y) * pixelJeMeter });

export const zuPlan = ({ x, y, pixelJeMeter, breite, hoehe }: Ansicht, punkt: Punkt): Punkt =>
  ({ x: x + (punkt.x - breite / 2) / pixelJeMeter, y: y - (punkt.y - hoehe / 2) / pixelJeMeter });

/** Schiebt den Plan um Pixel nach rechts und unten. */
export const verschiebe = (ansicht: Ansicht, rechts: number, runter: number): Ansicht =>
  ({ ...ansicht, x: ansicht.x - rechts / ansicht.pixelJeMeter, y: ansicht.y + runter / ansicht.pixelJeMeter });

/** Zeigt denselben Ausschnitt, nachdem der Plan einen anderen Nullpunkt bekommen hat. Ohne Versatz liegt er amtlich. */
export const versetze = (ansicht: Ansicht, alt: Punkt = AMTLICH, neu: Punkt = AMTLICH): Ansicht =>
  ({ ...ansicht, x: ansicht.x + (alt.x - neu.x), y: ansicht.y + (alt.y - neu.y) });

/** Vergrößert um den Faktor. Der Planpunkt unter `anker` (Pixel) bleibt, wo er ist. */
export function zoome(ansicht: Ansicht, faktor: number, anker: Punkt, grenzen: { min: number; max: number }): Ansicht {
  const pixelJeMeter = Math.min(Math.max(ansicht.pixelJeMeter * faktor, grenzen.min), grenzen.max);
  const fest = zuPlan(ansicht, anker);
  const verschoben = zuPlan({ ...ansicht, pixelJeMeter }, anker);
  return { ...ansicht, pixelJeMeter, x: ansicht.x + fest.x - verschoben.x, y: ansicht.y + fest.y - verschoben.y };
}

/** Stellt einen Ort in die Mitte und zeigt mindestens so viele Meter um ihn herum. */
export function springeZu(ansicht: Ansicht, { minX, minY, maxX, maxY }: Bereich, meter: number): Ansicht {
  // Große Gebäude nehmen höchstens zwei Drittel des Bildes ein.
  const strecke = Math.max(meter, 1.5 * (maxX - minX), 1.5 * (maxY - minY));
  return { ...ansicht, x: (minX + maxX) / 2, y: (minY + maxY) / 2, pixelJeMeter: Math.min(ansicht.breite, ansicht.hoehe) / strecke };
}

/** Folgt zwei Fingern: Was unter ihrer Mitte liegt, bleibt dort, ihr Abstand bestimmt die Vergrößerung. */
export function greife(ansicht: Ansicht, vorher: [Punkt, Punkt], nachher: [Punkt, Punkt], grenzen: { min: number; max: number }): Ansicht {
  const mitte = ([a, b]: [Punkt, Punkt]): Punkt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  // Liegen die Finger aufeinander, zählt ein Pixel, sonst würde der Faktor null oder unendlich.
  const weite = ([a, b]: [Punkt, Punkt]): number => Math.max(abstand(a, b), 1);
  const [alt, neu] = [mitte(vorher), mitte(nachher)];
  return zoome(verschiebe(ansicht, neu.x - alt.x, neu.y - alt.y), weite(nachher) / weite(vorher), neu, grenzen);
}

/** Rechteck zwischen zwei gegenüberliegenden Ecken. */
export const spanneAuf = (a: Punkt, b: Punkt): Bereich =>
  ({ minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) });

export function sichtbar(ansicht: Ansicht): Bereich {
  const obenLinks = zuPlan(ansicht, { x: 0, y: 0 });
  const untenRechts = zuPlan(ansicht, { x: ansicht.breite, y: ansicht.hoehe });
  return { minX: obenLinks.x, minY: untenRechts.y, maxX: untenRechts.x, maxY: obenLinks.y };
}

/**
 * Bogen einer Ecke bis zur nächsten als kubische Kurven: je zwei Stützpunkte und das Ende.
 * Sehr flache Bögen haben weit entfernte Mittelpunkte, mit denen Kreisbögen im Browser ungenau würden.
 */
export function alsKurven(von: Ecke, bis: Punkt): [Punkt, Punkt, Punkt][] {
  const { bulge } = von;
  const winkel = 4 * Math.atan(bulge);
  // Bis zu einem Viertelkreis weicht eine Kurve um weniger als ein Tausendstel des Radius ab.
  const anzahl = Math.max(1, Math.ceil(Math.abs(winkel) / (Math.PI / 2) - 1e-9));
  const schritt = winkel / anzahl;
  const griff = (4 / 3) * Math.tan(schritt / 4);
  const seitlich = (1 - bulge ** 2) / (4 * bulge);
  const mitte = {
    x: (von.x + bis.x) / 2 - (bis.y - von.y) * seitlich,
    y: (von.y + bis.y) / 2 + (bis.x - von.x) * seitlich,
  };
  const kurven: [Punkt, Punkt, Punkt][] = [];
  let a: Punkt = von;
  for (let i = 1; i <= anzahl; i++) {
    const [dx, dy] = [von.x - mitte.x, von.y - mitte.y];
    const [cos, sin] = [Math.cos(schritt * i), Math.sin(schritt * i)];
    const b = i === anzahl
      ? { x: bis.x, y: bis.y }
      : { x: mitte.x + dx * cos - dy * sin, y: mitte.y + dx * sin + dy * cos };
    kurven.push([
      { x: a.x - (a.y - mitte.y) * griff, y: a.y + (a.x - mitte.x) * griff },
      { x: b.x + (b.y - mitte.y) * griff, y: b.y - (b.x - mitte.x) * griff },
      b,
    ]);
    a = b;
  }
  return kurven;
}
