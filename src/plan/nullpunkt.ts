import type { Bereich, Punkt } from '../nas/geometrie.ts';
import { ausdehnung } from './helfer.ts';
import { istNotiz, type Notizebene, type Plan, type PlanText } from './modell.ts';

/** Volle hundert Meter lassen sich leicht merken und von Hand zurückrechnen. */
const SCHRITT = 100;
/** Schrifthöhe auf dem Papier. Die Quelle muss lesbar sein, soll aber nicht auffallen. */
const PAPIER_MM: Record<Notizebene, number> = { NULLPUNKT: 2.5, QUELLE: 1.2 };

/** Text unter dem Bereich mit etwas Abstand. Die Quelle steht rechts in der Ecke. */
const schreibe = (ebene: Notizebene, inhalt: string, { minX, minY, maxX }: Bereich, massstab: number): PlanText => {
  const hoehe = (PAPIER_MM[ebene] * massstab) / 1000;
  const horizontal = ebene === 'QUELLE' ? 'rechts' : 'links';
  return { ebene, inhalt, x: horizontal === 'rechts' ? maxX : minX, y: minY - 3 * hoehe, hoehe, drehung: 0, horizontal, vertikal: 'basis' };
};

/** Schreibt unter den Plan, woher die Daten sind. Die Länder verlangen das bei jeder Weitergabe. */
export const nenneQuelle = (plan: Plan, massstab: number, quelle: string): Plan =>
  ({ ...plan, texte: [...plan.texte, ...quelle.split('\n').map((zeile) => schreibe('QUELLE', zeile, ausdehnung(plan.linien), massstab))] });

/**
 * Verschiebt den Plan in die Nähe von 0/0, weil manche Programme mit großen Koordinaten ungenau zeichnen.
 * Der Versatz steht danach als Text unter dem Plan, damit die amtliche Lage nicht verloren geht.
 */
export function setzeNullpunkt(
  plan: Plan, massstab: number, koordinatensystem: string | undefined,
): { plan: Plan; versatz: Punkt } {
  const grenzen = ausdehnung(plan.linien);
  const { minX, minY } = grenzen;
  const versatz = { x: Math.floor(minX / SCHRITT) * SCHRITT, y: Math.floor(minY / SCHRITT) * SCHRITT };
  const verschiebe = <T extends Punkt>(punkt: T): T => ({ ...punkt, x: punkt.x - versatz.x, y: punkt.y - versatz.y });
  const system = koordinatensystem ? ` (${koordinatensystem})` : '';
  return {
    versatz,
    plan: {
      ...plan,
      fuellungen: plan.fuellungen.map((fuellung) => ({ ...fuellung, ringe: fuellung.ringe.map((ring) => ring.map(verschiebe)) })),
      linien: plan.linien.map((linie) => ({ ...linie, ecken: linie.ecken.map(verschiebe) })),
      kreise: plan.kreise.map(verschiebe),
      texte: [...plan.texte, schreibe('NULLPUNKT', `Nullpunkt = Ost ${versatz.x} m, Nord ${versatz.y} m${system}`, grenzen, massstab)].map(verschiebe),
    },
  };
}

/** Ordnet die Notizen untereinander unter dem Bereich an. Am Rand des ganzen Plans fände sie bei einem Ausschnitt niemand. */
export function rueckeNotizen(plan: Plan, { minX, minY, maxX }: Bereich): Plan {
  let unten = minY;
  return {
    ...plan,
    texte: plan.texte.map((text) => {
      if (!istNotiz(text)) return text;
      unten -= (unten === minY ? 3 : 2) * text.hoehe;
      return { ...text, x: text.horizontal === 'rechts' ? maxX : minX, y: unten };
    }),
  };
}
