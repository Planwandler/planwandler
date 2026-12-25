/** Schlägt Straßen aus dem Verzeichnis des Landes vor, solange die Hausnummer noch fehlt. Kommt ohne Browser aus, damit es sich testen lässt. */
import type { NasObjekt } from '../src/nas/leser.ts';
import { mitUmlauten } from './adressdienst.ts';
import type { Land } from './laender.ts';
import { leserFuer, sende, type Hole } from './landesdienst.ts';
import type { Ortsverzeichnis, Strassenauszug } from './ortsverzeichnis.ts';
import { vereinfache, type Vorschlag } from './suche.ts';

/** Bei weniger Buchstaben passt fast alles. */
const MINDESTENS = 3;
/** So viele Einträge kommen noch schnell an. */
const HOECHSTENS = 1000;
const VORSCHLAEGE = 50;
/** Bis hierhin steht der Ort gleich dabei, darüber kommen erst die Straßennamen. */
const MIT_ORT = 8;

export interface Strasse {
  name: string;
  gemeinde: string;
  schluessel: { land: string; regierungsbezirk: string; kreis: string; gemeinde: string; lage: string };
}

interface Auszug extends Strassenauszug {
  gesucht: string;
}

const schluessel = ({ felder }: NasObjekt): string => [felder.land, felder.regierungsbezirk, felder.kreis, felder.gemeinde].join('/');

export interface Vorschlaege {
  schlageVor(eingabe: string): Promise<Vorschlag[]>;
  /** Holt die Ortsnamen, bevor der erste Buchstabe getippt ist. */
  bereiteVor(): void;
}

export interface Strassensuche extends Vorschlaege {
  /** Straßen, die so anfangen. Ein leerer Ort heißt: überall. */
  findeStrassen(strasse: string, ort: string): Promise<Strasse[]>;
}

/** Ohne `verzeichnis` kommen die Straßen aus dem Katalog des Katasters. */
export function richteStrassenEin(land: Land, hole: Hole, verzeichnis?: Ortsverzeichnis): Strassensuche {
  let gemeinden: Promise<Map<string, string>> | undefined;
  let letzter: Auszug | undefined;

  async function ladeGemeinden(): Promise<Map<string, string>> {
    const { objekte } = lies(land, await sende(land, [abfrage('AX_Gemeinde', ['bezeichnung', 'gemeindekennzeichen'])], hole));
    // Aus „Schwerin, Landeshauptstadt“ wird „Schwerin“, aus „Stadt Dresden“ wird „Dresden“, aus „Stadtgemeinde Bremen“ wird „Bremen“.
    return new Map(objekte.map((objekt) =>
      [schluessel(objekt), (objekt.felder.bezeichnung ?? '').replace(/,.*/, '').replace(/^Stadt(gemeinde)? /, '')]));
  }

  /** Die Ortsnamen ändern sich nicht, einmal reicht. */
  const holeGemeinden = (): Promise<Map<string, string>> => gemeinden ??= ladeGemeinden().catch((fehler: unknown) => {
    gemeinden = undefined;
    throw fehler;
  });

  /** Auch laufende Anfragen zählen, denn manche Dienste brauchen länger, als jemand zum Weitertippen braucht. */
  const gemerkt = new Map<string, { gesucht: string; ort: string; antwort: Promise<Strassenauszug> }>();

  async function findeImVerzeichnis({ holeStrassen }: Ortsverzeichnis, gesucht: string, ort: string): Promise<Strassenauszug> {
    const kennung = `${gesucht}/${ort}`.toLowerCase();
    for (const [bekannte, bisher] of gemerkt) {
      if (!vereinfache(gesucht).startsWith(vereinfache(bisher.gesucht)) || !vereinfache(ort).startsWith(vereinfache(bisher.ort))) continue;
      const auszug = await bisher.antwort;
      if (auszug.vollstaendig || bekannte === kennung) return auszug;
    }
    const antwort = holeStrassen(schreibweisen(gesucht), ort);
    gemerkt.set(kennung, { gesucht, ort, antwort });
    antwort.catch(() => gemerkt.delete(kennung));
    return antwort;
  }

  async function finde(gesucht: string, ort: string): Promise<Strassenauszug> {
    if (verzeichnis) return findeImVerzeichnis(verzeichnis, gesucht, ort);
    // Enthält der letzte Auszug alles zum Wortanfang, steht auch das Ende darin.
    if (letzter?.vollstaendig && vereinfache(gesucht).startsWith(vereinfache(letzter.gesucht))) return letzter;
    for (const name of schreibweisen(gesucht)) {
      const [antwort, orte] = await Promise.all([sende(land, [abfrage('AX_LagebezeichnungKatalogeintrag', ['bezeichnung', 'schluessel'], musterZu(name))], hole, `count="${HOECHSTENS}"`), holeGemeinden()]);
      const { objekte, vollstaendig } = lies(land, antwort);
      const strassen = objekte.flatMap((objekt) => {
        const gemeinde = orte.get(schluessel(objekt));
        const { bezeichnung, land: bundesland = '', regierungsbezirk = '', kreis = '', gemeinde: nummer = '', lage = '' } = objekt.felder;
        return bezeichnung && gemeinde
          ? [{ name: bezeichnung, gemeinde, schluessel: { land: bundesland, regierungsbezirk, kreis, gemeinde: nummer, lage } }] : [];
      });
      if (strassen.length > 0) {
        letzter = { gesucht, strassen, vollstaendig };
        return letzter;
      }
    }
    return { strassen: [], vollstaendig: true };
  }

  async function schlageVor(eingabe: string): Promise<Vorschlag[]> {
    try {
      for (const [strasse, ort] of deute(eingabe)) {
        if (vereinfache(strasse).length < MINDESTENS || strasse.length < MINDESTENS) continue;
        const { strassen, vollstaendig } = await finde(strasse, ort);
        const vorschlaege = ordne(strassen, strasse, ort, vollstaendig, /\s$/.test(eingabe));
        if (vorschlaege.length > 0) return vorschlaege;
      }
    } catch {
      // Störungen meldet erst die richtige Suche.
    }
    return [];
  }

  return {
    schlageVor,
    bereiteVor() {
      if (verzeichnis) verzeichnis.bereiteVor();
      else holeGemeinden().catch(() => {});
    },
    async findeStrassen(strasse, ort) {
      if (vereinfache(strasse).length < MINDESTENS) return [];
      return passende((await finde(strasse, ort)).strassen, strasse, ort);
    },
  };
}

const schreibweisen = (gesucht: string): string[] => [...new Set([gesucht, mitUmlauten(gesucht), mitUmlauten(gesucht).replaceAll('ss', 'ß')])];

/** Diese Zeichen haben in der Anfrage an den Dienst eine eigene Bedeutung. */
export const bereinige = (eingabe: string): string => eingabe.replace(/[*?!<>&"]/g, '');

/** Mögliche Lesarten als Straße und Ort, die wahrscheinlichste zuerst. */
function deute(eingabe: string): [strasse: string, ort: string][] {
  const text = bereinige(eingabe.replace(/\b\d{5}\b/g, ' ')).replace(/\s+/g, ' ').trim();
  const [links = '', rechts = ''] = text.split(',').map((teil) => teil.trim()).filter(Boolean);
  if (rechts) return [[links, rechts], [rechts, links]];
  const [, strasse, ort] = /^(.*str(?:\.|a(?:ß|ss)e)?) (.+)$/i.exec(links) ?? [];
  return strasse && ort ? [[links, ''], [strasse, ort]] : [[links, '']];
}

/** Findet „Hauptstr.“, „Hauptstraße“ und „Haupt Straße“, auch wenn das Wort erst angefangen ist. Statt eines Bindestrichs geht auch ein Leerzeichen. */
export function musterZu(name: string): string {
  const stamm = /^(.{2,}?)[\s-]*str(\.|a(ß|ss?)?e?)?$/i.exec(name)?.[1];
  // „Schloss“ heißt auf alten Schildern „Schloß“. Weiter vorn im Wort passte sonst zu viel.
  return `${(stamm ?? name).replace(/(?<=^.{4,})(ß|ss)/g, '*').replace(/[\s-]+/g, '?')}*${stamm ? 'tr*' : ''}`;
}

/** „Hauptstra“ meint schon „Hauptstraße“. */
const wortanfang = (gesucht: string): string => vereinfache(gesucht.replace(/stra(ß|ss?)?$/i, 'str'));

const passende = (strassen: Strasse[], gesucht: string, ort: string): Strasse[] => strassen
  // „Castr“ soll nicht nur „Castr.“, sondern auch „Castroper“ finden.
  .filter(({ name, gemeinde }) => (vereinfache(name).startsWith(wortanfang(gesucht)) || name.toLowerCase().startsWith(gesucht.toLowerCase()))
    && vereinfache(gemeinde).startsWith(vereinfache(ort)));

function ordne(strassen: Strasse[], gesucht: string, ort: string, vollstaendig: boolean, fertigGetippt: boolean): Vorschlag[] {
  const anfang = wortanfang(gesucht);
  const passend = new Map(passende(strassen, gesucht, ort)
    .map((strasse) => [vereinfache(`${strasse.name},${strasse.gemeinde}`), strasse]));
  const nachNamen = new Map<string, Strasse[]>();
  for (const strasse of passend.values()) {
    const name = vereinfache(strasse.name);
    nachNamen.set(name, [...nachNamen.get(name) ?? [], strasse]);
  }
  const rang = ({ name }: Strasse): number => vereinfache(name) === anfang ? 0 : 1;
  // Bei „Hau“ ist eher die Hauptstraße gemeint als die wenigen Straßen, die wirklich so heißen.
  const genau = nachNamen.get(anfang)?.length ?? 0;
  const gemeint = genau > 0 && (fertigGetippt || [...nachNamen.values()].every(({ length }) => length <= genau));
  if (ort || gemeint || passend.size <= MIT_ORT) {
    return [...passend.values()]
      .sort((a, b) => rang(a) - rang(b) || a.gemeinde.localeCompare(b.gemeinde, 'de') || a.name.localeCompare(b.name, 'de'))
      .slice(0, VORSCHLAEGE).map(mitOrt);
  }
  return [...nachNamen.values()]
    .sort((a, b) => b.length - a.length || a[0]!.name.localeCompare(b[0]!.name, 'de'))
    .slice(0, VORSCHLAEGE)
    .map((gleiche) => {
      if (gleiche.length === 1 && vollstaendig) return mitOrt(gleiche[0]!);
      // Die ausgeschriebene Form ist am besten zu lesen.
      const name = gleiche.map((strasse) => strasse.name).reduce((a, b) => b.length > a.length ? b : a);
      const text = `${name} `;
      return { text: name, angabe: vollstaendig ? `in ${gleiche.length} Orten` : undefined, eingabe: { text, schreibmarke: text.length, weiter: true } };
    });
}

/** Zwischen Straße und Ort fehlt noch die Hausnummer. */
const mitOrt = ({ name, gemeinde }: Strasse): Vorschlag =>
  ({ text: `${name}, ${gemeinde}`, eingabe: { text: `${name} , ${gemeinde}`, schreibmarke: name.length + 1, weiter: false } });

const abfrage = (art: string, felder: string[], muster?: string): string =>
  `<wfs:Query typeNames="adv:${art}">${felder.map((feld) => `<wfs:PropertyName>adv:${feld}</wfs:PropertyName>`).join('')}` +
  (muster ? '<fes:Filter><fes:PropertyIsLike wildCard="*" singleChar="?" escapeChar="!" matchCase="false">' +
    `<fes:ValueReference>adv:bezeichnung</fes:ValueReference><fes:Literal>${muster}</fes:Literal></fes:PropertyIsLike></fes:Filter>` : '') + '</wfs:Query>';

function lies(land: Land, xml: string): { objekte: NasObjekt[]; vollstaendig: boolean } {
  const leser = leserFuer(land);
  leser.schreibe(xml);
  const [gefunden, geliefert] = ['numberMatched', 'numberReturned'].map((name) => new RegExp(`\\b${name}="(\\w+)"`).exec(xml.slice(0, 5000))?.[1]);
  // Nennt der Dienst keine Gesamtzahl, ist die Antwort nur an der Obergrenze gekürzt.
  return { objekte: leser.beende().objekte, vollstaendig: gefunden === 'unknown' ? Number(geliefert) < HOECHSTENS : gefunden === geliefert };
}
