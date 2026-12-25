/** Holt die Umgebung einer Adresse vom Online-Dienst eines Landes. Kommt ohne Browser aus, damit es sich testen lässt. */
import { verbindeLagen, type Zuordnung } from '../src/nas/badenwuerttemberg.ts';
import { kantenVon, liegtInnen, type Bereich, type Punkt } from '../src/nas/geometrie.ts';
import { NasLeser, OBJEKTARTNAMEN, type NasErgebnis, type NasObjekt, type Objektart } from '../src/nas/leser.ts';
import { Rohleser } from '../src/nas/rohleser.ts';
import { ergaenzeNamen, VereinfachtLeser } from '../src/nas/vereinfacht.ts';
import { ausdehnung } from '../src/plan/helfer.ts';
import { setzeTexte } from '../src/plan/textstellen.ts';
import { KATASTERTEILE, type Datendienst, type Land } from './laender.ts';

/** Im Browser `fetch`. */
export type Hole = (url: string, anfrage: { method: 'POST'; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<Response>;

const ZEITGRENZE = 20_000;
const VERSUCHE = 2;
/** So groß darf die Umgebung in Metern werden, damit das gesuchte Grundstück ganz hineinpasst. */
const HOECHSTENS = 1000;
/** Ragt ein Grundstück hinaus, steht seine Nummer oft jenseits der Umgebung. So weit in Metern wird sie gesucht. */
const TEXTRAND = 100;
/** Bei mehr Anfragen gleichzeitig brechen Berlin und Baden-Württemberg Verbindungen ab. */
const GLEICHZEITIG = 4;
/** So viele Kennungen passen gut in eine Anfrage. */
const KENNUNGEN = 300;

/** Diese Objekte haben selbst keine Lage, der Dienst findet sie nur über Verweise. */
const OHNE_LAGE: readonly Objektart[] = [
  'AX_LagebezeichnungMitHausnummer', 'AX_LagebezeichnungOhneHausnummer', 'AX_LagebezeichnungKatalogeintrag',
  'AX_Gemeinde', 'AX_Grenzpunkt', 'AX_BoeschungKliff',
  // Nur für die Adresssuche, im Plan stehen die Hausnummern schon.
  'AX_GeoreferenzierteGebaeudeadresse',
];
/** Nur was der Leser übernimmt, wird auch angefragt. Eigentümerdaten verlassen das Amt damit gar nicht erst. */
const MIT_LAGE = OBJEKTARTNAMEN.filter((art) => !OHNE_LAGE.includes(art));

/**
 * Lädt alle Objekte in einem Quadrat um den Ort, dazu Hausnummern, Straßennamen und Grenzpunkte.
 * Gelingt eine Anfrage nicht vollständig, gibt es einen Fehler statt eines lückenhaften Plans.
 */
export async function ladeUmgebung(
  land: Land, ort: Punkt, kantenlaenge: number, hole: Hole, melde: (anteil: number) => void = () => {},
): Promise<NasErgebnis> {
  const frage = async (abfragen: string[]): Promise<NasErgebnis | undefined> =>
    abfragen.length === 0 ? undefined : frageVollstaendig(land, abfragen, hole, leserFuer(land));

  const frageBereich = (bereich: Bereich, arten: readonly Objektart[]): Promise<NasErgebnis | undefined> => {
    if (land.vereinfacht) return frageVereinfacht(land, land.vereinfacht, bereich, hole);
    const filter = imBereich(land, 'adv:position', bereich);
    return frage(arten.filter((art) => !land.fehlt?.includes(art)).map((art) => abfrage(land, art, filter)));
  };

  const halb = kantenlaenge / 2;
  let bereich: Bereich = { minX: ort.x - halb, minY: ort.y - halb, maxX: ort.x + halb, maxY: ort.y + halb };
  let umgebung = (await frageBereich(bereich, MIT_LAGE))!;
  const hinweise: string[] = [];
  const gesucht = umgebung.objekte.find((objekt) => objekt.typ === 'AX_Flurstueck' && umfasst(objekt, ort));
  if (gesucht && ragtHinaus(gesucht, bereich)) {
    const groesser = erweitere(bereich, lageVon(gesucht));
    if (Math.max(groesser.maxX - groesser.minX, groesser.maxY - groesser.minY) > HOECHSTENS) {
      hinweise.push('Das gesuchte Grundstück ist zu groß, um es ganz zu laden. An seinem Rand können Gebäude und Beschriftungen fehlen');
    } else {
      melde(0.4);
      bereich = groesser;
      umgebung = (await frageBereich(bereich, MIT_LAGE))!;
    }
  }
  if (!umgebung.objekte.some(({ typ }) => typ === 'AX_Flurstueck')) {
    throw new Error('Der Dienst des Landes hat an dieser Stelle keine Flurstücke. Bitte die Adresse prüfen.');
  }
  melde(0.6);

  const amRand = umgebung.objekte.filter((objekt) => objekt.typ === 'AX_Flurstueck' && objekt !== gesucht && ragtHinaus(objekt, bereich)).length;
  if (amRand > 0) {
    hinweise.push(`${amRand} ${amRand === 1 ? 'Flurstück ragt' : 'Flurstücke ragen'} über die geladene Umgebung hinaus. Dort können Gebäude und Beschriftungen fehlen`);
  }
  if (land.vereinfacht) {
    const texte = land.zuordnung ? [] : setzeTexte(umgebung.objekte, bereich);
    melde(1);
    return { ...umgebung, objekte: [...umgebung.objekte, ...texte], hinweise: [...umgebung.hinweise, ...hinweise, ...nenneLuecken(land, umgebung.objekte)] };
  }

  const { unbeschriftet, textbereich } = findeUnbeschriftete(umgebung.objekte, bereich);
  const [verwiesen, amRandGefunden] = await Promise.all([
    frage(findeVerwiesene(umgebung.objekte).map(([art, kennungen]) => abfrage(land, art, kennungen.map((id) => `<fes:ResourceId rid="${id}"/>`).join('')))),
    textbereich && frageBereich(textbereich, ['AP_PTO', 'AP_LPO']),
  ]);
  const verwiesene = verwiesen?.objekte ?? [];
  const nummerntexte = (amRandGefunden?.objekte ?? []).filter(({ felder, verweise }) =>
    NUMMERNTEXTE.includes(felder.art ?? '') && verweise.dientZurDarstellungVon?.some((id) => unbeschriftet.has(id)));
  melde(0.8);

  const namen = (await frage(findeNamen(verwiesene).map(([art, filter]) => abfrage(land, art, filter))))?.objekte ?? [];
  melde(1);
  hinweise.push('Böschungen liefert der Dienst des Landes nicht mit, sie fehlen im Plan');

  const objekte = new Map([...umgebung.objekte, ...nummerntexte, ...verwiesene, ...namen].map((objekt) => [objekt.id, objekt]));
  return {
    ...umgebung,
    objekte: [...objekte.values()],
    hinweise: [...umgebung.hinweise, ...hinweise],
  };
}

/** Fragt jede Objektart einzeln ab, denn das Saarland zählt sonst falsch. Für Verweise und Texte braucht es keine zweite Runde. */
async function frageVereinfacht(land: Land, dienste: readonly Datendienst[], bereich: Bereich, hole: Hole): Promise<NasErgebnis> {
  const rand = { minX: bereich.minX - TEXTRAND, minY: bereich.minY - TEXTRAND, maxX: bereich.maxX + TEXTRAND, maxY: bereich.maxY + TEXTRAND };
  const ergebnisse = await derReiheNach(dienste.flatMap((dienst) => Object.keys(dienst.felder).map((art) => () => {
    const filter = imBereich(land, `${dienst.kuerzel}:${dienst.lage}`, dienst.mitRand?.includes(art) ? rand : bereich);
    return frageVollstaendig({ ...dienst, name: land.name }, [einfacheAbfrage(land, dienst, art, filter)], hole, new (dienst.leser ?? VereinfachtLeser)());
  })));
  const objekte = ergebnisse.flatMap((ergebnis) => ergebnis.objekte);
  return {
    objekte: land.zuordnung ? verbindeLagen(objekte, await frageZuordnungen(land, land.zuordnung, objekte, hole), bereich) : ergaenzeNamen(objekte),
    koordinatensystem: ergebnisse.find(({ koordinatensystem }) => koordinatensystem)?.koordinatensystem,
    hinweise: [...new Set(ergebnisse.flatMap(({ hinweise }) => hinweise))],
  };
}

/** Führt Aufträge aus, aber nur wenige gleichzeitig. Die Ergebnisse stehen in derselben Reihenfolge. */
async function derReiheNach<T>(auftraege: (() => Promise<T>)[]): Promise<T[]> {
  const ergebnisse: T[] = [];
  let naechster = 0;
  await Promise.all(Array.from({ length: GLEICHZEITIG }, async () => {
    while (naechster < auftraege.length) {
      const i = naechster++;
      try {
        ergebnisse[i] = await auftraege[i]!();
      } catch (fehler) {
        // Ein lückenhafter Plan entsteht nie, also braucht es den Rest nicht mehr.
        naechster = auftraege.length;
        throw fehler;
      }
    }
  }));
  return ergebnisse;
}

/** Fragt zu allen Gebäuden und Flurstücken nach ihren Lagebezeichnungen. */
async function frageZuordnungen(land: Land, dienst: Datendienst, objekte: NasObjekt[], hole: Hole): Promise<Zuordnung[]> {
  const [[art, felder]] = Object.entries(dienst.felder) as [[string, readonly [string, string]]];
  const kennungen = objekte.filter(({ typ }) => typ === 'AX_Gebaeude' || typ === 'AX_Flurstueck').map(({ id }) => id);
  const auftraege = Array.from({ length: Math.ceil(kennungen.length / KENNUNGEN) }, (_, i) => async () => {
    const filter = kennungen.slice(i * KENNUNGEN, (i + 1) * KENNUNGEN).map((id) =>
      `<fes:PropertyIsEqualTo><fes:ValueReference>${dienst.kuerzel}:${felder[0]}</fes:ValueReference><fes:Literal>${id}</fes:Literal></fes:PropertyIsEqualTo>`);
    const antwort = await frageVollstaendig({ ...dienst, name: land.name },
      [einfacheAbfrage(land, dienst, art, filter.length > 1 ? `<fes:Or>${filter.join('')}</fes:Or>` : filter.join(''), false)], hole, new Rohleser({ [art]: felder }));
    return antwort.objekte.map(({ felder: werte }): Zuordnung => [werte[felder[0]] ?? '', werte[felder[1]] ?? '']);
  });
  return (await derReiheNach(auftraege)).flat();
}

/** Holt nur die Felder, die gebraucht werden. */
export const einfacheAbfrage = ({ system }: Land, { kuerzel, lage, felder }: Datendienst, art: string, filter: string, mitLage = true): string =>
  `<wfs:Query typeNames="${kuerzel}:${art}" srsName="${system}">${[...felder[art]!, ...(mitLage ? [lage] : [])].map((feld) => `<wfs:PropertyName>${kuerzel}:${feld}</wfs:PropertyName>`).join('')}` +
  `${filter && `<fes:Filter>${filter}</fes:Filter>`}</wfs:Query>`;

/** Sagt, was gegenüber dem vollen Kataster fehlt. */
function nenneLuecken({ name, ohneBoegen, zuordnung, enthaelt = [] }: Land, objekte: NasObjekt[]): string[] {
  const gebaeude = objekte.filter(({ typ }) => typ === 'AX_Gebaeude');
  const ohneGeschosse = gebaeude.filter(({ felder }) => !felder.anzahlDerOberirdischenGeschosse).length;
  const fehlend = KATASTERTEILE.filter((teil) => !enthaelt.includes(teil));
  return [
    `${name} liefert ein vereinfachtes Kataster. Es fehlen ${fehlend.slice(0, -1).join(', ')} und ${fehlend.at(-1)}`,
    ...(zuordnung ? [] : ['Nummern und Namen stehen an berechneten Stellen, nicht an den amtlichen']),
    // Einzelne Lücken gibt es überall, etwa bei Garagen.
    ...(ohneGeschosse > gebaeude.length / 2 ? [`Bei ${ohneGeschosse} von ${gebaeude.length} Gebäuden nennt das Land keine Geschosszahl`] : []),
    ...(ohneBoegen ? ['Runde Linien kommen vom Land als kurze gerade Stücke'] : []),
  ];
}

const imBereich = ({ system }: Land, feld: string, { minX, minY, maxX, maxY }: Bereich): string =>
  `<fes:BBOX><fes:ValueReference>${feld}</fes:ValueReference><gml:Envelope srsName="${system}"><gml:lowerCorner>${minX} ${minY}</gml:lowerCorner>` +
  `<gml:upperCorner>${maxX} ${maxY}</gml:upperCorner></gml:Envelope></fes:BBOX>`;

const NUMMERNTEXTE = ['ZAE_NEN', 'HNR', 'Pfeil'];

/** Flurstücke und Hausnummern, deren Text fehlt, und wo er stehen kann. Ganz innen fehlt keiner, dort ist er schon mitgekommen. */
function findeUnbeschriftete(objekte: NasObjekt[], bereich: Bereich): { unbeschriftet: Set<string>; textbereich: Bereich | undefined } {
  const beschriftet = new Set(objekte.filter(({ typ, felder }) => typ === 'AP_PTO' && ['ZAE_NEN', 'HNR'].includes(felder.art ?? ''))
    .flatMap(({ verweise }) => verweise.dientZurDarstellungVon ?? []));
  const unbeschriftet = new Set<string>();
  const lagen: Bereich[] = [];
  for (const objekt of objekte) {
    const ziele = objekt.typ === 'AX_Flurstueck' ? [objekt.id] : objekt.typ === 'AX_Gebaeude' ? objekt.verweise.zeigtAuf ?? [] : [];
    const fehlend = ziele.filter((id) => !beschriftet.has(id));
    if (fehlend.length === 0 || !ragtHinaus(objekt, bereich)) continue;
    fehlend.forEach((id) => unbeschriftet.add(id));
    lagen.push(lageVon(objekt));
  }
  const textbereich = {
    minX: Math.max(bereich.minX - TEXTRAND, Math.min(...lagen.map(({ minX }) => minX))),
    minY: Math.max(bereich.minY - TEXTRAND, Math.min(...lagen.map(({ minY }) => minY))),
    maxX: Math.min(bereich.maxX + TEXTRAND, Math.max(...lagen.map(({ maxX }) => maxX))),
    maxY: Math.min(bereich.maxY + TEXTRAND, Math.max(...lagen.map(({ maxY }) => maxY))),
  };
  return { unbeschriftet, textbereich: textbereich.minX < textbereich.maxX && textbereich.minY < textbereich.maxY ? textbereich : undefined };
}

const lageVon = ({ flaechen }: NasObjekt): Bereich => ausdehnung(flaechen.map(({ aussen }) => ({ ecken: aussen })));

const umfasst = ({ flaechen }: NasObjekt, ort: Punkt): boolean =>
  liegtInnen(ort, flaechen.flatMap(({ aussen, innen }) => [aussen, ...innen]).flatMap((ecken) => kantenVon({ ecken, geschlossen: true })));

function ragtHinaus(objekt: NasObjekt, bereich: Bereich): boolean {
  const { minX, minY, maxX, maxY } = lageVon(objekt);
  return minX < bereich.minX || minY < bereich.minY || maxX > bereich.maxX || maxY > bereich.maxY;
}

/** Auf ganze Meter und mit einem Meter Luft, denn runde Grenzen können etwas über ihre Ecken hinausreichen. */
const erweitere = (a: Bereich, b: Bereich): Bereich => ({
  minX: Math.min(a.minX, Math.floor(b.minX) - 1), minY: Math.min(a.minY, Math.floor(b.minY) - 1),
  maxX: Math.max(a.maxX, Math.ceil(b.maxX) + 1), maxY: Math.max(a.maxY, Math.ceil(b.maxY) + 1),
});

const abfrage = ({ system }: Land, art: Objektart, filter: string): string =>
  `<wfs:Query typeNames="adv:${art}" srsName="${system}"><fes:Filter>${filter}</fes:Filter></wfs:Query>`;

/** Kennungen, die in der Umgebung genannt werden, aber noch fehlen, nach den Objektarten, zu denen sie gehören können. */
function findeVerwiesene(objekte: NasObjekt[]): [Objektart, string[]][] {
  const vorhanden = new Set(objekte.map(({ id }) => id));
  const mitNummer = new Set<string>();
  const ohneNummer = new Set<string>();
  const grenzpunkte = new Set<string>();
  for (const { typ, verweise: { zeigtAuf = [], istTeilVon = [], dientZurDarstellungVon = [] } } of objekte) {
    if (typ === 'AX_Gebaeude') zeigtAuf.forEach((id) => mitNummer.add(id));
    if (typ === 'AX_Flurstueck') zeigtAuf.forEach((id) => ohneNummer.add(id));
    if (typ.startsWith('AX_Punktort')) istTeilVon.forEach((id) => grenzpunkte.add(id));
    // Texte beschriften auch Hausnummern ohne Gebäude und Straßen ohne eigenes Flurstück in der Umgebung.
    for (const id of dientZurDarstellungVon) {
      if (vorhanden.has(id)) continue;
      mitNummer.add(id);
      ohneNummer.add(id);
    }
  }
  const gesucht: [Objektart, Set<string>][] = [
    ['AX_LagebezeichnungMitHausnummer', mitNummer], ['AX_LagebezeichnungOhneHausnummer', ohneNummer], ['AX_Grenzpunkt', grenzpunkte],
  ];
  return gesucht.filter(([, ids]) => ids.size > 0).map(([art, ids]) => [art, [...ids]]);
}

const GEMEINDE = ['land', 'regierungsbezirk', 'kreis', 'gemeinde'];

/** Straßen und Gemeinden stehen nur als Schlüssel an der Lage, ihre Namen im Katalog. */
function findeNamen(lagen: NasObjekt[]): [Objektart, string][] {
  const filter = (teile: string[], pfad: string): string => {
    const schluessel = new Map(lagen
      .filter(({ felder }) => teile.every((teil) => felder[teil]))
      .map(({ felder }) => teile.map((teil) => felder[teil]!))
      .map((werte) => [werte.join('/'), werte]));
    const bedingungen = [...schluessel.values()].map((werte) => `<fes:And>${teile.map((teil, i) =>
      `<fes:PropertyIsEqualTo><fes:ValueReference>${pfad}/adv:${teil}</fes:ValueReference><fes:Literal>${werte[i]}</fes:Literal></fes:PropertyIsEqualTo>`,
    ).join('')}</fes:And>`);
    return bedingungen.length > 1 ? `<fes:Or>${bedingungen.join('')}</fes:Or>` : bedingungen.join('');
  };
  const gesucht: [Objektart, string][] = [
    ['AX_LagebezeichnungKatalogeintrag', filter([...GEMEINDE, 'lage'], 'adv:schluessel/adv:AX_VerschluesselteLagebezeichnung')],
    ['AX_Gemeinde', filter(GEMEINDE, 'adv:gemeindekennzeichen/adv:AX_Gemeindekennzeichen')],
  ];
  return gesucht.filter(([, bedingung]) => bedingung !== '');
}

/** Ohne Kürzel und Namensraum gilt das NAS-Format. */
export type Dienst = Pick<Land, 'url' | 'name' | 'format'> & Partial<Pick<Datendienst, 'kuerzel' | 'namensraum'>>;

/** Schickt alle Abfragen zusammen, `zusatz` gilt für alle. Bei Störungen gibt es einen zweiten Versuch. */
export async function sende(
  { url, name, format, kuerzel = 'adv', namensraum }: Dienst, abfragen: string[], hole: Hole, zusatz = '', vorgang: 'GetFeature' | 'GetPropertyValue' = 'GetFeature',
): Promise<string> {
  const body = `<wfs:${vorgang} service="WFS" version="2.0.0"${zusatz && ` ${zusatz}`} ` + 'xmlns:wfs="http://www.opengis.net/wfs/2.0" xmlns:fes="http://www.opengis.net/fes/2.0" ' +
    `xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:${kuerzel}="${namensraum ?? `http://www.adv-online.de/namespaces/adv/gid/${format ?? '7.1'}`}">${abfragen.join('')}</wfs:${vorgang}>`;
  for (let versuch = 1; ; versuch++) {
    try {
      // Mit der Angabe XML würde der Browser erst um Erlaubnis fragen, und das lässt der Dienst nicht zu.
      const antwort = await hole(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body, signal: AbortSignal.timeout(ZEITGRENZE) });
      if (!antwort.ok) throw new Error(`Status ${antwort.status}`);
      return await antwort.text();
    } catch (fehler) {
      if (versuch < VERSUCHE) continue;
      throw new Error(`Der Dienst für ${name} ist gerade nicht erreichbar. Prüfe die Internetverbindung und schalte ein VPN ab, manche Länder lassen es nicht zu. ` +
        'Sonst versuche es später noch einmal oder öffne eine eigene NAS-Datei.', { cause: fehler });
    }
  }
}

export const leserFuer = ({ format }: Land): NasLeser => new NasLeser({ auchFormat6: format === '6.0' });

/** Angabe am Anfang der Antwort, sie gilt für alle Abfragen zusammen. */
export const angabe = (xml: string, name: string): string | undefined => new RegExp(`\\b${name}="([^"]*)"`).exec(xml.slice(0, 5000))?.[1];

/** So viele Objekte sind angekommen. Hamburg nennt immer 0, deshalb wird dann nachgezählt. Sammlungen in der Sammlung zählen nicht. */
export function geliefert(xml: string): string | undefined {
  const genannt = angabe(xml, 'numberReturned');
  if (genannt !== '0' || angabe(xml, 'numberMatched') !== 'unknown') return genannt;
  return String(xml.match(/<wfs:member>\s*<(?!wfs:)/g)?.length ?? 0);
}

/** Nimmt die Antwort Stück für Stück an und deutet sie am Ende. */
interface Leser<T> {
  schreibe(stueck: string): void;
  beende(): T;
}

export async function frageVollstaendig<T>(dienst: Dienst, abfragen: string[], hole: Hole, leser: Leser<T>): Promise<T> {
  const xml = await sende(dienst, abfragen, hole);
  // Manche Dienste nennen die Gesamtzahl nur, wenn man sie einzeln danach fragt.
  const gefunden = angabe(xml, 'numberMatched') === 'unknown'
    ? angabe(await sende(dienst, abfragen, hole, 'resultType="hits"'), 'numberMatched') : angabe(xml, 'numberMatched');
  return lies(leser, xml, gefunden);
}

/** `gefunden` ist die Zahl der Objekte, die der Dienst dazu hat. */
function lies<T>(leser: Leser<T>, xml: string, gefunden: string | undefined): T {
  const vollstaendig = gefunden === geliefert(xml) && (/<\/[\w:]+>\s*$/.test(xml.slice(-200)) || /^[^<]*(<\?[^<]*)?<[\w:]*FeatureCollection\s[^<]*\/>\s*$/.test(xml));
  try {
    if (!vollstaendig) throw new Error('gekürzt');
    leser.schreibe(xml);
    return leser.beende();
  } catch (fehler) {
    if (vollstaendig && !/unvollständig/.test((fehler as Error).message)) throw fehler;
    throw new Error('Die Antwort des Landesdienstes ist nicht vollständig. Versuche es noch einmal oder wähle eine kleinere Umgebung.', { cause: fehler });
  }
}
