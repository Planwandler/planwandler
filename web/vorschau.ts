/** Zeichnet den Plan auf einen Canvas, in derselben Reihenfolge und denselben Farben wie die DXF. */
import type { Bereich, Ecke, Punkt } from '../src/nas/geometrie.ts';
import type { Adresse } from '../src/plan/adressen.ts';
import { farbeVon } from '../src/plan/farben.ts';
import type { Fuellung, Kreis, Linienzug, Plan, PlanText } from '../src/plan/modell.ts';
import { alsKurven, sichtbar, zuBild, type Ansicht } from './ansicht.ts';

/** Die benutzten Teile von `Path2D`. */
interface Pfad {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  bezierCurveTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number): void;
  closePath(): void;
  addPath(pfad: Pfad, lage: { a: number; b: number; c: number; d: number; e: number; f: number }): void;
}
declare const Path2D: new () => Pfad;

/** Die benutzten Teile von `CanvasRenderingContext2D`, damit sich das Zeichnen ohne Browser testen lässt. */
export interface Stift {
  strokeStyle: unknown;
  fillStyle: unknown;
  lineWidth: number;
  lineJoin: string;
  font: string;
  textAlign: string;
  textBaseline: string;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  clearRect(x: number, y: number, breite: number, hoehe: number): void;
  fillRect(x: number, y: number, breite: number, hoehe: number): void;
  strokeRect(x: number, y: number, breite: number, hoehe: number): void;
  setLineDash(muster: number[]): void;
  beginPath(): void;
  arc(x: number, y: number, radius: number, anfang: number, ende: number): void;
  stroke(pfad?: Pfad): void;
  fill(pfad: Pfad, regel: 'evenodd'): void;
  fillText(text: string, x: number, y: number): void;
}

/** Element mit dem Rechteck, in dem es liegt. Was nicht im Ausschnitt liegt, wird übersprungen. */
type Umgrenzt<T> = T & { bereich: Bereich };

/**
 * Merkt sich den Pfad in Metern, sobald er zum ersten Mal gebraucht wird. Ihn für jedes Bild Ecke für Ecke
 * an den Browser zu übergeben, dauert beim Verschieben und Zoomen viel länger als das Zeichnen selbst.
 */
type Gezogen<T> = T & { pfad?: Pfad };

export interface Vorlage {
  fuellungen: Gezogen<Umgrenzt<Fuellung>>[];
  linien: Gezogen<Umgrenzt<Linienzug>>[];
  kreise: Umgrenzt<Kreis>[];
  texte: Umgrenzt<PlanText>[];
  /** Kleinste Schrift der Flurstücksnummern, denn ohne Nummern ergeben auch ihre Bruchstriche keinen Sinn. */
  nummernhoehe: number;
}

/** Grenzwerte in Pixeln, darunter ist nichts mehr zu erkennen. */
const KLEINSTE = { element: 0.5, text: 4, strich: 3 };

/** Liegt über der Umgebung, damit sich der Ausschnitt abhebt. */
const SCHLEIER = 'rgb(255 255 255 / 75%)';
/** Die Farbe kommt im Plan sonst nicht vor. Ab `erkennbar` Pixeln braucht ein Haus keine Nadel. */
const MARKE = { rand: '#c2185b', flaeche: 'rgb(194 24 91 / 30%)', erkennbar: 28 };
const RAHMEN = { farbe: '#0b5c7a', strich: [6, 4] };

const SCHRIFT = '100px Arial, "Liberation Sans", Helvetica, sans-serif';
/** Höhe der Großbuchstaben von Arial bei 100 Pixeln Schriftgröße. */
const VERSALHOEHE = 71.6;
/** Breitestes Zeichen von Arial im Verhältnis zur Höhe der Großbuchstaben, großzügig gerundet. */
const ZEICHENBREITE = 1.5;

const AUSRICHTUNG = { links: 'left', mitte: 'center', rechts: 'right' } as const;
const GRUNDLINIE = { basis: 0, mitte: VERSALHOEHE / 2, oben: VERSALHOEHE };

const umkreis = (x: number, y: number, radius: number): Bereich =>
  ({ minX: x - radius, minY: y - radius, maxX: x + radius, maxY: y + radius });

function umgrenze(ecken: Ecke[], zuschlag = 0): Bereich {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const erweitere = (x: number, y: number): void => {
    b.minX = Math.min(b.minX, x - zuschlag);
    b.minY = Math.min(b.minY, y - zuschlag);
    b.maxX = Math.max(b.maxX, x + zuschlag);
    b.maxY = Math.max(b.maxY, y + zuschlag);
  };
  ecken.forEach((ecke, i) => {
    erweitere(ecke.x, ecke.y);
    // Eine Kurve verlässt das Rechteck um ihre Stützpunkte nie.
    if (ecke.bulge !== 0) for (const kurve of alsKurven(ecke, ecken[(i + 1) % ecken.length]!)) for (const { x, y } of kurve) erweitere(x, y);
  });
  return b;
}

/** Beginnt bei 0/0 am `anfang`, denn der Browser rechnet in Pfaden zu ungenau für amtliche Koordinaten. */
function ziehe(ringe: Ecke[][], geschlossen: boolean, anfang: Punkt): Pfad {
  const pfad = new Path2D();
  const [dx, dy] = [anfang.x, anfang.y];
  for (const ecken of ringe) {
    ecken.forEach((ecke, i) => {
      if (i === 0) pfad.moveTo(ecke.x - dx, ecke.y - dy);
      const naechste = ecken[i + 1] ?? (geschlossen ? ecken[0] : undefined);
      if (!naechste) return;
      if (ecke.bulge === 0) {
        // Die letzte Gerade eines Rings zieht `closePath`.
        if (i + 1 < ecken.length) pfad.lineTo(naechste.x - dx, naechste.y - dy);
        return;
      }
      for (const [p, q, ende] of alsKurven(ecke, naechste)) pfad.bezierCurveTo(p.x - dx, p.y - dy, q.x - dx, q.y - dy, ende.x - dx, ende.y - dy);
    });
    if (geschlossen) pfad.closePath();
  }
  return pfad;
}

/** Berechnet einmal je Plan, was beim Zeichnen jedes Bildes gebraucht wird. */
export const bereiteVor = ({ fuellungen, linien, kreise, texte }: Plan): Vorlage => ({
  fuellungen: fuellungen.map((fuellung) => ({ ...fuellung, bereich: umgrenze(fuellung.ringe[0] ?? []) })),
  linien: linien.map((linie) => ({ ...linie, bereich: umgrenze(linie.ecken, (linie.breite ?? 0) / 2) })),
  kreise: kreise.map((kreis) => ({ ...kreis, bereich: umkreis(kreis.x, kreis.y, kreis.radius) })),
  texte: texte.map((text) => ({ ...text, bereich: umkreis(text.x, text.y, (text.inhalt.length * ZEICHENBREITE + 1) * text.hoehe) })),
  nummernhoehe: texte.reduce((h, text) => (text.ebene === 'FLURSTUECKSNUMMER' ? Math.min(h, text.hoehe) : h), Infinity),
});

/**
 * `pixeldichte` ist die Zahl der Bildpunkte je Pixel, auf scharfen Bildschirmen mehr als 1.
 * Eine `umgebung` erscheint blass unter dem Plan.
 */
export function zeichne(stift: Stift, vorlage: Vorlage, ansicht: Ansicht, pixeldichte: number, umgebung?: Vorlage): void {
  const { breite, hoehe } = ansicht;
  stift.setTransform(pixeldichte, 0, 0, pixeldichte, 0, 0);
  stift.clearRect(0, 0, breite, hoehe);
  if (umgebung) {
    zeichnePlan(stift, umgebung, ansicht, pixeldichte);
    stift.setTransform(pixeldichte, 0, 0, pixeldichte, 0, 0);
    stift.fillStyle = SCHLEIER;
    stift.fillRect(0, 0, breite, hoehe);
  }
  zeichnePlan(stift, vorlage, ansicht, pixeldichte);
}

/** Zeichnet das Rechteck des Ausschnitts über den Plan, auf hellem Grund, damit es auch auf Linien zu sehen ist. */
export function zeichneRahmen(stift: Stift, { minX, minY, maxX, maxY }: Bereich, ansicht: Ansicht, pixeldichte: number): void {
  const [a, b] = [zuBild(ansicht, { x: minX, y: maxY }), zuBild(ansicht, { x: maxX, y: minY })];
  stift.setTransform(pixeldichte, 0, 0, pixeldichte, 0, 0);
  for (const [farbe, breite, strich] of [['#ffffff', 4, []], [RAHMEN.farbe, 2, RAHMEN.strich]] as const) {
    stift.strokeStyle = farbe;
    stift.lineWidth = breite;
    stift.setLineDash([...strich]);
    stift.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
  }
}

export type Markierung = Pick<Adresse, 'ort' | 'umrisse'>;

/** Färbt das Haus ein. Ist es zu klein zum Erkennen oder unbekannt, zeigt eine Nadel auf die Stelle. */
export function zeichneMarke(stift: Stift, { ort: { minX, minY, maxX, maxY }, umrisse }: Markierung, ansicht: Ansicht, pixeldichte: number): void {
  stift.setTransform(pixeldichte, 0, 0, pixeldichte, 0, 0);
  stift.setLineDash([]);
  const male = (form: Pfad, { x: e, y: f }: Punkt, massstab: { a: number; d: number }, farbe: string): void => {
    const pfad = new Path2D();
    pfad.addPath(form, { ...massstab, b: 0, c: 0, e, f });
    // Der helle Rand hebt die Markierung von Linien und farbigen Flächen ab.
    for (const [rand, breite] of [['#ffffff', 7], [MARKE.rand, 3]] as const) {
      stift.strokeStyle = rand;
      stift.lineWidth = breite;
      stift.stroke(pfad);
    }
    stift.fillStyle = farbe;
    stift.fill(pfad, 'evenodd');
  };

  const anfang = umrisse[0]?.[0];
  const { pixelJeMeter } = ansicht;
  if (anfang) male(ziehe(umrisse, true, anfang), zuBild(ansicht, anfang), { a: pixelJeMeter, d: -pixelJeMeter }, MARKE.flaeche);
  if (anfang && Math.max(maxX - minX, maxY - minY) * pixelJeMeter >= MARKE.erkennbar) return;

  const spitze = zuBild(ansicht, { x: (minX + maxX) / 2, y: (minY + maxY) / 2 });
  const nadel = new Path2D();
  nadel.moveTo(0, 0);
  nadel.bezierCurveTo(-3, -9, -12, -14, -12, -24);
  nadel.bezierCurveTo(-12, -32, -6, -36, 0, -36);
  nadel.bezierCurveTo(6, -36, 12, -32, 12, -24);
  nadel.bezierCurveTo(12, -14, 3, -9, 0, 0);
  nadel.closePath();
  male(nadel, spitze, { a: 1, d: 1 }, MARKE.rand);
  stift.strokeStyle = '#ffffff';
  stift.lineWidth = 4;
  stift.beginPath();
  stift.arc(spitze.x, spitze.y - 24, 2, 0, 2 * Math.PI);
  stift.stroke();
}

function zeichnePlan(stift: Stift, { fuellungen, linien, kreise, texte, nummernhoehe }: Vorlage, ansicht: Ansicht, pixeldichte: number): void {
  const { pixelJeMeter } = ansicht;
  const fenster = sichtbar(ansicht);
  const mitFuellung = fuellungen.length > 0;
  const zuSehen = ({ bereich: b }: { bereich: Bereich }): boolean =>
    b.maxX >= fenster.minX && b.minX <= fenster.maxX && b.maxY >= fenster.minY && b.minY <= fenster.maxY
    && Math.max(b.maxX - b.minX, b.maxY - b.minY) * pixelJeMeter >= KLEINSTE.element;
  const lesbar = (schrifthoehe: number): boolean => schrifthoehe * pixelJeMeter >= KLEINSTE.text;

  /** Fügt ein Element an seiner Stelle auf dem Bildschirm hinzu. */
  const lege = (ziel: Pfad, element: { pfad?: Pfad }, ringe: Ecke[][], geschlossen: boolean): void => {
    const anfang = ringe[0]![0]!;
    element.pfad ??= ziehe(ringe, geschlossen, anfang);
    const { x: e, y: f } = zuBild(ansicht, anfang);
    ziel.addPath(element.pfad, { a: pixelJeMeter, b: 0, c: 0, d: -pixelJeMeter, e, f });
  };

  stift.lineJoin = 'round';
  stift.setLineDash([]);

  for (const fuellung of fuellungen) {
    if (!zuSehen(fuellung)) continue;
    stift.fillStyle = farbeVon(fuellung.ebene, mitFuellung).rgb;
    const flaeche = new Path2D();
    lege(flaeche, fuellung, fuellung.ringe, true);
    stift.fill(flaeche, 'evenodd');
  }

  // Gleich aussehende Linien, die aufeinander folgen, kommen in einem Zug aufs Bild. Das ist viel schneller als einzeln.
  let offen: Linienzug | undefined;
  let zug = new Path2D();
  for (const linie of linien) {
    if (!zuSehen(linie) || (linie.ebene === 'FLURSTUECKSNUMMER' && !lesbar(nummernhoehe))) continue;
    if (offen?.ebene !== linie.ebene || offen.breite !== linie.breite || offen.strichlaenge !== linie.strichlaenge) {
      if (offen) stift.stroke(zug);
      const strich = (linie.strichlaenge ?? 0) * pixelJeMeter;
      stift.strokeStyle = farbeVon(linie.ebene, mitFuellung).rgb;
      stift.lineWidth = Math.max((linie.breite ?? 0) * pixelJeMeter, 1);
      stift.setLineDash(strich >= KLEINSTE.strich ? [strich, strich / 2] : []);
      zug = new Path2D();
      offen = linie;
    }
    lege(zug, linie, [linie.ecken], linie.geschlossen);
  }
  if (offen) stift.stroke(zug);

  stift.lineWidth = 1;
  stift.setLineDash([]);
  for (const kreis of kreise) {
    if (!zuSehen(kreis)) continue;
    const { x, y } = zuBild(ansicht, kreis);
    stift.strokeStyle = farbeVon(kreis.ebene, mitFuellung).rgb;
    stift.beginPath();
    stift.arc(x, y, kreis.radius * pixelJeMeter, 0, 2 * Math.PI);
    stift.stroke();
  }

  stift.font = SCHRIFT;
  stift.textBaseline = 'alphabetic';
  for (const text of texte) {
    if (!lesbar(text.hoehe) || !zuSehen(text)) continue;
    const { x, y } = zuBild(ansicht, text);
    const groesse = (text.hoehe * pixelJeMeter * pixeldichte) / VERSALHOEHE;
    const [cos, sin] = [Math.cos(text.drehung) * groesse, Math.sin(text.drehung) * groesse];
    stift.setTransform(cos, -sin, sin, cos, x * pixeldichte, y * pixeldichte);
    stift.fillStyle = farbeVon(text.ebene, mitFuellung).rgb;
    stift.textAlign = AUSRICHTUNG[text.horizontal];
    stift.fillText(text.inhalt, 0, GRUNDLINIE[text.vertikal]);
  }
}
