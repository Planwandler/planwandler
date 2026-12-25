import { kantenVon, liegtInnen, type Bereich, type Kante, type Punkt, type Zug } from '../nas/geometrie.ts';
import { abstandZurKante } from './geschosse.ts';
import { istNotiz, type Ebene, type Fuellung, type Kreis, type Linienzug, type Notizebene, type Plan, type PlanText, type Zugehoerig } from './modell.ts';

/** So weit dürfen Gebäudeteile neben dem Umriss ihres Gebäudes liegen, in Metern. */
const TOLERANZ = 0.01;

/** Notizen lassen sich nicht ausblenden, sonst gingen die amtliche Lage oder die Quelle verloren. */
export type Wahlebene = Exclude<Ebene, Notizebene>;

/** Alle Ebenen, auf denen etwas liegt, in der Reihenfolge des Zeichnens. */
export const ebenenVon = ({ fuellungen, linien, kreise, texte }: Plan): Ebene[] =>
  [...new Set([...fuellungen, ...linien, ...kreise, ...texte].map(({ ebene }) => ebene))];

export const filtere = (plan: Plan, bleibt: (element: Fuellung | Linienzug | Kreis | PlanText) => boolean): Plan => ({
  ...plan,
  fuellungen: plan.fuellungen.filter(bleibt),
  linien: plan.linien.filter(bleibt),
  kreise: plan.kreise.filter(bleibt),
  texte: plan.texte.filter(bleibt),
});

/** Plan ohne die genannten Ebenen. */
export function blendeAus(plan: Plan, ebenen: Wahlebene[]): Plan {
  const weg = new Set<Ebene>(ebenen);
  const bleibt = ({ ebene }: { ebene: Ebene }): boolean => !weg.has(ebene);
  return filtere(plan, bleibt);
}

/** Elemente ohne Gruppe stehen für sich selbst. */
export const einheit = (element: Zugehoerig): unknown => element.gruppe ?? element;

export function gruppiereLinien(linien: Linienzug[]): Map<unknown, Linienzug[]> {
  const zuege = new Map<unknown, Linienzug[]>();
  for (const linie of linien) {
    const gruppe = zuege.get(einheit(linie));
    if (gruppe) gruppe.push(linie);
    else zuege.set(einheit(linie), [linie]);
  }
  return zuege;
}

/**
 * Plan mit allem, was das Rechteck berührt. Flächen und Linien bleiben ganz, Texte zählen nach ihrer Position.
 * Nummern kommen außerdem mit ihrem Flurstück oder Gebäude mit. Notizen bleiben immer.
 */
export function schneideZu(plan: Plan, bereich: Bereich): Plan {
  const drin = new Set<unknown>();

  // Umriss und Löcher müssen zusammen geprüft werden, sonst zählte auch ein Loch als Fläche.
  const zuege = gruppiereLinien(plan.linien);
  for (const [gruppe, teile] of zuege) if (beruehrt(bereich, teile)) drin.add(gruppe);
  for (const fuellung of plan.fuellungen) {
    if (beruehrt(bereich, fuellung.ringe.map((ecken) => ({ ecken, geschlossen: true })))) drin.add(einheit(fuellung));
  }
  for (const kreis of plan.kreise) if (abstandZum(bereich, kreis) <= kreis.radius) drin.add(einheit(kreis));
  for (const text of plan.texte) if (istNotiz(text) || abstandZum(bereich, text) === 0) drin.add(einheit(text));
  ergaenzeGebaeudeteile(zuege, drin);

  const bleibt = (element: Zugehoerig): boolean =>
    drin.has(einheit(element)) || (element.traeger?.some((gruppe) => drin.has(gruppe)) ?? false);
  return filtere(plan, bleibt);
}

/** Gebäudeteile nennen ihr Gebäude nicht. Zu einem Gebäude, das ganz bleibt, gehören die in seinem Umriss. */
export function ergaenzeGebaeudeteile(zuege: Map<unknown, Linienzug[]>, drin: Set<unknown>): void {
  const gebaeude = [...zuege]
    .filter(([gruppe, [erster]]) => erster!.ebene === 'GEBAEUDE' && drin.has(gruppe))
    .map(([, teile]) => teile.flatMap(kantenVon));
  for (const [gruppe, teile] of zuege) {
    if (teile[0]!.ebene !== 'GEBAEUDETEIL' || drin.has(gruppe)) continue;
    const ecken = teile.flatMap((teil) => teil.ecken);
    const gehoertZu = (kanten: Kante[]): boolean => ecken.every((ecke) =>
      liegtInnen(ecke, kanten) || kanten.some(([a, b]) => abstandZurKante(ecke, a, b) <= TOLERANZ));
    if (gebaeude.some(gehoertZu)) drin.add(gruppe);
  }
}

/** Läuft eine Linie durch das Rechteck, oder liegt es ganz in der Fläche? */
function beruehrt(bereich: Bereich, zuege: Zug[]): boolean {
  const flaechenkanten: Kante[] = [];
  for (const zug of zuege) {
    const kanten = kantenVon(zug);
    if (kanten.some((kante) => kreuzt(bereich, kante))) return true;
    if (zug.geschlossen) for (const kante of kanten) flaechenkanten.push(kante);
  }
  return liegtInnen({ x: bereich.minX, y: bereich.minY }, flaechenkanten);
}

/** Schneidet die Strecke an den vier Seiten ab. Bleibt etwas übrig, berührt sie das Rechteck. */
function kreuzt({ minX, minY, maxX, maxY }: Bereich, [a, b]: Kante): boolean {
  let [von, bis] = [0, 1];
  for (const [start, weg, min, max] of [[a.x, b.x - a.x, minX, maxX], [a.y, b.y - a.y, minY, maxY]] as const) {
    if (weg === 0) {
      if (start < min || start > max) return false;
      continue;
    }
    const [s, t] = [(min - start) / weg, (max - start) / weg];
    von = Math.max(von, Math.min(s, t));
    bis = Math.min(bis, Math.max(s, t));
  }
  return von <= bis;
}

/** 0, wenn der Punkt im Rechteck liegt. */
const abstandZum = ({ minX, minY, maxX, maxY }: Bereich, { x, y }: Punkt): number =>
  Math.hypot(Math.max(minX - x, 0, x - maxX), Math.max(minY - y, 0, y - maxY));
