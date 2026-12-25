/**
 * Straßen und Häuser für Länder mit vereinfachtem Kataster. Dort fehlen Schlüssel und Verweise,
 * jedes Land bietet dafür etwas anderes. Kommt ohne Browser aus, damit es sich testen lässt.
 */
import { punktIn, type Punkt } from '../src/nas/geometrie.ts';
import { Rohleser, type Rohobjekt } from '../src/nas/rohleser.ts';
import { zerlegeLage } from '../src/nas/vereinfacht.ts';
import { ausdehnung } from '../src/plan/helfer.ts';
import type { Haus } from './hauslage.ts';
import type { Datendienst, Land } from './laender.ts';
import { angabe, einfacheAbfrage, frageVollstaendig, geliefert, sende, type Dienst, type Hole } from './landesdienst.ts';
import { musterZu, type Strasse } from './strassen.ts';
import { vereinfache } from './suche.ts';

/** So viele Einträge kommen noch schnell an. Im Saarland zählt jedes Haus, das ist die Obergrenze des Dienstes. */
const HOECHSTENS = { strassennamen: 1000, strassenschluessel: 3000, flurstuecke: 3000, gebaeude: 5000, haeuser: 10_000 };
/** Passen mehr Gemeinden zum Ort, wird im ganzen Land gesucht. */
const GEMEINDEN = 20;
/** Weiter in Metern liegen Gebäude mit derselben Nummer nicht auseinander, sonst gibt es die Straße im Ort zweimal. */
const NACHBARSCHAFT = 100;

export interface Strassenauszug {
  strassen: Strasse[];
  vollstaendig: boolean;
}

export interface Ortsverzeichnis {
  /** Sucht alle Schreibweisen auf einmal. Darf auch Straßen liefern, die nicht passen. */
  holeStrassen(schreibweisen: string[], ort: string): Promise<Strassenauszug>;
  holeHaeuser(strassen: Strasse[]): Promise<Haus[]>;
  bereiteVor(): void;
}

export function richteOrtsverzeichnisEin(land: Land, hole: Hole): Ortsverzeichnis {
  if (land.hauskoordinaten) return ausHauskoordinaten(land, land.hauskoordinaten, hole);
  if (land.strassenschluessel) return ausStrassenschluesseln(land, land.strassenschluessel, hole);
  const [flurstuecke] = land.vereinfacht!;
  const gebaeude = land.gebaeudedienst ?? flurstuecke!;
  return {
    ...(land.strassennamen ? ausStrassennamen(land, land.strassennamen, hole)
      : land.gemeindenamen ? ausGebaeuden(land, gebaeude, land.gemeindenamen, hole) : ausFlurstuecken(land, flurstuecke!, hole)),

    async holeHaeuser(strassen) {
      const bedingungen = strassen.map(({ name, schluessel }) =>
        `<fes:And>${gleich(`${gebaeude.kuerzel}:gmdschl`, schluessel.gemeinde)}${aehnlich(`${gebaeude.kuerzel}:lagebeztxt`, `*${name.replace(/[^\p{L}\d. -]/gu, '?')}*`)}</fes:And>`);
      const { objekte } = await frageVollstaendig({ ...gebaeude, name: land.name },
        [einfacheAbfrage(land, gebaeude, 'GebaeudeBauwerk', oder(bedingungen))], hole, new Rohleser({ GebaeudeBauwerk: ['oid', 'lagebeztxt', 'gmdschl'] }));
      return strassen.flatMap((strasse) => findeHaeuser(strasse, objekte));
    },
  };
}

/** Holt etwas, das sich nicht ändert, nur einmal. Nach einer Störung wird neu gefragt. */
function einmal<T>(lade: () => Promise<T>): () => Promise<T> {
  let geladen: Promise<T> | undefined;
  return () => geladen ??= lade().catch((fehler: unknown) => {
    geladen = undefined;
    throw fehler;
  });
}

/** Thüringen und Schleswig-Holstein führen alle Straßennamen. In ihrer Kennung steckt der Gemeindeschlüssel. */
function ausStrassennamen(land: Land, url: string, hole: Hole): Omit<Ortsverzeichnis, 'holeHaeuser'> {
  const dienst: Dienst = { url, name: land.name, kuerzel: 'ad', namensraum: 'http://inspire.ec.europa.eu/schemas/ad/4.0' };

  const frage = async (art: string, filter = '', zusatz = ''): Promise<{ gemeinde: string; name: string }[]> => {
    const objekte = lies(await sende(dienst, [`<wfs:Query typeNames="ad:${art}">${filter && `<fes:Filter>${filter}</fes:Filter>`}</wfs:Query>`], hole, zusatz), { [art]: ['text'] });
    return objekte.flatMap(({ id, felder: { text } }) => {
      const gemeinde = /_(\d{8})/.exec(id)?.[1];
      return gemeinde && text ? [{ gemeinde, name: text }] : [];
    });
  };
  const holeGemeinden = einmal(async () => new Map((await frage('AdminUnitName')).map(({ gemeinde, name }) => [gemeinde, name.replace(/,.*/, '')])));

  return {
    bereiteVor() {
      holeGemeinden().catch(() => {});
    },
    async holeStrassen(schreibweisen) {
      const filter = oder(schreibweisen.map((name) => aehnlich(TEXTFELD, musterZu(name))));
      const [treffer, orte] = await Promise.all([frage('ThoroughfareName', filter, `count="${HOECHSTENS.strassennamen}"`), holeGemeinden()]);
      // Gibt es eine Straße in mehreren Ortsteilen, steht sie mehrmals im Verzeichnis.
      const strassen = new Map(treffer.map(({ gemeinde, name }) => [`${gemeinde}/${name}`, { name, gemeinde: orte.get(gemeinde) ?? '', schluessel: schluesselZu(gemeinde, name) }]));
      return {
        strassen: [...strassen.values()].filter(({ gemeinde }) => gemeinde),
        vollstaendig: treffer.length < HOECHSTENS.strassennamen,
      };
    },
  };
}
const TEXTFELD = 'ad:name/ad:ThoroughfareNameValue/ad:name/gn:GeographicalName/gn:spelling/gn:SpellingOfName/gn:text';

/** Rheinland-Pfalz und Hamburg nennen die Straßen an den Flurstücken. */
function ausFlurstuecken(land: Land, { url, kuerzel, namensraum }: Datendienst, hole: Hole): Omit<Ortsverzeichnis, 'holeHaeuser'> {
  const felder = ['lagebeztxt', 'gemeinde', 'gmdschl'];
  return {
    bereiteVor() {},
    async holeStrassen(schreibweisen, ort) {
      const strasse = nenntStrasse(`${kuerzel}:lagebeztxt`, schreibweisen);
      const filter = ort && !land.gemeinde ? `<fes:And>${strasse}${aehnlich(`${kuerzel}:gemeinde`, `${ort.replace(/[\s.-]+|[aou]e|[äöüß]|ss/gi, '*')}*`)}</fes:And>` : strasse;
      const xml = await sende({ url, name: land.name, kuerzel, namensraum }, [`<wfs:Query typeNames="${kuerzel}:Flurstueck">` +
        `${felder.map((feld) => `<wfs:PropertyName>${kuerzel}:${feld}</wfs:PropertyName>`).join('')}<fes:Filter>${filter}</fes:Filter></wfs:Query>`], hole, `count="${HOECHSTENS.flurstuecke}"`);
      const strassen = new Map<string, Strasse>();
      for (const { felder: { lagebeztxt = '', gemeinde: amtlich, gmdschl } } of lies(xml, { Flurstueck: felder })) {
        const gemeinde = land.gemeinde ?? amtlich;
        if (!gemeinde || !gmdschl) continue;
        for (const { strasse: name } of zerlegeLage(lagebeztxt)) strassen.set(`${gmdschl}/${name}`, { name, gemeinde, schluessel: schluesselZu(gmdschl, name) });
      }
      return { strassen: [...strassen.values()], vollstaendig: Number(geliefert(xml)) < HOECHSTENS.flurstuecke };
    },
  };
}

/** In Sachsen-Anhalt dauert die Suche an den Flurstücken über zehn Sekunden, an den Gebäuden nur eine. Dort steht aber kein Ortsname. */
function ausGebaeuden(land: Land, gebaeude: Datendienst, namen: Datendienst, hole: Hole): Omit<Ortsverzeichnis, 'holeHaeuser'> {
  const { kuerzel } = gebaeude;
  /** Einzelne Werte statt ganzer Gemeinden, denn deren Umrisse sind über 20 MB groß. Nach dem Schlüssel geordnet passen beide Listen zusammen. */
  const holeWerte = async (feld: string): Promise<string[]> => {
    const abfrage = `<wfs:Query typeNames="${namen.kuerzel}:VerwaltungsEinheit"><fes:Filter>${gleich(`${namen.kuerzel}:art`, 'Gemeinde')}</fes:Filter>` +
      `<fes:SortBy><fes:SortProperty><fes:ValueReference>${namen.kuerzel}:ags</fes:ValueReference></fes:SortProperty></fes:SortBy></wfs:Query>`;
    const xml = await sende({ ...namen, name: land.name }, [abfrage], hole, `valueReference="${namen.kuerzel}:${feld}"`, 'GetPropertyValue');
    return [...xml.matchAll(/<wfs:member>(.*?)<\/wfs:member>/gs)].map(([, wert]) => wert!.replace(/<[^>]*>/g, '').trim());
  };
  const holeGemeinden = einmal(async () => {
    const [schluessel, bezeichnungen] = await Promise.all([holeWerte('ags'), holeWerte('name')]);
    if (schluessel.length === 0 || schluessel.length !== bezeichnungen.length) throw new Error('Die Liste der Orte ist nicht vollständig. Versuche es noch einmal.');
    return new Map(schluessel.map((wert, i) => [wert, bezeichnungen[i]!.replace(/,.*/, '')]));
  });

  return {
    bereiteVor() {
      holeGemeinden().catch(() => {});
    },
    async holeStrassen(schreibweisen, ort) {
      const gemeinden = await holeGemeinden();
      const strasse = nenntStrasse(`${kuerzel}:lagebeztxt`, schreibweisen);
      const orte = ort ? [...gemeinden].filter(([, name]) => vereinfache(name).startsWith(vereinfache(ort))).map(([schluessel]) => gleich(`${kuerzel}:gmdschl`, schluessel)) : [];
      const filter = orte.length > 0 && orte.length <= GEMEINDEN ? `<fes:And>${oder(orte)}${strasse}</fes:And>` : strasse;
      const xml = await sende({ ...gebaeude, name: land.name }, [`<wfs:Query typeNames="${kuerzel}:GebaeudeBauwerk">` +
        `${['lagebeztxt', 'gmdschl'].map((feld) => `<wfs:PropertyName>${kuerzel}:${feld}</wfs:PropertyName>`).join('')}<fes:Filter>${filter}</fes:Filter></wfs:Query>`], hole, `count="${HOECHSTENS.gebaeude}"`);
      const strassen = new Map<string, Strasse>();
      for (const { felder: { lagebeztxt = '', gmdschl = '' } } of lies(xml, { GebaeudeBauwerk: ['lagebeztxt', 'gmdschl'] })) {
        const gemeinde = gemeinden.get(gmdschl);
        if (!gemeinde) continue;
        for (const { strasse: name } of zerlegeLage(lagebeztxt)) strassen.set(`${gmdschl}/${name}`, { name, gemeinde, schluessel: schluesselZu(gmdschl, name) });
      }
      return { strassen: [...strassen.values()], vollstaendig: Number(geliefert(xml)) < HOECHSTENS.gebaeude };
    },
  };
}

/** Baden-Württemberg hat einen Schlüssel je Straße, der mit dem der Gemeinde anfängt. */
function ausStrassenschluesseln(land: Land, dienst: Datendienst, hole: Hole): Ortsverzeichnis {
  const { kuerzel } = dienst;
  const frage = async (art: string, filter: string, mitLage: boolean, zusatz = ''): Promise<{ objekte: Rohobjekt[]; anzahl: number }> => {
    const xml = await sende({ ...dienst, name: land.name }, [einfacheAbfrage(land, dienst, art, filter, mitLage)], hole, zusatz);
    return { objekte: lies(xml, { [art]: dienst.felder[art]! }), anzahl: Number(geliefert(xml)) };
  };
  // Vorn fehlt der Kennung der Gemeinde die Null.
  const holeGemeinden = einmal(async () => new Map((await frage('v_al_gemeinde', '', false)).objekte
    .map(({ felder: { gemeinde_id: id = '', gemeinde_name: name = '' } }) => [id.padStart(8, '0'), name.replace(/,.*/, '')])));

  return {
    bereiteVor() {
      holeGemeinden().catch(() => {});
    },
    async holeStrassen(schreibweisen, ort) {
      const gemeinden = await holeGemeinden();
      const orte = ort ? [...gemeinden].filter(([, name]) => vereinfache(name).startsWith(vereinfache(ort))).map(([schluessel]) => aehnlich(`${kuerzel}:gesamtschluessel`, `${schluessel}*`)) : [];
      const filter = [
        oder(schreibweisen.map((name) => aehnlich(`${kuerzel}:lagebezeichnung`, musterZu(name)))),
        // Die Hälfte der Einträge sind Namen von Feldern, erkennbar am Y.
        `<fes:Not>${aehnlich(`${kuerzel}:gesamtschluessel`, '????????Y*')}</fes:Not>`,
        ...(orte.length > 0 && orte.length <= GEMEINDEN ? [oder(orte)] : []),
      ];
      const { objekte, anzahl } = await frage('v_al_strasse_gewann', `<fes:And>${filter.join('')}</fes:And>`, false, `count="${HOECHSTENS.strassenschluessel}"`);
      const strassen = new Map<string, Strasse>();
      for (const { felder: { gesamtschluessel: schluessel = '', lagebezeichnung: name } } of objekte) {
        const gemeinde = gemeinden.get(schluessel.slice(0, 8));
        if (name && gemeinde && /^\d+$/.test(schluessel)) strassen.set(schluessel, { name, gemeinde, schluessel: schluesselZu(schluessel.slice(0, 8), schluessel.slice(8)) });
      }
      return { strassen: [...strassen.values()], vollstaendig: anzahl < HOECHSTENS.strassenschluessel };
    },
    async holeHaeuser(strassen) {
      const jeSchluessel = new Map(strassen.map((strasse) => [strasse.schluessel.gemeinde + strasse.schluessel.lage, strasse]));
      const filter = oder([...jeSchluessel.keys()].map((schluessel) => gleich(`${kuerzel}:gesamtschluessel`, schluessel)));
      const { objekte } = await frage('v_al_lagebezeichnung', `<fes:And>${gleich(`${kuerzel}:nummernart`, '1')}${filter}</fes:And>`, true);
      const haeuser = new Map<Strasse, (Haus & { ortsteil: string })[]>();
      for (const { id, punkte: [lage], felder: { gesamtschluessel = '', hausnummer } } of objekte) {
        const strasse = jeSchluessel.get(gesamtschluessel);
        if (!strasse || !hausnummer || !lage) continue;
        const { name, gemeinde, schluessel } = strasse;
        haeuser.set(strasse, [...haeuser.get(strasse) ?? [], { strasse: name, hausnummer, gemeinde, kennung: id, gebaeude: undefined, flurstueck: undefined, schluessel, lage, ortsteil: '' }]);
      }
      return [...haeuser.values()].flatMap(trenneGleiche);
    },
  };
}

/** Das Saarland und Berlin nennen zu jedem Haus gleich die Lage. Im Saarland dauert jede Antwort mehrere Sekunden, deshalb wird alles gemerkt. */
function ausHauskoordinaten(land: Land, dienst: Datendienst, hole: Hole): Ortsverzeichnis {
  const bekannt = new Map<string, Haus[]>();
  const [[art, namen]] = Object.entries(dienst.felder) as [[string, readonly string[]]];
  const felder = namen.map((feld) => feld.toLowerCase());
  return {
    bereiteVor() {},
    async holeStrassen(schreibweisen) {
      const filter = oder([...new Set(schreibweisen.map((name) => ohneGrossschreibung(musterZu(name))))].map((muster) => aehnlich(`${dienst.kuerzel}:${namen[0]}`, muster)));
      const xml = await sende({ ...dienst, name: land.name }, [einfacheAbfrage(land, dienst, art, filter)], hole, `count="${HOECHSTENS.haeuser}"`);
      const vollstaendig = Number(angabe(xml, 'numberReturned')) < HOECHSTENS.haeuser;
      const strassen = new Map<string, Strasse & { haeuser: (Haus & { ortsteil: string })[] }>();
      for (const { id, punkte: [lage], felder: werte } of lies(xml, { [art]: felder })) {
        const [name, hnr, adz = '', plz = '', ort] = felder.map((feld) => werte[feld]);
        if (!name || !hnr || !ort || !lage) continue;
        // In Berlin gibt es viele Straßen mehrmals, der Ortsteil unterscheidet sie.
        const gemeinde = land.gemeinde ? `${land.gemeinde}-${ort}` : ort;
        const kennung = `${gemeinde}/${name}`;
        const strasse = strassen.get(kennung) ?? { name, gemeinde, schluessel: schluesselZu(gemeinde, name), haeuser: [] };
        strasse.haeuser.push({ strasse: name, hausnummer: hnr + adz, gemeinde, kennung: id, gebaeude: undefined, flurstueck: undefined, schluessel: strasse.schluessel, lage, ortsteil: plz });
        strassen.set(kennung, strasse);
      }
      for (const [kennung, { haeuser }] of strassen) if (vollstaendig || !bekannt.has(kennung)) bekannt.set(kennung, trenneGleiche(haeuser));
      return { strassen: [...strassen.values()].map(({ name, gemeinde, schluessel }) => ({ name, gemeinde, schluessel })), vollstaendig };
    },
    holeHaeuser: async (strassen) => strassen.flatMap(({ schluessel: { gemeinde, lage } }) => bekannt.get(`${gemeinde}/${lage}`) ?? []),
  };
}

/** Der Dienst achtet auf große Buchstaben. Nur der erste ist sicher, bei „Am Alten Markt“ ist es jeder. */
const ohneGrossschreibung = (muster: string): string =>
  muster.charAt(0).toUpperCase() + muster.slice(1).toLowerCase().replace(/(?<=[?])\p{L}/gu, '?');

/** Alle Nummern einer Straße mit ihrer Lage. Gibt es die Straße im Ort zweimal, dann auch jede Nummer zweimal. */
function findeHaeuser({ name, gemeinde, schluessel }: Strasse, gebaeude: Rohobjekt[]): Haus[] {
  interface Fund extends Haus { lage: Punkt; ortsteil: string; andere: number; groesse: number }
  const funde: Fund[] = [];
  for (const roh of gebaeude) {
    if (roh.felder.gmdschl !== schluessel.gemeinde) continue;
    const lage = punktIn(roh);
    if (!lage) continue;
    const angaben = zerlegeLage(roh.felder.lagebeztxt ?? '');
    const andere = angaben.reduce((summe, { nummern }) => summe + nummern.length, 0);
    const { minX, minY, maxX, maxY } = ausdehnung(roh.flaechen.map(({ aussen }) => ({ ecken: aussen })));
    for (const { strasse, nummern, ortsteil = '' } of angaben) {
      if (vereinfache(strasse) !== vereinfache(name)) continue;
      for (const hausnummer of nummern) {
        funde.push({
          strasse: name, hausnummer, gemeinde, kennung: `${roh.felder.oid ?? roh.id}/${hausnummer}`, gebaeude: undefined, flurstueck: undefined, schluessel,
          lage, ortsteil, andere, groesse: (maxX - minX) * (maxY - minY),
        });
      }
    }
  }
  // Wohnblöcke nennen oft alle Nummern an jedem Gebäude, und Garagen tragen die Nummer des Hauses. Das genaueste und größte Gebäude zählt.
  funde.sort((a, b) => a.andere - b.andere || b.groesse - a.groesse);
  const haeuser: Fund[] = [];
  for (const fund of funde) {
    if (!haeuser.some((haus) => haus.hausnummer === fund.hausnummer && Math.hypot(haus.lage.x - fund.lage.x, haus.lage.y - fund.lage.y) < NACHBARSCHAFT)) haeuser.push(fund);
  }
  return trenneGleiche(haeuser);
}

/** Der Ortsteil steht nur dabei, wenn es dieselbe Adresse im Ort mehrmals gibt. */
function trenneGleiche(haeuser: (Haus & { ortsteil: string })[]): Haus[] {
  const jeNummer = new Map<string, typeof haeuser>();
  for (const haus of haeuser) {
    const nummer = vereinfache(haus.hausnummer);
    jeNummer.set(nummer, [...jeNummer.get(nummer) ?? [], haus]);
  }
  return [...jeNummer.values()].flatMap((gleiche) => gleiche.map(({ ortsteil, ...haus }, i) => {
    if (gleiche.length === 1) return haus;
    const eindeutig = ortsteil && gleiche.filter((anderes) => anderes.ortsteil === ortsteil).length === 1;
    return { ...haus, ortsteil: eindeutig ? ortsteil : `${ortsteil} (${i + 1}. von ${gleiche.length})`.trim() };
  }));
}

function lies(xml: string, arten: Record<string, readonly string[]>): Rohobjekt[] {
  const leser = new Rohleser(arten);
  leser.schreibe(xml);
  return leser.beende().objekte;
}

const schluesselZu = (gemeinde: string, lage: string): Strasse['schluessel'] => ({ land: '', regierungsbezirk: '', kreis: '', gemeinde, lage });

const gleich = (feld: string, wert: string): string =>
  `<fes:PropertyIsEqualTo><fes:ValueReference>${feld}</fes:ValueReference><fes:Literal>${wert}</fes:Literal></fes:PropertyIsEqualTo>`;
const aehnlich = (feld: string, muster: string): string => '<fes:PropertyIsLike wildCard="*" singleChar="?" escapeChar="!" matchCase="false">' +
  `<fes:ValueReference xmlns:gn="http://inspire.ec.europa.eu/schemas/gn/4.0">${feld}</fes:ValueReference><fes:Literal>${muster}</fes:Literal></fes:PropertyIsLike>`;
/** Die gesuchte Straße kann auch als zweite genannt sein. */
const nenntStrasse = (feld: string, schreibweisen: string[]): string =>
  oder(schreibweisen.map(musterZu).flatMap((muster) => [muster, `*; ${muster}`]).map((muster) => aehnlich(feld, muster)));
const oder = (bedingungen: string[]): string => bedingungen.length > 1 ? `<fes:Or>${bedingungen.join('')}</fes:Or>` : bedingungen.join('');
