/** Manche Länder liefern dieselbe Beschriftung mehrfach, jede für eine andere Karte und an etwas anderer Stelle. */
import type { NasObjekt } from '../nas/leser.ts';

/** Bis zu diesem Maßstab passen die Texte der Karte 1:500, darüber die der Karte 1:1000. */
const BIS = 750;
const KATASTERKARTE = /^DKKM/;
/** Amtliche Basiskarte 1:5000, nach Ländern verschieden benannt, zum Beispiel NWABKK5. */
const BASISKARTE = /ABK/;

/** 0 passt am besten. Ohne Angabe gilt ein Text für jede Karte. */
function rang({ modelle }: NasObjekt, gesucht: string): number {
  if (!modelle || modelle.includes(gesucht)) return 0;
  if (modelle.every((modell) => BASISKARTE.test(modell))) return 2;
  return modelle.some((modell) => KATASTERKARTE.test(modell)) ? 1 : 0;
}

/** Behält je Schlüssel nur die Texte mit dem besten Rang. */
function nurBeste(texte: NasObjekt[], gesucht: string, schluesselVon: (text: NasObjekt) => string): NasObjekt[] {
  const beste = new Map<string, number>();
  for (const text of texte) beste.set(schluesselVon(text), Math.min(beste.get(schluesselVon(text)) ?? Infinity, rang(text, gesucht)));
  return texte.filter((text) => rang(text, gesucht) === beste.get(schluesselVon(text)));
}

const zielVon = ({ verweise }: NasObjekt): string | undefined => verweise.dientZurDarstellungVon?.[0];

/** Behält von jeder Beschriftung nur die Fassung, die am besten zum Maßstab passt. Ganz verschwindet dabei keine. */
export function waehleTexte(objekte: NasObjekt[], massstab: number): NasObjekt[] {
  const gesucht = massstab <= BIS ? 'DKKM500' : 'DKKM1000';
  const alle = objekte.filter((objekt) => objekt.typ.startsWith('AP_') && zielVon(objekt));
  const istPfeil = ({ felder }: NasObjekt): boolean => felder.art === 'Pfeil';
  const texte = nurBeste(alle.filter((text) => !istPfeil(text)), gesucht, (text) => `${zielVon(text)}/${text.felder.art}`);

  const nummern = new Map<string, NasObjekt[]>();
  for (const text of texte) if (text.felder.art === 'ZAE_NEN') nummern.set(zielVon(text)!, [...nummern.get(zielVon(text)!) ?? [], text]);
  // Ein Pfeil zu einer weggelassenen Nummer zeigte ins Leere.
  const pfeile = alle.filter((pfeil) => istPfeil(pfeil)
    && (nummern.get(zielVon(pfeil)!)?.some(({ modelle }) => !modelle || !pfeil.modelle || modelle.some((modell) => pfeil.modelle!.includes(modell))) ?? true));

  const behalten = new Set([...texte, ...nurBeste(pfeile, gesucht, (pfeil) => zielVon(pfeil)!)]);
  const weg = new Set(alle.filter((text) => !behalten.has(text)));
  return objekte.filter((objekt) => !weg.has(objekt));
}
