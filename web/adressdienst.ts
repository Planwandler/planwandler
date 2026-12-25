/** Findet zu einer eingetippten Adresse das Haus in Nordrhein-Westfalen. Kommt ohne Browser aus, damit es sich testen lässt. */
import type { Adresse } from '../src/plan/adressen.ts';
import { LAENDER } from './laender.ts';
import { bezeichne, suche, vereinfache } from './suche.ts';

const DIENST = LAENDER.NW.adressdienst;
/** Dasselbe System wie beim Laden der Umgebung. */
const SYSTEM = 'http://www.opengis.net/def/crs/EPSG/0/25832';
const ZEITGRENZE = 20_000;
/** In Köln haben rund 4000 Häuser dieselbe Nummer. */
const HOECHSTENS = 10_000;
/** Mehr Vorschläge liest niemand, der Ort grenzt sie ein. */
const VORSCHLAEGE = 50;

type Hole = (adresse: string, anfrage: { signal: AbortSignal }) => Promise<Response>;

export interface Fund {
  /** Nur wenn die Eingabe genau ein Haus meint. */
  genau: Adresse | undefined;
  vorschlaege: Adresse[];
}

interface Eingabe {
  strasse: string;
  nummer: string;
  zusatz: string;
  /** Leer, wenn keiner angegeben ist. */
  ort: string;
}

/** Versteht „Straße Nummer, Ort“ und „Ort, Straße Nummer“, mit und ohne Postleitzahl. */
export function zerlege(eingabe: string, beispiel: string = LAENDER.NW.beispiel): Eingabe {
  // Der Dienst kennt keine Postleitzahlen.
  const text = eingabe.replace(/\b\d{5}\b/g, ' ').replace(/\s+/g, ' ').trim();
  const teile = /^(.*?)(\d{1,4})(?:\s?-\s?\d+)?(?:\s?([a-z])(?!\p{L}))?(?=[\s,]|$)(.*)$/iu.exec(text);
  if (!teile) throw new Error(`Bitte auch die Hausnummer angeben, zum Beispiel „${beispiel}“.`);
  const stuecke = (teil: string): string[] => teil.split(',').map((stueck) => stueck.trim()).filter(Boolean);
  const davor = stuecke(teile[1]!);
  const strasse = davor.pop();
  if (!strasse) throw new Error(`Bitte auch die Straße angeben, zum Beispiel „${beispiel}“.`);
  const ort = davor[0] ?? stuecke(teile[4]!)[0] ?? '';
  return { strasse, nummer: teile[2]!, zusatz: (teile[3] ?? '').toLowerCase(), ort };
}

export async function findeHaus(eingabe: string, hole: Hole): Promise<Fund> {
  const zerlegt = zerlege(eingabe);
  const { strasse, nummer, zusatz, ort } = zerlegt;
  if (!ort) {
    const ueberall = waehleAus(await frageLandesweit(strasse, nummer, hole), zerlegt);
    const gleiche = ueberall.filter((haus) => istGenau(haus, zerlegt));
    if (gleiche.length === 1) return { genau: gleiche[0], vorschlaege: [] };
    if (ueberall.length > 0) return { genau: undefined, vorschlaege: gleiche.length > 0 ? gleiche : ueberall };
    throw new Error(`„${strasse} ${nummer}${zusatz}“ ist in Nordrhein-Westfalen nicht zu finden. Bitte den Ort hinter die Hausnummer schreiben, ` +
      'zum Beispiel „Hohe Str. 7, Köln“.');
  }
  let haeuser: Adresse[] = [];
  // Die Straße wird erst auf dem Gerät gesucht. So sind Tippfehler erlaubt.
  for (const name of schreibweisen(ort)) {
    haeuser = await frage({ gmd: `${name}*`, hnr: nummer }, hole);
    if (haeuser.length > 0) break;
  }
  if (haeuser.length === 0) {
    throw new Error(`„${ort}“ mit einer Hausnummer ${nummer} ist in Nordrhein-Westfalen nicht zu finden. Gib den Namen der Gemeinde an, ` +
      'nicht den Ortsteil. Für andere Bundesländer brauchst du eine eigene NAS-Datei.');
  }

  const gleich = haeuser.filter((haus) => istGenau(haus, zerlegt));
  const imOrt = gleich.filter(({ gemeinde }) => vereinfache(gemeinde!) === vereinfache(ort));
  const [genau, weiteres] = imOrt.length > 0 ? imOrt : gleich;
  if (genau && !weiteres) return { genau, vorschlaege: [] };

  const passend = gleich.length > 0 ? gleich : [`${strasse} ${nummer}${zusatz}`, `${strasse} ${nummer}`].map((text) => suche(haeuser, text)).find(({ length }) => length > 0);
  const vorschlaege = passend ?? aehnliche(haeuser, strasse);
  if (vorschlaege.length === 0) throw new Error(`„${strasse} ${nummer}${zusatz}“ ist in ${ort} nicht zu finden. Bitte die Schreibweise prüfen.`);
  return { genau: undefined, vorschlaege };
}

const istGenau = (haus: Adresse, { strasse, nummer, zusatz }: Eingabe): boolean =>
  vereinfache(haus.strasse) === vereinfache(strasse) && haus.hausnummer === nummer + zusatz;

/** Schlägt beim Tippen Häuser im ganzen Land vor, sobald Straße und Hausnummer da sind. Störungen meldet erst die richtige Suche. */
export function richteHaeuserEin(hole: Hole): (eingabe: string) => Promise<Adresse[]> {
  // Der Ort wird auf dem Gerät eingegrenzt. Während man ihn tippt, bleibt die Anfrage dieselbe.
  let letzte: { frage: string; haeuser: Promise<Adresse[]> } | undefined;
  return async (eingabe) => {
    try {
      const zerlegt = zerlege(eingabe);
      const { strasse, nummer, zusatz, ort } = zerlegt;
      const frage = `${vereinfache(strasse)} ${nummer}`;
      if (letzte?.frage !== frage) letzte = { frage, haeuser: frageLandesweit(strasse, nummer, hole) };
      const haeuser = await letzte.haeuser;
      const treffer = waehleAus(haeuser, zerlegt);
      // In „Hauptstr. 7 b“ kann das b auch der Anfang des Ortes sein.
      return treffer.length === 0 && zusatz && !ort ? waehleAus(haeuser, { ...zerlegt, zusatz: '', ort: zusatz }) : treffer;
    } catch {
      letzte = undefined;
      return [];
    }
  };
}

/** Das genaue Haus zuerst, dann nach Orten. */
function waehleAus(haeuser: Adresse[], eingabe: Eingabe): Adresse[] {
  const [strasse, nummer, ort] = [vereinfache(eingabe.strasse), eingabe.nummer + eingabe.zusatz, vereinfache(eingabe.ort)];
  const rang = (haus: Adresse): number => (vereinfache(haus.strasse) === strasse ? 0 : 2) + (haus.hausnummer === nummer ? 0 : 1);
  return haeuser
    .filter((haus) => vereinfache(haus.strasse).startsWith(strasse) && haus.hausnummer.startsWith(nummer) && vereinfache(haus.gemeinde!).startsWith(ort))
    .sort((a, b) => rang(a) - rang(b) || a.gemeinde!.localeCompare(b.gemeinde!, 'de') || bezeichne(a).localeCompare(bezeichne(b), 'de', { numeric: true }))
    .slice(0, VORSCHLAEGE);
}

/** Findet „Hauptstr.“, „Hauptstraße“ und „Haupt Straße“ mit einer Anfrage. */
async function frageLandesweit(strasse: string, nummer: string, hole: Hole): Promise<Adresse[]> {
  const stamm = strasse.replace(/[\s-]*str(\.|a(ß|ss)e)?$/i, '');
  if (stamm.length < 2) return [];
  for (const name of schreibweisen(stamm)) {
    const haeuser = await frage({ str: `${name}*${stamm === strasse ? '' : 'tr*'}`, hnr: nummer }, hole);
    if (haeuser.length > 0) return haeuser;
  }
  return [];
}

/** Der Dienst achtet auf Großschreibung. Umschriebene Umlaute kommen erst danach, denn „Soest“ schreibt sich wirklich so. */
function schreibweisen(name: string): string[] {
  const gross = name.replaceAll('*', '').toLowerCase()
    .replace(/(^|[\s(-])(\p{L}+)/gu, (_, davor: string, wort: string) =>
      davor + (davor && ['an', 'der', 'die', 'das', 'den', 'dem', 'des', 'am', 'im', 'in', 'auf', 'bei', 'zu', 'zum', 'zur', 'von', 'vom', 'vor', 'und'].includes(wort) ? wort : wort[0]!.toUpperCase() + wort.slice(1)));
  return [...new Set([gross, mitUmlauten(gross)])];
}

const UMLAUTE: Record<string, string> = { ae: 'ä', oe: 'ö', ue: 'ü', Ae: 'Ä', Oe: 'Ö', Ue: 'Ü' };
export const mitUmlauten = (text: string): string => text.replace(/[AOUaou]e/g, (laut) => UMLAUTE[laut]!);

interface Gebaeudereferenz {
  geometry: { coordinates: [number, number] };
  properties: { str: string; hnr: string; adz: string; gmd: string };
}

async function frage(gesucht: Record<string, string>, hole: Hole): Promise<Adresse[]> {
  let features: Gebaeudereferenz[];
  try {
    const angaben = new URLSearchParams({ f: 'json', crs: SYSTEM, limit: String(HOECHSTENS), ...gesucht });
    const antwort = await hole(`${DIENST}?${angaben}`, { signal: AbortSignal.timeout(ZEITGRENZE) });
    if (!antwort.ok) throw new Error(`Status ${antwort.status}`);
    ({ features } = await antwort.json() as { features: Gebaeudereferenz[] });
  } catch (fehler) {
    // Den genauen Grund erfährt eine Webseite nicht. Der Dienst weist manche Browser ab.
    throw new Error('Die Adresssuche des Landes ist von diesem Browser aus nicht erreichbar. Prüfe die Internetverbindung, schalte ein VPN ab oder nimm einen anderen ' +
      'Browser, zum Beispiel Edge oder Firefox. Manche Browser und Firmennetze sind gesperrt. Eine eigene NAS-Datei kannst du trotzdem öffnen.', { cause: fehler });
  }
  return features.map(({ geometry: { coordinates: [x, y] }, properties: { str, hnr, adz, gmd } }) => ({
    strasse: str, hausnummer: hnr + (adz ?? '').toLowerCase(), gemeinde: gmd, ort: { minX: x, minY: y, maxX: x, maxY: y }, umrisse: [],
  }));
}

/** Straßen, die sich höchstens um zwei Buchstaben unterscheiden, die ähnlichste zuerst. */
function aehnliche(haeuser: Adresse[], strasse: string): Adresse[] {
  const gesucht = vereinfache(strasse);
  return haeuser
    .map((haus) => ({ haus, abstand: unterschied(gesucht, vereinfache(haus.strasse)) }))
    .filter(({ abstand }) => abstand <= 2)
    .sort((a, b) => a.abstand - b.abstand)
    .slice(0, 8)
    .map(({ haus }) => haus);
}

/** Wie viele Buchstaben man einfügen, löschen oder ersetzen muss (Levenshtein-Abstand). */
function unterschied(a: string, b: string): number {
  let zeile = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const neu = [i];
    for (let j = 1; j <= b.length; j++) {
      neu.push(Math.min(zeile[j]! + 1, neu[j - 1]! + 1, zeile[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    }
    zeile = neu;
  }
  return zeile[b.length]!;
}
