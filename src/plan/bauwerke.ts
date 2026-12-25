import { BAUWERKSARTEN, type NasObjekt } from '../nas/leser.ts';
import { melde, umringe } from './helfer.ts';
import type { Linienzug, Plan } from './modell.ts';
import { zeichneStandort } from './symbole.ts';

/** Größen auf dem gedruckten Plan in Millimetern. */
const PAPIER_MM = { strich: 1, grenzbreite: 1 };

/** Überdachungen, frei stehend und am Gebäude. Unter ihnen ist offener Raum, deshalb werden sie gestrichelt. */
const UEBERDACHUNGEN = ['1610', '1611'];

/** Werte von `artDerFlurstuecksgrenze`. */
const FLUR_UND_GEMARKUNG = ['3000', '7003'];
const GEMEINDE_UND_HOEHER = ['7101', '7102', '7103', '7104', '7106'];

/** Zeichnet Bauwerke und Wege, die keine eigenen Gebäude sind. */
export function zeichneBauwerke(objekte: NasObjekt[], plan: Plan, meter: (mm: number) => number): void {
  let ohneLage = 0;
  let nurMittellinie = 0;
  for (const { id, typ, felder, flaechen, linien, punkte } of objekte) {
    if (typ === 'AX_WegPfadSteig') {
      if (flaechen.length === 0) nurMittellinie++;
      plan.linien.push(...umringe(flaechen, 'WEG', id));
    } else if ((BAUWERKSARTEN as readonly string[]).includes(typ)) {
      const zuege: Linienzug[] = [
        ...umringe(flaechen, 'BAUWERK', id),
        ...linien.map((ecken) => ({ ebene: 'BAUWERK', gruppe: id, ecken, geschlossen: false }) as const),
      ];
      if (zuege.length === 0) {
        if (punkte.length === 0) ohneLage++;
        for (const punkt of punkte) zeichneStandort(punkt, plan, meter, id);
      }
      const gestrichelt = UEBERDACHUNGEN.includes(felder.bauwerksfunktion ?? '');
      plan.linien.push(...(gestrichelt ? zuege.map((zug) => ({ ...zug, strichlaenge: meter(PAPIER_MM.strich) })) : zuege));
    }
  }
  melde(plan, ohneLage, 'Bauwerk', 'Bauwerke', 'ohne Lage in der Datei weggelassen');
  melde(plan, nurMittellinie, 'Weg', 'Wege', 'nur als Mittellinie angegeben und nicht gezeichnet');
}

/**
 * Flur- und Gemeindegrenzen laufen auf Flurstücksgrenzen und werden breiter darüber gezeichnet.
 * Darunter wären sie in Programmen unsichtbar, die keine Linienbreite darstellen.
 */
export function zeichneVerwaltungsgrenzen(objekte: NasObjekt[], plan: Plan, meter: (mm: number) => number): void {
  for (const { typ, felder, linien } of objekte) {
    if (typ !== 'AX_BesondereFlurstuecksgrenze') continue;
    const arten = (felder.artDerFlurstuecksgrenze ?? '').split(' ');
    const ebene = arten.some((art) => GEMEINDE_UND_HOEHER.includes(art)) ? 'GEMEINDEGRENZE'
      : arten.some((art) => FLUR_UND_GEMARKUNG.includes(art)) ? 'FLURGRENZE' : undefined;
    if (!ebene) continue;
    plan.linien.push(...linien.map((ecken) => ({ ebene, ecken, geschlossen: false, breite: meter(PAPIER_MM.grenzbreite) }) as const));
  }
}
