import type { Bereich, Ecke } from '../nas/geometrie.ts';
import type { NasObjekt } from '../nas/leser.ts';
import { ausdehnung, lagenamen } from './helfer.ts';

export interface Adresse {
  strasse: string;
  hausnummer: string;
  /** Nur angegeben, wenn es die Straße in mehreren Gemeinden gibt. */
  gemeinde?: string;
  /** Rechteck um die Gebäude, sonst die Stelle der Nummer. In amtlicher Lage. */
  ort: Bereich;
  /** Umringe und Löcher der Gebäude, leer ohne Gebäude. */
  umrisse: Ecke[][];
}

const REIHENFOLGE = new Intl.Collator('de', { numeric: true });

const gemeindeschluessel = ({ felder: { land, regierungsbezirk, kreis, gemeinde } }: NasObjekt): string =>
  [land, regierungsbezirk, kreis, gemeinde].join('/');

/** Alle Hausnummern, die sich im Plan finden lassen, nach Straße und Nummer geordnet. */
export function findeAdressen(objekte: NasObjekt[]): Adresse[] {
  const gebaeude = new Map<string, NasObjekt[]>();
  const nummerntexte = new Map<string, NasObjekt>();
  const gemeinden = new Map<string, string>();
  for (const objekt of objekte) {
    const { typ, felder, verweise } = objekt;
    if (typ === 'AX_Gebaeude') for (const ziel of verweise.zeigtAuf ?? []) gebaeude.set(ziel, [...gebaeude.get(ziel) ?? [], objekt]);
    if (typ === 'AP_PTO' && felder.art === 'HNR') for (const ziel of verweise.dientZurDarstellungVon ?? []) nummerntexte.set(ziel, objekt);
    if (typ === 'AX_Gemeinde' && felder.bezeichnung) gemeinden.set(gemeindeschluessel(objekt), felder.bezeichnung);
  }

  const nameVon = lagenamen(objekte);
  const gemeindenJeStrasse = new Map<string, Set<string>>();
  const gefunden: { adresse: Adresse; schluessel: string }[] = [];
  for (const objekt of objekte) {
    const { hausnummer } = objekt.felder;
    if (objekt.typ !== 'AX_LagebezeichnungMitHausnummer' || !hausnummer) continue;
    const strasse = nameVon(objekt);
    const flaechen = (gebaeude.get(objekt.id) ?? []).flatMap((haus) => haus.flaechen);
    const ort = ortVon(flaechen, nummerntexte.get(objekt.id));
    if (!strasse || !ort) continue;
    const schluessel = gemeindeschluessel(objekt);
    gefunden.push({ adresse: { strasse, hausnummer, ort, umrisse: flaechen.flatMap(({ aussen, innen }) => [aussen, ...innen]) }, schluessel });
    gemeindenJeStrasse.set(strasse, (gemeindenJeStrasse.get(strasse) ?? new Set()).add(schluessel));
  }

  return gefunden
    .map(({ adresse, schluessel }): Adresse => {
      const gemeinde = gemeindenJeStrasse.get(adresse.strasse)!.size > 1 ? gemeinden.get(schluessel) : undefined;
      return gemeinde ? { ...adresse, gemeinde } : adresse;
    })
    .sort((a, b) => REIHENFOLGE.compare(a.strasse, b.strasse) || REIHENFOLGE.compare(a.hausnummer, b.hausnummer)
      || REIHENFOLGE.compare(a.gemeinde ?? '', b.gemeinde ?? ''));
}

function ortVon(flaechen: NasObjekt['flaechen'], text: NasObjekt | undefined): Bereich | undefined {
  if (flaechen.length > 0) return ausdehnung(flaechen.map(({ aussen }) => ({ ecken: aussen })));
  const punkt = text?.punkte[0];
  return punkt && { minX: punkt.x, minY: punkt.y, maxX: punkt.x, maxY: punkt.y };
}
