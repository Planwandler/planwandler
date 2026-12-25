import type { NasObjekt } from '../nas/leser.ts';
import { melde, nachKennung, umringe } from './helfer.ts';
import type { Plan, PlanText } from './modell.ts';

/** Kurzzeichen je Schlüsselwert, aus den amtlichen Schlüssellisten (registry.gdi-de.org). */
type Schluessel = Record<string, string>;

const BODENART: Schluessel = {
  1100: 'S', 1200: 'Sl', 2100: 'lS', 2200: 'SL', 3100: 'L', 3200: 'sL', 4100: 'T', 4200: 'LT', 5000: 'Mo',
  6110: 'SMo', 6120: 'lSMo', 6130: 'LMo', 6140: 'TMo', 6210: 'MoS', 6220: 'MolS', 6230: 'MoL', 6240: 'MoT',
  7100: 'S/SL', 7110: 'S/sL', 7120: 'S/L', 7130: 'S/LT', 7140: 'S/T', 7200: 'Sl/sL', 7210: 'Sl/L',
  7220: 'Sl/LT', 7230: 'Sl/T', 7300: 'lS/L', 7310: 'lS/LT', 7320: 'lS/S', 7330: 'lS/T', 7400: 'SL/T',
  7410: 'SL/LT', 7420: 'SL/S', 7500: 'T/sL', 7510: 'T/SL', 7520: 'T/lS', 7530: 'T/Sl', 7540: 'T/S',
  7600: 'LT/SL', 7610: 'LT/lS', 7620: 'LT/Sl', 7630: 'LT/S', 7700: 'L/lS', 7710: 'L/Sl', 7720: 'L/S',
  7800: 'sL/S', 7810: 'sL/Sl', 7820: 'sL/T', 8110: 'S/Mo', 8120: 'lS/Mo', 8130: 'L/Mo', 8140: 'T/Mo',
  8210: 'Mo/S', 8220: 'Mo/lS', 8230: 'Mo/L', 8240: 'Mo/T', 9120: 'L+Mo', 9130: 'lSg', 9140: 'Lg',
  9150: 'lS+St', 9160: 'L+St', 9170: 'St+lS', 9180: 'St+L', 9190: 'lS+Fe', 9200: 'L+Fe', 9210: 'Fe+lS',
  9220: 'Fe+L', 9310: 'S/lS', 9320: 'Sl/Me', 9350: 'lS/Me', 9360: 'lS/sL', 9370: 'lSMe', 9380: 'lSMo/Me',
  9390: 'SlMo', 9410: 'L/Me', 9420: 'LMo/Me', 9430: 'LT/Mo', 9440: 'T/Me', 9450: 'Mo/Me', 9460: 'MoL/Me',
  9470: 'MoMe', 9480: 'LöD', 9490: 'AlD',
};
const ENTSTEHUNGSART: Schluessel = {
  1000: 'D', 1100: 'DAl', 1110: 'DAlg', 1200: 'DLö', 1300: 'DV', 1310: 'DVg', 1400: 'Dg', 1410: 'DgAl',
  1420: 'DgLö', 1430: 'DgV', 2000: 'Lö', 2100: 'LöD', 2110: 'LöDg', 2120: 'LöDV', 2200: 'LöAl', 2210: 'LöAlg',
  2300: 'LöV', 2310: 'LöVg', 2400: 'LöVg', 3000: 'Al', 3100: 'AlD', 3200: 'AlLö', 3300: 'AlV', 3310: 'AlVg',
  3400: 'Alg', 3410: 'AlgD', 3420: 'AlgLö', 3430: 'AlgV', 3500: 'AlMa', 3610: 'AlMo', 3620: 'MoAl', 3700: 'Me',
  4000: 'V', 4100: 'VD', 4110: 'VDg', 4200: 'VAl', 4210: 'VAlg', 4300: 'VLö', 4400: 'Vg', 4410: 'VgD',
  4420: 'VgLö', 4430: 'VgAl', 5000: '-',
};
const ZUSTANDSSTUFE: Schluessel = { 1100: '1', 1200: '2', 1300: '3', 1400: '4', 1500: '5', 1600: '6', 1700: '7', 1800: '-' };
const BODENSTUFE: Schluessel = { 2100: 'I', 2200: 'II', 2300: 'III', 2400: '-' };
const KLIMASTUFE: Schluessel = { 6000: '-', 6100: 'a', 6200: 'b', 6300: 'c', 6400: 'd' };
const WASSERSTUFE: Schluessel = {
  7000: '-', 7100: '1', 7200: '2', 7300: '3', 7310: '3-', 7400: '4', 7410: '4-', 7500: '5', 7510: '5-',
};
/** 9000 (Nachschätzung erforderlich) hat kein Kurzzeichen. */
const SONSTIGES: Schluessel = {
  1100: 'Wa+', 1200: 'Wa-', 1300: 'Wa gt', 1400: 'RiWa', 2100: 'W', 2200: 'Str', 2300: 'Hu', 2400: 'Hack', 2500: 'Hack',
  2600: 'G', 3000: 'N', 4000: 'T', 5000: 'Ger', 9000: '',
};

/** Acker-Grünland und Grünland-Acker. Ihr Klassenzeichen steht in Klammern. */
const WECHSELNUTZUNG = ['2000', '4000'];

/** Größen auf dem gedruckten Plan in Millimetern, wie im amtlichen DXF. */
const PAPIER_MM = { schrift: 3.5, zeile: 5, wertzahl: 2, umriss: 1, strich: 3 };

/** Zeichnet die Umrisse. Sie liegen unter den Flurstücksgrenzen, auf denen sie oft verlaufen. */
export function zeichneBodenschaetzung(objekte: NasObjekt[], plan: Plan, meter: (mm: number) => number): void {
  for (const { id, typ, flaechen } of objekte) {
    if (typ === 'AX_Bodenschaetzung') {
      plan.linien.push(...umringe(flaechen, 'BODENSCHAETZUNG', id).map((zug) => ({ ...zug, breite: meter(PAPIER_MM.umriss) })));
    } else if (typ === 'AX_Bewertung') {
      plan.linien.push(...umringe(flaechen, 'BEWERTUNG', id).map((zug) => ({ ...zug, strichlaenge: meter(PAPIER_MM.strich) })));
    }
  }
}

/** Schreibt Klassenzeichen und Wertzahlen an die Stellen, die das Amt dafür vorgesehen hat. */
export function beschrifteBodenschaetzung(objekte: NasObjekt[], plan: Plan, meter: (mm: number) => number): void {
  const flaechen = nachKennung(objekte, 'AX_Bodenschaetzung');
  const grabloecher = nachKennung(objekte, 'AX_GrablochDerBodenschaetzung');
  const unbekannt = new Set<string>();

  for (const { id, typ, felder, verweise, punkte } of objekte) {
    const punkt = punkte[0];
    if (typ !== 'AP_PTO' || !punkt) continue;
    const ziel = verweise.dientZurDarstellungVon?.[0] ?? '';
    const vorlage = {
      ebene: 'BODENSCHAETZUNG', x: punkt.x, drehung: 0, horizontal: 'mitte',
    } satisfies Partial<PlanText>;
    const flaeche = felder.art === 'BSA' ? flaechen.get(ziel) : undefined;
    const wertzahl = felder.art === 'WGL_TEXT' ? grabloecher.get(ziel)?.felder.bodenzahlOderGruenlandgrundzahlGrabloch : undefined;
    if (flaeche) {
      const zeilen = beschreibe(flaeche);
      if (zeilen.join().includes('?')) unbekannt.add(ziel);
      zeilen.forEach((inhalt, i) => {
        if (!inhalt) return;
        plan.texte.push({ ...vorlage, gruppe: id, inhalt, y: punkt.y + meter((1 - i) * PAPIER_MM.zeile), hoehe: meter(PAPIER_MM.schrift), vertikal: 'basis' });
      });
    } else if (wertzahl) {
      plan.texte.push({ ...vorlage, gruppe: ziel, inhalt: wertzahl, y: punkt.y, hoehe: meter(PAPIER_MM.wertzahl), vertikal: 'mitte' });
    }
  }
  melde(plan, unbekannt.size, 'Bodenschätzung', 'Bodenschätzungen', 'mit unbekanntem Schlüssel, im Plan mit „?“ gekennzeichnet');
  const muster = objekte.filter(({ typ }) => typ === 'AX_MusterUndVergleichsstueck').length;
  melde(plan, muster, 'Musterstück', 'Musterstücke', 'der Bodenschätzung nicht gezeichnet');
}

/** Liefert Klassenzeichen, Wertzahlen und sonstige Angaben, zum Beispiel „lS3D“, „44/45“ und „Wa gt“. */
function beschreibe({ felder }: NasObjekt): [klasse: string, wertzahlen: string, sonstiges: string] {
  const kurz = (feld: string, schluessel: Schluessel): string[] =>
    (felder[feld] ?? '').split(' ').filter(Boolean).map((wert) => schluessel[wert] ?? '?');
  const klasse = [
    ...kurz('bodenart', BODENART),
    // Acker
    ...kurz('zustandsstufe', ZUSTANDSSTUFE), ...kurz('entstehungsart', ENTSTEHUNGSART),
    // Grünland
    ...kurz('bodenstufe', BODENSTUFE), ...kurz('klimastufe', KLIMASTUFE), ...kurz('wasserverhaeltnisse', WASSERSTUFE),
  ].join('');
  return [
    WECHSELNUTZUNG.includes(felder.nutzungsart ?? '') ? `(${klasse})` : klasse,
    [felder.bodenzahlOderGruenlandgrundzahl, felder.ackerzahlOderGruenlandzahl].filter(Boolean).join('/'),
    kurz('sonstigeAngaben', SONSTIGES).filter(Boolean).join(' '),
  ];
}
