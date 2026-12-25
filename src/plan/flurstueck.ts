import { abstand, kantenVon, liegtInnen, type Kante, type Punkt, type Zug } from '../nas/geometrie.ts';
import { einheit, ergaenzeGebaeudeteile, filtere, gruppiereLinien } from './auswahl.ts';
import { abstandZurKante } from './geschosse.ts';
import { ausdehnung } from './helfer.ts';
import { istNotiz, type Linienzug, type Plan } from './modell.ts';

/**
 * So viel muss auf dem Flurstück liegen, damit es dazugehört. Ein Gebäude auf mehreren Flurstücken zählt bei jedem,
 * ein überstehendes Nachbarhaus nicht. Alles andere gehört dorthin, wo mindestens die Hälfte liegt.
 */
const MINDESTANTEIL = { gebaeude: 0.1, sonst: 0.5 };
/** Mauern und Grenzpunkte sitzen genau auf der Grenze. Dieser Abstand in Metern gleicht Ungenauigkeiten aus. */
const TOLERANZ = 0.05;
/** So viele Stellen werden je Richtung in einer Fläche und je Linie geprüft. */
const PROBEN = 25;

const istGrenzeVon = (id: string) => ({ ebene, gruppe }: Linienzug): boolean => ebene === 'GRENZE' && gruppe === id;

/** Kennung des Flurstücks an dieser Stelle. */
export function flurstueckAn(linien: Linienzug[], ort: Punkt): string | undefined {
  const flurstuecke = gruppiereLinien(linien.filter(({ ebene }) => ebene === 'GRENZE'));
  for (const teile of flurstuecke.values()) if (liegtInnen(ort, teile.flatMap(kantenVon))) return teile[0]!.gruppe;
  return undefined;
}

/** Rechteck um ein Flurstück. */
export const umrissVon = (plan: Plan, id: string) =>
  ausdehnung(plan.linien.filter(istGrenzeVon(id)).map((linie) => ({ ecken: kantenVon(linie).map(([punkt]) => ({ ...punkt, bulge: 0 })) })));

/** Plan mit einem einzelnen Flurstück und allem, was darauf liegt. Die Notiz zum Nullpunkt bleibt immer. */
export function nurFlurstueck(plan: Plan, id: string): Plan {
  const grenze = plan.linien.filter(istGrenzeVon(id)).flatMap(kantenVon);
  const umriss = umrissVon(plan, id);
  const nahe = ({ x, y }: Punkt): boolean =>
    x >= umriss.minX - TOLERANZ && x <= umriss.maxX + TOLERANZ && y >= umriss.minY - TOLERANZ && y <= umriss.maxY + TOLERANZ;
  const liegtDrauf = (ort: Punkt): boolean => nahe(ort) && liegtInnen(ort, grenze);
  const liegtDraufOderAmRand = (ort: Punkt): boolean =>
    nahe(ort) && (liegtInnen(ort, grenze) || grenze.some(([a, b]) => abstandZurKante(ort, a, b) <= TOLERANZ));

  /** Bei Flächen zählt der Rand nicht, sonst gehörte das Nachbarhaus auf der Grenze dazu. */
  const gehoertDazu = (zuege: Zug[], mindestanteil: number): boolean => {
    const { minX, minY, maxX, maxY } = ausdehnung(zuege);
    if (maxX < umriss.minX - TOLERANZ || minX > umriss.maxX + TOLERANZ || maxY < umriss.minY - TOLERANZ || minY > umriss.maxY + TOLERANZ) return false;
    const umringe = zuege.filter(({ geschlossen }) => geschlossen);
    const stellen = umringe.length > 0 ? stellenInFlaeche(umringe.flatMap(kantenVon)) : stellenAufLinien(zuege.flatMap(kantenVon));
    const treffer = stellen.filter(umringe.length > 0 ? liegtDrauf : liegtDraufOderAmRand).length;
    return treffer > 0 && treffer >= mindestanteil * stellen.length;
  };

  const drin = new Set<unknown>([id]);
  const zuege = gruppiereLinien(plan.linien);
  for (const [gruppe, teile] of zuege) {
    const { ebene, traeger } = teile[0]!;
    if (ebene === 'GRENZE' || ebene === 'GEBAEUDETEIL' || traeger) continue;
    if (gehoertDazu(teile, ebene === 'GEBAEUDE' ? MINDESTANTEIL.gebaeude : MINDESTANTEIL.sonst)) drin.add(gruppe);
  }
  for (const kreis of plan.kreise) if (liegtDraufOderAmRand(kreis)) drin.add(einheit(kreis));
  for (const text of plan.texte) if (istNotiz(text) || (!text.traeger && liegtDrauf(text))) drin.add(einheit(text));
  ergaenzeGebaeudeteile(zuege, drin);

  // Was einen Träger hat, richtet sich nur nach ihm. Sonst bliebe die Nummer eines Nachbarn stehen, die hier nur Platz fand.
  return filtere(plan, (element) => (element.traeger ? element.traeger.some((traeger) => drin.has(traeger)) : drin.has(einheit(element))));
}

function stellenInFlaeche(kanten: Kante[]): Punkt[] {
  const { minX, minY, maxX, maxY } = ausdehnung([{ ecken: kanten.map(([punkt]) => ({ ...punkt, bulge: 0 })) }]);
  const stellen: Punkt[] = [];
  for (let i = 0; i < PROBEN; i++) {
    for (let j = 0; j < PROBEN; j++) {
      const ort = { x: minX + ((maxX - minX) * (i + 0.5)) / PROBEN, y: minY + ((maxY - minY) * (j + 0.5)) / PROBEN };
      if (liegtInnen(ort, kanten)) stellen.push(ort);
    }
  }
  return stellen;
}

/** Stellen in gleichmäßigem Abstand, damit lange Stücke mehr zählen als kurze. */
function stellenAufLinien(kanten: Kante[]): Punkt[] {
  const schritt = kanten.reduce((summe, [a, b]) => summe + abstand(a, b), 0) / PROBEN;
  return kanten.flatMap(([a, b]) => {
    const anzahl = Math.max(1, Math.round(abstand(a, b) / schritt));
    return Array.from({ length: anzahl }, (_, i) => {
      const t = (i + 0.5) / anzahl;
      return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
    });
  });
}
