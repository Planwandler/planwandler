/**
 * Adresssuche für Länder ohne eigenen Adressdienst: Straßen, Hausnummern und Lage kommen aus dem Kataster.
 * Kommt ohne Browser aus, damit es sich testen lässt.
 */
import { punktIn, type Punkt } from '../src/nas/geometrie.ts';
import type { NasObjekt } from '../src/nas/leser.ts';
import type { Adresse } from '../src/plan/adressen.ts';
import { zerlege } from './adressdienst.ts';
import type { Land } from './laender.ts';
import { leserFuer, sende, type Hole } from './landesdienst.ts';
import { richteOrtsverzeichnisEin } from './ortsverzeichnis.ts';
import { bereinige, richteStrassenEin, type Strasse, type Vorschlaege } from './strassen.ts';
import { alsVorschlag, bezeichne, vereinfache, type Vorschlag } from './suche.ts';

/** Die Hausnummern so vieler Straßen kommen noch schnell an, bei mehr wird erst der Ort gebraucht. */
const HOECHSTENS = 20;
const VORSCHLAEGE = 50;

/** Ein Haus, dessen Lage meist noch nicht geholt ist. */
export interface Haus {
  strasse: string;
  hausnummer: string;
  gemeinde: string;
  /** Kennung der Hausnummer im Kataster. */
  kennung: string;
  /** Kennungen, falls der Dienst sie an der Hausnummer nennt. */
  gebaeude: string | undefined;
  flurstueck: string | undefined;
  schluessel: Strasse['schluessel'];
  /** Falls die Lage schon bekannt ist. */
  lage?: Punkt;
  /** Unterscheidet Häuser, die im Ort dieselbe Adresse haben. */
  ortsteil?: string;
}

export interface Haussuche extends Vorschlaege {
  /** `genau` nur, wenn die Eingabe ein einziges Haus meint. */
  findeHaus(eingabe: string): Promise<{ genau: Haus | undefined; vorschlaege: Haus[] }>;
  holeLage(haus: Haus): Promise<Adresse>;
}

export function richteHaussucheEin(land: Land, hole: Hole): Haussuche {
  const verzeichnis = land.vereinfacht && richteOrtsverzeichnisEin(land, hole);
  const { schlageVor: schlageStrassenVor, findeStrassen, bereiteVor } = richteStrassenEin(land, hole, verzeichnis);
  /** Hausnummern je Straße. Beim Weitertippen bleiben es meist dieselben Straßen. */
  const bekannt = new Map<string, Promise<Haus[]>>();

  const frage = async (art: string, filter: string, url = land.url): Promise<NasObjekt[]> => {
    const leser = leserFuer(land);
    leser.schreibe(await sende({ ...land, url }, [`<wfs:Query typeNames="adv:${art}" srsName="${land.system}"><fes:Filter>${filter}</fes:Filter></wfs:Query>`], hole));
    return leser.beende().objekte;
  };

  async function holeAusKataster(strassen: Strasse[]): Promise<Haus[]> {
    const bedingungen = strassen.map(({ schluessel }) => istStrasse(schluessel, LAGE, 'lage'));
    const objekte = await frage('AX_LagebezeichnungMitHausnummer', bedingungen.length > 1 ? `<fes:Or>${bedingungen.join('')}</fes:Or>` : bedingungen[0]!, land.verweisdienst);
    return strassen.flatMap(({ name, gemeinde, schluessel }) => objekte
      .filter(({ felder }) => felder.hausnummer && kennzeichne(schluesselVon(felder)) === kennzeichne(schluessel))
      .map((objekt) => ({
        strasse: name, hausnummer: objekt.felder.hausnummer!, gemeinde, kennung: objekt.id, schluessel,
        gebaeude: objekt.verweise.beziehtSichAuf?.[0], flurstueck: objekt.verweise.gehoertZu?.[0],
      })));
  }

  async function holeHaeuser(strassen: Strasse[]): Promise<Haus[]> {
    const fehlend = strassen.filter((strasse) => !bekannt.has(kennzeichne(strasse.schluessel)));
    if (fehlend.length > 0) {
      const antwort = (verzeichnis?.holeHaeuser ?? holeAusKataster)(fehlend);
      for (const { schluessel } of fehlend) {
        const id = kennzeichne(schluessel);
        const haeuser = antwort.then((alle) => alle.filter((haus) => kennzeichne(haus.schluessel) === id));
        bekannt.set(id, haeuser);
        haeuser.catch(() => bekannt.delete(id));
      }
    }
    return (await Promise.all(strassen.map(({ schluessel }) => bekannt.get(kennzeichne(schluessel))!))).flat();
  }

  async function schlageHaeuserVor(eingabe: string): Promise<Vorschlag[]> {
    const { strasse, nummer, zusatz, ort } = zerlege(eingabe);
    const strassen = await findeStrassen(strasse, ort);
    const genaue = strassen.filter(({ name }) => vereinfache(name) === vereinfache(strasse));
    if (genaue.length === 0) {
      // Zahlen können auch zum Straßennamen gehören.
      const andere = await schlageStrassenVor(eingabe);
      if (andere.length > 0) return andere;
    }
    const gemeint = genaue.length > 0 ? genaue : strassen;
    if (gemeint.length > HOECHSTENS) return nenneOrte(gemeint, nummer + zusatz);
    const haeuser = await holeHaeuser(gemeint);
    let treffer = waehleAus(haeuser, nummer, zusatz);
    // In „Hauptstr. 7 b“ kann das b auch der Anfang des Ortes sein.
    if (treffer.length === 0 && zusatz && !ort) treffer = waehleAus(haeuser, nummer, '').filter(({ gemeinde }) => vereinfache(gemeinde).startsWith(zusatz));
    return treffer.slice(0, VORSCHLAEGE).map((haus) => alsVorschlag(haus));
  }

  return {
    bereiteVor,

    async schlageVor(roh) {
      const eingabe = bereinige(roh);
      // Ohne Hausnummer geht es um die Straße.
      if (!/\d/.test(eingabe.replace(/\b\d{5}\b/g, ''))) return schlageStrassenVor(eingabe);
      try {
        return await schlageHaeuserVor(eingabe);
      } catch {
        // Störungen meldet erst die richtige Suche.
        return [];
      }
    },

    async findeHaus(eingabe) {
      const { strasse, nummer, zusatz, ort } = zerlege(bereinige(eingabe), land.beispiel);
      const alle = await findeStrassen(strasse, ort);
      if (alle.length === 0) throw new Error(`„${strasse}“ ist in ${ort || land.name} nicht zu finden. Bitte die Schreibweise prüfen und als Ort die Gemeinde angeben, nicht den Ortsteil.`);
      const strassen = bevorzuge(bevorzuge(alle, ({ name }) => vereinfache(name) === vereinfache(strasse)), ({ gemeinde }) => vereinfache(gemeinde) === vereinfache(ort));
      if (strassen.length > HOECHSTENS) {
        const orte = new Set(strassen.map(({ gemeinde }) => gemeinde)).size;
        throw new Error(`„${strasse}“ gibt es in ${orte} Orten. Bitte den Ort hinter die Hausnummer schreiben.`);
      }
      const haeuser = await holeHaeuser(strassen);
      const genaue = waehleAus(haeuser, nummer, zusatz).filter(({ hausnummer }) => vereinfache(hausnummer) === nummer + zusatz);
      const [genau, weiteres] = genaue;
      if (genau && !weiteres) return { genau, vorschlaege: [] };
      const vorschlaege = genau ? genaue : waehleAus(haeuser, nummer, '');
      if (vorschlaege.length === 0) throw new Error(`In „${strasse}“${ort && `, ${ort}`} ist die Hausnummer ${nummer}${zusatz} nicht zu finden.`);
      return { genau: undefined, vorschlaege: vorschlaege.slice(0, VORSCHLAEGE) };
    },

    async holeLage({ strasse, hausnummer, gemeinde, kennung, schluessel, gebaeude, flurstueck, lage }) {
      const ort = lage || land.vereinfacht ? lage : land.verweisdienst
        ? await ausKennung('AX_Gebaeude', gebaeude) ?? await ausKennung('AX_Flurstueck', flurstueck)
        : (land.gebaeudeadressen ? await ausGebaeudeadresse() : undefined)
          ?? await ausFlaeche('AX_Gebaeude', 'zeigtAuf') ?? await ausFlaeche('AX_Flurstueck', 'weistAuf');
      if (!ort) throw new Error(`Zu „${bezeichne({ strasse, hausnummer, gemeinde })}“ kennt der Dienst des Landes keine Lage. Versuche es mit einem Nachbarhaus.`);
      return { strasse, hausnummer, gemeinde, ort: { minX: ort.x, minY: ort.y, maxX: ort.x, maxY: ort.y }, umrisse: [] };

      async function ausGebaeudeadresse(): Promise<Punkt | undefined> {
        const nummer = /^\d+/.exec(hausnummer)?.[0];
        if (!nummer) return undefined;
        const adressen = await frage('AX_GeoreferenzierteGebaeudeadresse', istStrasse(schluessel, '', 'strassenschluessel', gleich('adv:hausnummer', nummer)));
        return adressen.find(({ felder }) => vereinfache(`${felder.hausnummer}${felder.adressierungszusatz ?? ''}`) === vereinfache(hausnummer))?.punkte[0];
      }

      async function ausKennung(art: string, id: string | undefined): Promise<Punkt | undefined> {
        const [objekt] = id ? await frage(art, `<fes:ResourceId rid="${id}"/>`) : [];
        return objekt && punktIn(objekt);
      }

      async function ausFlaeche(art: string, verweis: string): Promise<Punkt | undefined> {
        const [objekt] = await frage(art, gleich(`adv:${verweis}/@xlink:href`, `urn:adv:oid:${kennung}`));
        return objekt && punktIn(objekt);
      }
    },
  };
}

const LAGE = 'adv:lagebezeichnung/adv:AX_Lagebezeichnung/adv:verschluesselt/adv:AX_VerschluesselteLagebezeichnung/';

const schluesselVon = ({ land = '', regierungsbezirk = '', kreis = '', gemeinde = '', lage = '' }: NasObjekt['felder']): Strasse['schluessel'] =>
  ({ land, regierungsbezirk, kreis, gemeinde, lage });
const kennzeichne = ({ land, regierungsbezirk, kreis, gemeinde, lage }: Strasse['schluessel']): string => [land, regierungsbezirk, kreis, gemeinde, lage].join('/');

const gleich = (pfad: string, wert: string): string =>
  `<fes:PropertyIsEqualTo><fes:ValueReference xmlns:xlink="http://www.w3.org/1999/xlink">${pfad}</fes:ValueReference><fes:Literal>${wert}</fes:Literal></fes:PropertyIsEqualTo>`;

/** Der Straßenschlüssel heißt je nach Objektart anders. */
const istStrasse = ({ lage, ...gemeinde }: Strasse['schluessel'], pfad: string, lagefeld: string, dazu = ''): string =>
  `<fes:And>${Object.entries({ ...gemeinde, [lagefeld]: lage }).filter(([, wert]) => wert).map(([feld, wert]) => gleich(`${pfad}adv:${feld}`, wert)).join('')}${dazu}</fes:And>`;

/** Nur die passenden, falls es welche gibt, sonst alle. */
function bevorzuge<T>(alle: T[], passt: (eintrag: T) => boolean): T[] {
  const passend = alle.filter(passt);
  return passend.length > 0 ? passend : alle;
}

/** Zu „7“ auch „7 a“, aber nicht „70“. Die genaue Nummer steht vorn. */
function waehleAus(haeuser: Haus[], nummer: string, zusatz: string): Haus[] {
  const rang = ({ hausnummer }: Haus): number => vereinfache(hausnummer) === nummer + zusatz ? 0 : 1;
  return haeuser
    .filter(({ hausnummer }) => {
      const rest = vereinfache(hausnummer).slice(nummer.length);
      return vereinfache(hausnummer).startsWith(nummer + zusatz) && !/^\d/.test(rest);
    })
    .sort((a, b) => rang(a) - rang(b) || a.gemeinde.localeCompare(b.gemeinde, 'de') || bezeichne(a).localeCompare(bezeichne(b), 'de', { numeric: true }));
}

/** Bei zu vielen Straßen wählt man erst den Ort. Ob es die Nummer dort gibt, zeigt sich danach. */
function nenneOrte(strassen: Strasse[], nummer: string): Vorschlag[] {
  const orte = new Map(strassen.map((strasse) => [vereinfache(`${strasse.name},${strasse.gemeinde}`), strasse]));
  return [...orte.values()]
    .sort((a, b) => a.gemeinde.localeCompare(b.gemeinde, 'de', { numeric: true }))
    .slice(0, VORSCHLAEGE)
    .map(({ name, gemeinde }) => {
      const text = `${name} ${nummer}, ${gemeinde}`;
      return { text: `${name}, ${gemeinde}`, eingabe: { text, schreibmarke: text.length, weiter: true } };
    });
}
