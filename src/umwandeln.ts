import { schreibeDxf } from './dxf/schreiber.ts';
import type { Bereich, Punkt } from './nas/geometrie.ts';
import type { NasErgebnis } from './nas/leser.ts';
import { findeAdressen, type Adresse } from './plan/adressen.ts';
import { erstellePlan, type PlanOptionen } from './plan/aufloesen.ts';
import { blendeAus, ebenenVon, schneideZu, type Wahlebene } from './plan/auswahl.ts';
import { nurFlurstueck, umrissVon } from './plan/flurstueck.ts';
import { ausdehnung } from './plan/helfer.ts';
import { istNotiz, type Ebene, type Linienzug, type Plan } from './plan/modell.ts';
import { nenneQuelle, rueckeNotizen, setzeNullpunkt } from './plan/nullpunkt.ts';
import { fasseZusammen } from './plan/zusammenfassung.ts';

/**
 * Ein Rechteck nimmt alles mit, was es berührt, und gilt immer in amtlicher Lage, auch bei verschobenem Nullpunkt.
 * Ein Flurstück ist durch seine Kennung bestimmt und bringt nur mit, was darauf liegt.
 */
export type Ausschnitt = Bereich | { flurstueck: string };

export interface Einstellungen extends PlanOptionen {
  /** Plan in die Nähe von 0/0 verschieben. */
  nullpunkt?: boolean | undefined;
  /** Diese Ebenen fehlen in Plan und DXF. */
  ausgeblendet?: Wahlebene[] | undefined;
  /** Beschränkt Plan und DXF auf einen Teil. */
  ausschnitt?: Ausschnitt | undefined;
}

export interface Umwandlung {
  plan: Plan;
  /** Der ganze Plan ohne die ausgeblendeten Ebenen. Nur mit Ausschnitt, damit sich dieser einordnen lässt. */
  umgebung: Plan | undefined;
  dxf: string;
  /** Grenzen aller Flurstücke, auch die ausgeblendeten, um eines davon auszuwählen. */
  flurstuecke: Linienzug[];
  /** Alle Hausnummern der Datei, immer in amtlicher Lage. */
  adressen: Adresse[];
  /** Alle Ebenen, zu denen die Datei etwas enthält, auch die ausgeblendeten. */
  ebenen: Ebene[];
  /** Rechteck um alle Linien, auch die ausgeblendeten. */
  ausdehnung: Bereich;
  /** Fehlt, wenn der Plan an seiner amtlichen Lage liegt. */
  versatz: Punkt | undefined;
  /** Was gelesen und gezeichnet wurde, eine Zeile je Angabe. */
  zusammenfassung: string[];
}

/** Erzeugt aus gelesenen NAS-Daten den Plan. */
export const wandleUm = (nas: NasErgebnis, einstellungen: Einstellungen): Umwandlung => umwandler(nas)(einstellungen);

/**
 * Wandelt dieselben Daten wiederholt mit anderen Einstellungen um. Den Plan aufzubauen dauert am längsten,
 * deshalb bleibt er erhalten, solange sich nur Ausschnitt, Ebenen oder Nullpunkt ändern. `quelle` steht danach unter jedem Plan.
 */
export function umwandler(nas: NasErgebnis, quelle?: string): (einstellungen: Einstellungen) => Umwandlung {
  const adressen = findeAdressen(nas.objekte);
  let zuletzt: { massstab: number; fuellung: boolean; plan: Plan } | undefined;
  return ({ massstab, fuellung = false, ...auswahl }) => {
    if (zuletzt?.massstab !== massstab || zuletzt.fuellung !== fuellung) {
      const plan = erstellePlan(nas.objekte, { massstab, fuellung });
      zuletzt = { massstab, fuellung, plan: quelle ? nenneQuelle(plan, massstab, quelle) : plan };
    }
    return { ...stelleZusammen(nas, zuletzt.plan, massstab, auswahl), adressen };
  };
}

/** Verändert `amtlich` nicht, denn der Plan wird wiederverwendet. */
function stelleZusammen(
  nas: NasErgebnis, amtlich: Plan, massstab: number, { nullpunkt = false, ausgeblendet = [], ausschnitt }: Omit<Einstellungen, keyof PlanOptionen>,
): Omit<Umwandlung, 'adressen'> {
  const { plan: ganz, versatz } = nullpunkt
    ? setzeNullpunkt(amtlich, massstab, nas.koordinatensystem)
    : { plan: amtlich, versatz: undefined };
  // Erst jetzt, damit Nullpunkt und Ausdehnung nicht davon abhängen, was gerade sichtbar ist.
  const grenzen = ausdehnung(ganz.linien);
  const teil = ausschnitt && schneideAus(ganz, ausschnitt, versatz);
  // Vor dem Ausblenden, sonst fehlten Nummern, deren Flurstück oder Gebäude gerade nicht sichtbar ist.
  const plan = blendeAus(rueckeNotizen(teil?.plan ?? ganz, teil?.bereich ?? grenzen), ausgeblendet);
  const notizen = plan.texte.filter(istNotiz).map(({ y }) => y);
  const startansicht = teil ? { ...teil.bereich, minY: Math.min(teil.bereich.minY, ...notizen) } : grenzen;
  const uebrige = { ...ganz, texte: ganz.texte.filter((text) => !istNotiz(text)) };
  return {
    plan, umgebung: teil && blendeAus(uebrige, ausgeblendet), dxf: schreibeDxf(plan, startansicht),
    flurstuecke: ganz.linien.filter(({ ebene }) => ebene === 'GRENZE'), ebenen: ebenenVon(ganz), ausdehnung: grenzen, versatz,
    zusammenfassung: fasseZusammen(nas, ganz, { massstab, versatz }),
  };
}

/** Liefert den Teil des Plans und das Rechteck, auf das er sich bezieht, beides in der Lage des Plans. */
function schneideAus(plan: Plan, ausschnitt: Ausschnitt, versatz: Punkt | undefined): { plan: Plan; bereich: Bereich } {
  if ('flurstueck' in ausschnitt) return { plan: nurFlurstueck(plan, ausschnitt.flurstueck), bereich: umrissVon(plan, ausschnitt.flurstueck) };
  const bereich = verschiebe(ausschnitt, versatz);
  return { plan: schneideZu(plan, bereich), bereich };
}

const verschiebe = ({ minX, minY, maxX, maxY }: Bereich, { x, y }: Punkt = { x: 0, y: 0 }): Bereich =>
  ({ minX: minX - x, minY: minY - y, maxX: maxX - x, maxY: maxY - y });
