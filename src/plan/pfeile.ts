import type { Ecke } from '../nas/geometrie.ts';
import type { NasObjekt } from '../nas/leser.ts';
import { nummerVon, ZIFFERNBREITE } from './beschriftung.ts';
import { nachKennung } from './helfer.ts';
import type { Plan, PlanText } from './modell.ts';

/** Länge der Pfeilspitze auf dem gedruckten Plan in Millimetern. */
const SPITZE_MM = 1.5;
/** Luft zwischen Schrift und Pfeil als Anteil der Schrifthöhe. Schließt auch die Lücke zwischen den Zeilen eines Bruchs. */
const LUFT = 0.35;

/**
 * Pfeile führen von der Beschriftung zur zu kleinen Fläche. Die Spitze liegt am ersten Punkt der Linie.
 * Erst nach den Texten aufrufen, denn manche Dateien lassen Pfeile mitten in der Nummer beginnen.
 */
export function zeichnePfeile(objekte: NasObjekt[], plan: Plan, meter: (mm: number) => number): void {
  const bodenschaetzung = nachKennung(objekte, 'AX_Bodenschaetzung');
  const laenge = meter(SPITZE_MM);
  for (const { id, typ, felder, linien, verweise } of objekte) {
    if (typ !== 'AP_LPO' || felder.art !== 'Pfeil') continue;
    const ziel = verweise.dientZurDarstellungVon?.[0] ?? '';
    const zumBoden = bodenschaetzung.has(ziel);
    const zugehoerig = zumBoden ? { gruppe: id } : nummerVon(ziel);
    const ebene = zumBoden ? 'BODENSCHAETZUNG' : 'ZUORDNUNGSPFEIL';
    const texte = plan.texte.filter((t) => t.ebene === (zumBoden ? 'BODENSCHAETZUNG' : 'FLURSTUECKSNUMMER'));
    for (const linie of linien) {
      const ecken = kuerze(linie, texte, 2 * laenge);
      const [spitze, naechste] = ecken as [Ecke, Ecke];
      const richtung = Math.atan2(naechste.y - spitze.y, naechste.x - spitze.x);
      const schenkel = (winkel: number): Ecke => ({
        x: spitze.x + laenge * Math.cos(richtung + winkel),
        y: spitze.y + laenge * Math.sin(richtung + winkel),
        bulge: 0,
      });
      plan.linien.push(
        { ebene, ...zugehoerig, ecken, geschlossen: false },
        { ebene, ...zugehoerig, ecken: [schenkel(0.3), { ...spitze, bulge: 0 }, schenkel(-0.3)], geschlossen: false },
      );
    }
  }
}

/** Nimmt vom Ende des Pfeils weg, was unter einem Text liegt. Bliebe zu wenig übrig, ändert sich nichts. */
function kuerze(linie: Ecke[], texte: PlanText[], mindestlaenge: number): Ecke[] {
  const ecken = [...linie];
  while (ecken.length > 1) {
    const ende = ecken.at(-1)!;
    const vorher = ecken.at(-2)!;
    if (vorher.bulge) break;
    // Zähler und Nenner überlappen sich, deshalb zählt der Text, der am weitesten reicht.
    const anteil = Math.max(0, ...texte.map((t) => anteilImText(ende, vorher, t)));
    if (anteil === 0) break;
    ecken.pop();
    if (anteil < 1) {
      ecken.push({ x: ende.x + anteil * (vorher.x - ende.x), y: ende.y + anteil * (vorher.y - ende.y), bulge: 0 });
      break;
    }
  }
  const rest = ecken.slice(1).reduce((summe, e, i) => summe + Math.hypot(e.x - ecken[i]!.x, e.y - ecken[i]!.y), 0);
  return rest < mindestlaenge ? linie : ecken;
}

/** Welcher Anteil der Strecke liegt vom Startpunkt an im Rechteck des Textes? 0, wenn sie außerhalb beginnt. */
function anteilImText(start: Ecke, ziel: Ecke, text: PlanText): number {
  const { hoehe, drehung } = text;
  const breite = text.inhalt.length * hoehe * ZIFFERNBREITE;
  const links = { links: 0, mitte: -breite / 2, rechts: -breite }[text.horizontal];
  const unten = { basis: 0, mitte: -hoehe / 2, oben: -hoehe }[text.vertikal];
  const luft = LUFT * hoehe;
  // Im gedrehten System des Textes stehen die Seiten des Rechtecks senkrecht und waagerecht.
  const imText = ({ x, y }: Ecke): [number, number] => [
    (x - text.x) * Math.cos(drehung) + (y - text.y) * Math.sin(drehung),
    (y - text.y) * Math.cos(drehung) - (x - text.x) * Math.sin(drehung),
  ];
  const [a, b] = [imText(start), imText(ziel)];
  const grenzen = [[links - luft, links + breite + luft], [unten - luft, unten + hoehe + luft]] as const;
  let anteil = 1;
  for (const achse of [0, 1] as const) {
    const [min, max] = grenzen[achse];
    const weg = b[achse] - a[achse];
    // Die Mitte eines Bruchs liegt genau auf der Grenze beider Zeilen, Rundungsfehler dürfen dort nicht entscheiden.
    if (a[achse] < min - 1e-6 || a[achse] > max + 1e-6) return 0;
    if (weg !== 0) anteil = Math.min(anteil, Math.max(0, ((weg > 0 ? max : min) - a[achse]) / weg));
  }
  return anteil;
}
