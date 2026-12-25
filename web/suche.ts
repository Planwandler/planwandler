/** Findet Adressen zu einer Eingabe. Kommt ohne Browser aus, damit es sich testen lässt. */
import type { Adresse } from '../src/plan/adressen.ts';
import type { Haus } from './hauslage.ts';

const HOECHSTENS = 8;

export const bezeichne = ({ strasse, hausnummer, gemeinde }: Pick<Adresse, 'strasse' | 'hausnummer' | 'gemeinde'>): string =>
  `${strasse} ${hausnummer}${gemeinde ? `, ${gemeinde}` : ''}`;

type Haeuser = Adresse | Haus;

/** Ein Eintrag der Vorschlagsliste: ein fertiges Haus oder ein Text, mit dem man weiterschreibt. */
export interface Vorschlag<Ziel extends Haeuser = Haeuser> {
  text: string;
  angabe?: string | undefined;
  adresse?: Ziel;
  /** `weiter` sucht mit dem neuen Text gleich noch einmal. */
  eingabe?: { text: string; schreibmarke: number; weiter: boolean };
}

export const alsVorschlag = <Ziel extends Haeuser>(adresse: Ziel): Vorschlag<Ziel> => ({
  text: bezeichne(adresse), adresse, ...('ortsteil' in adresse && adresse.ortsteil && { angabe: adresse.ortsteil }),
});

/** Gleicht Schreibweisen an: „Musterstr. 7 A“ und „musterstrasse 7a“ sind dasselbe. */
export const vereinfache = (text: string): string => text.normalize('NFC').toLowerCase()
  .replaceAll('ä', 'ae').replaceAll('ö', 'oe').replaceAll('ü', 'ue').replaceAll('ß', 'ss')
  .replace(/str(?![a-z])/g, 'strasse')
  .replace(/[\s.,]/g, '')
  // Bei Nummern wie 7-9 zählt der Strich, bei Karl-Marx-Straße nicht.
  .replace(/(\D|^)-+/g, '$1');

/** Erwartet geordnete Adressen. Die genaue Hausnummer steht vorn, dann Straßen, die mit der Eingabe beginnen. */
export function suche<Ziel extends Haeuser>(adressen: Ziel[], eingabe: string): Ziel[] {
  const gesucht = vereinfache(eingabe);
  if (!gesucht) return [];
  const [, strassenteil, nummer] = /^(.*?)(\d[\d/-]*[a-z]?)$/.exec(gesucht) ?? [undefined, gesucht, ''];
  const treffer: { adresse: Ziel; rang: number }[] = [];
  for (const adresse of adressen) {
    const [strasse, hausnummer] = [vereinfache(adresse.strasse), vereinfache(adresse.hausnummer)];
    const passt = strasse.includes(strassenteil!) && hausnummer.startsWith(nummer!);
    // Zahlen können auch zum Straßennamen gehören, und hinter der Nummer kann die Gemeinde stehen.
    if (!passt && !vereinfache(bezeichne(adresse)).includes(gesucht)) continue;
    treffer.push({ adresse, rang: (hausnummer === nummer ? 0 : 2) + (strasse.startsWith(strassenteil!) ? 0 : 1) });
  }
  return treffer.sort((a, b) => a.rang - b.rang).slice(0, HOECHSTENS).map(({ adresse }) => adresse);
}
