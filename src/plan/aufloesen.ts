import { NUTZUNGSARTEN, type NasObjekt } from '../nas/leser.ts';
import { zeichneBauwerke, zeichneVerwaltungsgrenzen } from './bauwerke.ts';
import { beschrifte } from './beschriftung.ts';
import { beschrifteBodenschaetzung, zeichneBodenschaetzung } from './bodenschaetzung.ts';
import { fuelleFlaechen } from './fuellungen.ts';
import { beschrifteGeschosse } from './geschosse.ts';
import { melde, nachKennung, umringe } from './helfer.ts';
import type { Plan, PlanText } from './modell.ts';
import { waehleTexte } from './kartenmodell.ts';
import { zeichnePfeile } from './pfeile.ts';
import { zeichneSymbole } from './symbole.ts';
import { zeichneWaelle } from './waelle.ts';

export interface PlanOptionen {
  /** Maßstabszahl des gedruckten Plans, 500 steht für 1:500. */
  massstab: number;
  /** Gebäude und Nutzungsflächen einfarbig füllen. */
  fuellung?: boolean | undefined;
}

/** Größen auf dem gedruckten Plan in Millimetern. */
const PAPIER_MM = { radiusMitMarke: 0.5, radiusOhneMarke: 0.25 };

/** Grenzpunkte, an denen keine eigene Marke sitzt. Die Auswahl entspricht dem amtlichen DXF, 9600 ist ausgesetzt. */
const OHNE_MARKE = ['1700', '1710', '9500', '9600'];

/** Verknüpft die gelesenen Objekte zum fertigen Lageplan. */
export function erstellePlan(alle: NasObjekt[], { massstab, fuellung = false }: PlanOptionen): Plan {
  const objekte = waehleTexte(alle, massstab);
  const plan: Plan = { fuellungen: [], linien: [], kreise: [], texte: [], hinweise: [] };
  const meter = (mm: number): number => (mm * massstab) / 1000;

  if (fuellung) fuelleFlaechen(objekte, plan);
  // Die Nutzung liegt zuunterst, damit Grenzen und Gebäude sichtbar bleiben.
  for (const { id, typ, flaechen } of objekte) {
    if ((NUTZUNGSARTEN as readonly string[]).includes(typ)) plan.linien.push(...umringe(flaechen, 'NUTZUNG_UMRISS', id));
  }
  zeichneBodenschaetzung(objekte, plan, meter);
  zeichneWaelle(objekte, plan, meter);
  zeichneBauwerke(objekte, plan, meter);
  for (const { id, typ, flaechen } of objekte) {
    if (typ === 'AX_Flurstueck') plan.linien.push(...umringe(flaechen, 'GRENZE', id));
  }
  zeichneVerwaltungsgrenzen(objekte, plan, meter);
  for (const { id, typ, flaechen, linien } of objekte) {
    if (typ === 'AX_Bauteil') plan.linien.push(...umringe(flaechen, 'GEBAEUDETEIL', id));
    if (typ === 'AX_BesondereGebaeudelinie') {
      plan.linien.push(...linien.map((ecken) => ({ ebene: 'GEBAEUDETEIL', ecken, geschlossen: false }) as const));
    }
    if (typ === 'AX_Gebaeude') plan.linien.push(...umringe(flaechen, 'GEBAEUDE', id));
  }
  zeichneGrenzpunkte(objekte, plan, meter);
  zeichneSymbole(objekte, plan, meter);
  beschrifte(objekte, plan, massstab);
  beschrifteBodenschaetzung(objekte, plan, meter);
  plan.texte = ohneDoppelte(plan.texte);
  zeichnePfeile(objekte, plan, meter);
  beschrifteGeschosse(objekte, plan, massstab);
  return plan;
}

/** Die Koordinate eines Grenzpunkts steht in einem eigenen Punktort, der auf ihn verweist. */
function zeichneGrenzpunkte(objekte: NasObjekt[], plan: Plan, meter: (mm: number) => number): void {
  const grenzpunkte = nachKennung(objekte, 'AX_Grenzpunkt');
  const mitOrt = new Set<string>();
  for (const { typ, felder, verweise, punkte } of objekte) {
    if (!typ.startsWith('AX_Punktort')) continue;
    const kennung = verweise.istTeilVon?.[0] ?? '';
    const grenzpunkt = grenzpunkte.get(kennung);
    const punkt = punkte[0];
    if (!grenzpunkt || !punkt) continue;
    mitOrt.add(kennung);
    if (felder.kartendarstellung === 'false') continue;
    const ohneMarke = OHNE_MARKE.includes(grenzpunkt.felder.abmarkung_Marke ?? '');
    plan.kreise.push({
      ebene: 'GRENZPUNKT', x: punkt.x, y: punkt.y,
      radius: meter(ohneMarke ? PAPIER_MM.radiusOhneMarke : PAPIER_MM.radiusMitMarke),
    });
  }
  melde(plan, grenzpunkte.size - mitOrt.size, 'Grenzpunkt', 'Grenzpunkte', 'ohne Koordinate weggelassen');
}

/** Manche Dateien führen dasselbe Textobjekt mehrfach. Deckungsgleiche Texte bleiben nur einmal stehen. */
function ohneDoppelte(texte: PlanText[]): PlanText[] {
  return [...new Map(texte.map((t) => [[t.ebene, t.inhalt, t.x, t.y, t.drehung, t.hoehe].join('|'), t])).values()];
}
