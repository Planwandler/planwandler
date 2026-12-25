import type { Punkt } from '../nas/geometrie.ts';
import type { NasErgebnis, Objektart } from '../nas/leser.ts';
import { ausdehnung } from './helfer.ts';
import type { Ebene, Plan } from './modell.ts';

export interface Planangaben {
  massstab: number;
  /** Fehlt, wenn der Plan an seiner amtlichen Lage liegt. */
  versatz?: Punkt | undefined;
}

/** Fasst zusammen, was gelesen und gezeichnet wurde, eine Zeile je Angabe. */
export function fasseZusammen(nas: NasErgebnis, plan: Plan, { massstab, versatz }: Planangaben): string[] {
  const gelesen = (typ: Objektart): number => nas.objekte.filter((objekt) => objekt.typ === typ).length;
  const texte = (ebene: Ebene): number => plan.texte.filter((text) => text.ebene === ebene).length;
  const { minX, maxX, minY, maxY } = ausdehnung(plan.linien);
  return [
    `Flurstücke: ${gelesen('AX_Flurstueck')}, Gebäude: ${gelesen('AX_Gebaeude')}, Hausnummern: ${gelesen('AX_LagebezeichnungMitHausnummer')}`,
    `Grenzpunkte: ${plan.kreise.length}, Geschosszahlen: ${texte('GESCHOSSE')}, Straßennamen: ${texte('STRASSENNAME')}`,
    `Größe: ${Math.round(maxX - minX)} m × ${Math.round(maxY - minY)} m`,
    `Maßstab: 1:${massstab}`,
    `Koordinatensystem: ${nas.koordinatensystem ?? 'unbekannt'}`,
    ...(versatz ? [`Nullpunkt verschoben: Für die amtliche Lage Ost ${versatz.x} m und Nord ${versatz.y} m addieren`] : []),
    ...[...nas.hinweise, ...plan.hinweise].map((hinweis) => `Hinweis: ${hinweis}`),
  ];
}
