import { abstand, begradige, type Punkt } from '../nas/geometrie.ts';
import type { NasObjekt } from '../nas/leser.ts';
import { melde, umringe } from './helfer.ts';
import type { Plan } from './modell.ts';
import { zeichneKnickzeichen } from './symbole.ts';

/** Größen auf dem gedruckten Plan in Millimetern. Damit liegen die Zeichen wie im amtlichen DXF. */
const PAPIER_MM = { beginn: 2.9, abstand: 3, versatz: 1.7 };

/**
 * Arten von Knicks (bewachsenen Wällen) und die Seite, auf der der Wall in Linienrichtung liegt: -1 rechts, 1 links.
 * 2001 bis 2003 fehlen in den eingesehenen Katalogen, ihre Bedeutung folgt aus dem amtlichen DXF.
 */
const KNICKS: Record<string, number> = { 2000: 0, 2001: -1, 2002: 1, 2003: 0 };

/** Zeichnet Wälle, Dämme und Deiche als Linie. Knicks bekommen Zeichen für den Bewuchs. */
export function zeichneWaelle(objekte: NasObjekt[], plan: Plan, meter: (mm: number) => number): void {
  for (const { id, typ, felder, flaechen, linien } of objekte) {
    if (typ !== 'AX_DammWallDeich') continue;
    plan.linien.push(...umringe(flaechen, 'WALL', id));
    const seite = KNICKS[felder.art ?? ''];
    for (const ecken of linien) {
      plan.linien.push({ ebene: 'WALL', gruppe: id, ecken, geschlossen: false });
      if (seite === undefined) continue;
      const achse = versetze(begradige(ecken), seite * meter(PAPIER_MM.versatz));
      stellen(achse, meter(PAPIER_MM.beginn), meter(PAPIER_MM.abstand)).forEach(({ punkt, richtung }, i) =>
        zeichneKnickzeichen(i % 2 === 0 ? 'strauch' : 'strich', punkt, richtung, plan, meter, id));
    }
  }
  const boeschungen = objekte.filter(({ typ }) => typ === 'AX_BoeschungKliff').length;
  melde(plan, boeschungen, 'Böschung', 'Böschungen', 'nicht gezeichnet');
}

/** Parallele Linie, bei positivem Maß links der Linienrichtung. */
function versetze(punkte: Punkt[], mass: number): Punkt[] {
  if (mass === 0 || punkte.length < 2) return punkte;
  const normale = (a: Punkt, b: Punkt): Punkt => ({ x: -(b.y - a.y) / abstand(a, b), y: (b.x - a.x) / abstand(a, b) });
  return punkte.map((p, i) => {
    const vorn = punkte[i + 1];
    const hinten = punkte[i - 1];
    const n = normale(hinten ?? p, hinten ? p : vorn!);
    const m = vorn ? normale(p, vorn) : n;
    // An sehr spitzen Ecken liefe der Schnittpunkt weit hinaus, deshalb die Untergrenze.
    const teiler = Math.max(1 + n.x * m.x + n.y * m.y, 0.25);
    return { x: p.x + (mass * (n.x + m.x)) / teiler, y: p.y + (mass * (n.y + m.y)) / teiler };
  });
}

/** Stellen in gleichmäßigem Abstand entlang der Linie mit der Richtung dort. */
function stellen(punkte: Punkt[], beginn: number, schritt: number): { punkt: Punkt; richtung: number }[] {
  const ergebnis = [];
  let naechste = beginn;
  let zurueckgelegt = 0;
  for (const [i, b] of punkte.entries()) {
    const a = punkte[i - 1];
    if (!a) continue;
    const laenge = abstand(a, b);
    for (; naechste <= zurueckgelegt + laenge; naechste += schritt) {
      const t = (naechste - zurueckgelegt) / laenge;
      ergebnis.push({
        punkt: { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) },
        richtung: Math.atan2(b.y - a.y, b.x - a.x),
      });
    }
    zurueckgelegt += laenge;
  }
  return ergebnis;
}
