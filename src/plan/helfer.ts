import type { Bereich } from '../nas/geometrie.ts';
import type { NasObjekt, Objektart } from '../nas/leser.ts';
import type { Ebene, Linienzug, Plan } from './modell.ts';

export const nachKennung = (objekte: NasObjekt[], typ: Objektart): Map<string, NasObjekt> =>
  new Map(objekte.filter((o) => o.typ === typ).map((o) => [o.id, o]));

/** Ergänzt einen Hinweis mit passender Ein- oder Mehrzahl, sofern es etwas zu melden gibt. */
export function melde(plan: Plan, anzahl: number, einzahl: string, mehrzahl: string, rest: string): void {
  if (anzahl > 0) plan.hinweise.push(`${anzahl} ${anzahl === 1 ? einzahl : mehrzahl} ${rest}`);
}

/** Außenringe und Löcher als geschlossene Linien. Alle Flächen eines Objekts bilden eine Gruppe. */
export const umringe = (flaechen: NasObjekt['flaechen'], ebene: Ebene, gruppe: string): Linienzug[] =>
  flaechen
    .flatMap(({ aussen, innen }) => [aussen, ...innen])
    .map((ecken) => ({ ebene, gruppe, ecken, geschlossen: true }));

/** Kleinstes Rechteck um alle Linien. */
export function ausdehnung(linien: Pick<Linienzug, 'ecken'>[]): Bereich {
  const a = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const { ecken } of linien) {
    for (const { x, y } of ecken) {
      a.minX = Math.min(a.minX, x);
      a.minY = Math.min(a.minY, y);
      a.maxX = Math.max(a.maxX, x);
      a.maxY = Math.max(a.maxY, y);
    }
  }
  return a;
}

const lageschluessel = ({ felder: { land, regierungsbezirk, kreis, gemeinde, lage } }: NasObjekt): string =>
  [land, regierungsbezirk, kreis, gemeinde, lage].join('/');

/** Liefert zu einer Lagebezeichnung den Namen, entweder aus dem Klartext oder aus dem Straßenkatalog. */
export function lagenamen(objekte: NasObjekt[]): (lage: NasObjekt) => string | undefined {
  const katalog = new Map(objekte
    .filter((o) => o.typ === 'AX_LagebezeichnungKatalogeintrag')
    .map((o) => [lageschluessel(o), o.felder.bezeichnung]));
  return (lage) => lage.felder.unverschluesselt || katalog.get(lageschluessel(lage)) || undefined;
}
