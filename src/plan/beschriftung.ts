import { kantenVon, liegtInnen, type Punkt } from '../nas/geometrie.ts';
import type { NasObjekt } from '../nas/leser.ts';
import { lagenamen, melde, nachKennung } from './helfer.ts';
import type { Ebene, Plan, PlanText, Zugehoerig } from './modell.ts';

interface Textart {
  ebene: Ebene;
  /** Höhe auf dem gedruckten Plan in Millimetern */
  papierMm: number;
}

/** Textarten der NAS-Textobjekte. Die Höhen entsprechen der amtlichen Darstellung im Maßstab 1:500. */
const NAMEN: Record<string, Textart> = {
  Strasse: { ebene: 'STRASSENNAME', papierMm: 2.5 },
  Weg: { ebene: 'STRASSENNAME', papierMm: 2.5 },
  Platz: { ebene: 'STRASSENNAME', papierMm: 3.5 },
  Fliessgewaesser: { ebene: 'GEWAESSERNAME', papierMm: 2.5 },
  StehendesGewaesser: { ebene: 'GEWAESSERNAME', papierMm: 2.5 },
  Bahnverkehr: { ebene: 'LAGENAME', papierMm: 3.5 },
  Gewanne: { ebene: 'LAGENAME', papierMm: 5 },
};
const TEXTARTEN: Record<string, Textart> = {
  ...NAMEN,
  ZAE_NEN: { ebene: 'FLURSTUECKSNUMMER', papierMm: 2.5 },
  HNR: { ebene: 'HAUSNUMMER', papierMm: 1.75 },
};

/** Ziffernbreite von Arial im Verhältnis zur Höhe der Großbuchstaben. */
export const ZIFFERNBREITE = 0.78;

const HORIZONTAL: Record<string, PlanText['horizontal']> = { linksbündig: 'links', zentrisch: 'mitte', rechtsbündig: 'rechts' };
const VERTIKAL: Record<string, PlanText['vertikal']> = { Basis: 'basis', Mitte: 'mitte', oben: 'oben' };

type Textvorlage = Omit<PlanText, 'inhalt'>;

interface Beschriftung {
  art: string;
  eigenerText: string | undefined;
  /** Kennung des beschrifteten Objekts */
  ziel: string;
  /** Alle beschrifteten Objekte, zum Beispiel beide Häuser zu „8-10“. */
  ziele: string[];
  /** Fehlt, wenn das Textobjekt keine Position hat. */
  vorlage: Textvorlage | undefined;
}

/** Schreibt Flurstücksnummern, Hausnummern und Namen in den Plan. */
export function beschrifte(objekte: NasObjekt[], plan: Plan, massstab: number): void {
  const texte = findeBeschriftungen(objekte, massstab);
  beschrifteFlurstuecke(objekte, plan, texte.filter((t) => t.art === 'ZAE_NEN'));
  beschrifteHausnummern(objekte, plan, texte.filter((t) => t.art === 'HNR'));
  beschrifteLagen(objekte, plan, texte.filter((t) => t.art in NAMEN));
}

function findeBeschriftungen(objekte: NasObjekt[], massstab: number): Beschriftung[] {
  const texte = objekte.filter((o) =>
    (o.typ === 'AP_PTO' || o.typ === 'AP_LTO') && Object.hasOwn(TEXTARTEN, o.felder.art ?? ''));
  const ueblich = haeufigsteSkalierung(texte);
  return texte.map((text) => {
    const { art, schriftinhalt, horizontaleAusrichtung, vertikaleAusrichtung } = text.felder;
    const { ebene, papierMm } = TEXTARTEN[art!]!;
    const horizontal = HORIZONTAL[horizontaleAusrichtung ?? ''] ?? 'mitte';
    const lage = textlage(text, horizontal);
    return {
      art: art!,
      eigenerText: schriftinhalt || undefined,
      ziel: text.verweise.dientZurDarstellungVon?.[0] ?? '',
      ziele: text.verweise.dientZurDarstellungVon ?? [],
      vorlage: lage && {
        ebene,
        ...lage,
        hoehe: (papierMm * massstab * skalierung(text)) / ueblich / 1000,
        horizontal,
        vertikal: VERTIKAL[vertikaleAusrichtung ?? ''] ?? 'mitte',
      },
    };
  });
}

/** Text an einer Linie läuft gerade von ihrem Anfang zu ihrem Ende, damit der Name ein einziger Text bleibt. */
function textlage(text: NasObjekt, horizontal: PlanText['horizontal']): Pick<PlanText, 'x' | 'y' | 'drehung'> | undefined {
  const anfang = text.linien[0]?.[0];
  const ende = text.linien[0]?.at(-1);
  if (anfang && ende) {
    const anteil = { links: 0, mitte: 0.5, rechts: 1 }[horizontal];
    return {
      x: anfang.x + (ende.x - anfang.x) * anteil,
      y: anfang.y + (ende.y - anfang.y) * anteil,
      drehung: Math.atan2(ende.y - anfang.y, ende.x - anfang.x),
    };
  }
  const position = text.punkte[0];
  return position && { x: position.x, y: position.y, drehung: Number(text.felder.drehwinkel ?? 0) };
}

const skalierung = (text: NasObjekt): number => Number(text.felder.skalierung) || 1;

/**
 * Die Länder geben die übliche Textgröße mal mit 0,5 und mal mit 1 an.
 * Bezogen auf den häufigsten Wert der Datei sind gleichartige Texte überall gleich groß.
 */
function haeufigsteSkalierung(texte: NasObjekt[]): number {
  const anzahl = new Map<number, number>();
  for (const text of texte) anzahl.set(skalierung(text), (anzahl.get(skalierung(text)) ?? 0) + 1);
  return [...anzahl].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 1;
}

/** Nummer und Pfeil gehören zusammen und kommen mit dem Flurstück mit. */
export const nummerVon = (flurstueck: string): Zugehoerig => ({ gruppe: `Nummer ${flurstueck}`, traeger: [flurstueck] });

function beschrifteFlurstuecke(objekte: NasObjekt[], plan: Plan, texte: Beschriftung[]): void {
  const flurstuecke = nachKennung(objekte, 'AX_Flurstueck');
  const beschriftet = new Set<string>();
  let ohneFlurstueck = 0;

  for (const { ziel, vorlage: ohneZiel } of texte) {
    const vorlage = ohneZiel && { ...ohneZiel, ...nummerVon(ziel) };
    const flurstueck = flurstuecke.get(ziel);
    if (!flurstueck) ohneFlurstueck++;
    if (!flurstueck?.felder.zaehler || !vorlage) continue;
    beschriftet.add(ziel);
    const { zaehler, nenner } = flurstueck.felder;
    if (nenner) schreibeBruch(plan, vorlage, zaehler, nenner);
    else plan.texte.push({ ...vorlage, inhalt: zaehler });
  }
  melde(plan, ohneFlurstueck, 'Flurstücksnummer', 'Flurstücksnummern', 'ohne zugehöriges Flurstück weggelassen');
  melde(plan, flurstuecke.size - beschriftet.size, 'Flurstück', 'Flurstücke', 'ohne Nummer im Plan');
}

/** Zähler über, Nenner unter einem waagerechten Strich, der durch die Position läuft. */
function schreibeBruch(plan: Plan, vorlage: Textvorlage, zaehler: string, nenner: string): void {
  const { x, y, hoehe, drehung, horizontal, ebene, gruppe, traeger } = vorlage;
  const abstand = hoehe * 0.35;
  const breite = Math.max(zaehler.length, nenner.length) * hoehe * ZIFFERNBREITE;
  const mitte = { links: breite / 2, mitte: 0, rechts: -breite / 2 }[horizontal];
  const versetzt = (dx: number, dy: number) => ({
    x: x + dx * Math.cos(drehung) - dy * Math.sin(drehung),
    y: y + dx * Math.sin(drehung) + dy * Math.cos(drehung),
  });
  const teil = { ...vorlage, horizontal: 'mitte', vertikal: 'basis' } as const;
  plan.texte.push(
    { ...teil, ...versetzt(mitte, abstand), inhalt: zaehler },
    { ...teil, ...versetzt(mitte, -abstand - hoehe), inhalt: nenner },
  );
  const ecken = [mitte - breite / 2, mitte + breite / 2].map((dx) => ({ ...versetzt(dx, 0), bulge: 0 }));
  plan.linien.push({ ebene, gruppe, traeger, ecken, geschlossen: false });
}

function beschrifteHausnummern(objekte: NasObjekt[], plan: Plan, texte: Beschriftung[]): void {
  const hausnummern = nachKennung(objekte, 'AX_LagebezeichnungMitHausnummer');
  const gebaeudeZu = new Map<string, string[]>();
  for (const { id, typ, verweise } of objekte) {
    if (typ === 'AX_Gebaeude') for (const nummer of verweise.zeigtAuf ?? []) gebaeudeZu.set(nummer, [...gebaeudeZu.get(nummer) ?? [], id]);
  }
  const nameVon = lagenamen(objekte);
  const beschriftet = new Set<string>();
  let ohneHausnummer = 0;

  for (const { ziel, ziele, vorlage, eigenerText } of texte) {
    const nummer = hausnummern.get(ziel)?.felder.hausnummer;
    if (!hausnummern.has(ziel)) ohneHausnummer++;
    if (!nummer || !vorlage) continue;
    const genannt = eigenerText ? ziele.filter((id) => hausnummern.has(id)) : [ziel];
    genannt.forEach((id) => beschriftet.add(id));
    // Ohne Gebäude wäre eine einzelne Zahl auf dem Grundstück missverständlich.
    const traeger = [...new Set(genannt.flatMap((id) => gebaeudeZu.get(id) ?? []))];
    plan.texte.push({ ...vorlage, ...(traeger.length > 0 && { traeger }), inhalt: eigenerText ?? (traeger.length > 0 ? nummer : `HsNr. ${nummer}`) });
  }
  const ohneStrasse = [...hausnummern.values()].filter((o) => !nameVon(o)).length;
  melde(plan, ohneHausnummer, 'Hausnummerntext', 'Hausnummerntexte', 'ohne zugehörige Hausnummer weggelassen');
  melde(plan, hausnummern.size - beschriftet.size, 'Hausnummer', 'Hausnummern', 'ohne Position im Plan weggelassen');
  melde(plan, ohneStrasse, 'Hausnummer', 'Hausnummern', 'ohne Straßennamen in der Datei');
}

function beschrifteLagen(objekte: NasObjekt[], plan: Plan, texte: Beschriftung[]): void {
  const lagen = nachKennung(objekte, 'AX_LagebezeichnungOhneHausnummer');
  const nameVon = lagenamen(objekte);
  const strassenstuecke = flurstueckeJeLage(objekte);
  let ohneNamen = 0;

  for (const { ziel, vorlage, eigenerText } of texte) {
    const lage = lagen.get(ziel);
    const name = eigenerText ?? (lage && nameVon(lage));
    // „ohne Lage“ ist in manchen Ländern der Platzhalter für einen fehlenden Namen.
    if (!name || name === 'ohne Lage' || !vorlage) {
      ohneNamen++;
      continue;
    }
    const traeger = vorlage.ebene === 'STRASSENNAME' ? traegerVon(vorlage, strassenstuecke.get(ziel) ?? []) : [];
    plan.texte.push({ ...vorlage, ...(traeger.length > 0 && { traeger }), inhalt: name });
  }
  melde(plan, ohneNamen, 'Beschriftung', 'Beschriftungen', 'ohne Namen in der Datei weggelassen');
}

function flurstueckeJeLage(objekte: NasObjekt[]): Map<string, NasObjekt[]> {
  const jeLage = new Map<string, NasObjekt[]>();
  for (const objekt of objekte) {
    if (objekt.typ !== 'AX_Flurstueck') continue;
    for (const lage of objekt.verweise.zeigtAuf ?? []) jeLage.set(lage, [...jeLage.get(lage) ?? [], objekt]);
  }
  return jeLage;
}

/**
 * Ein Straßenname kommt mit dem Flurstück mit, auf dem er steht. Lange Straßen tragen ihren Namen mehrfach,
 * die übrigen lägen weit entfernt im Leeren. Steht er neben der Straße, zählt jedes ihrer Flurstücke.
 */
function traegerVon(ort: Punkt, flurstuecke: NasObjekt[]): string[] {
  const darunter = flurstuecke.filter(({ flaechen }) =>
    liegtInnen(ort, flaechen.flatMap(({ aussen, innen }) => [aussen, ...innen]).flatMap((ecken) => kantenVon({ ecken, geschlossen: true }))));
  return (darunter.length > 0 ? darunter : flurstuecke).map(({ id }) => id);
}
