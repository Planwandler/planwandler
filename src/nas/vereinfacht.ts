/**
 * Manche Länder liefern das Kataster nur in einem vereinfachten Schema. Hier wird daraus dasselbe Modell wie aus einer NAS-Datei,
 * damit Plan, Vorschau und DXF nichts davon merken.
 */
import { kantenVon, liegtInnen, punktIn } from './geometrie.ts';
import { BAUWERKSARTEN, NUTZUNGSARTEN, type NasErgebnis, type NasObjekt, type Objektart } from './leser.ts';
import { Rohleser, type Rohobjekt } from './rohleser.ts';

/** Nur diese Objektarten und Felder werden übernommen. Personendaten gehören nie hierher. */
const ARTEN = {
  Flurstueck: ['oid', 'flurstnr', 'flstnrzae', 'flstnrnen', 'lagebeztxt', 'tntxt'],
  GebaeudeBauwerk: ['oid', 'gebnutzbez', 'funktion', 'anzahlgs', 'gmdschl', 'lagebeztxt'],
  Nutzung: ['oid', 'nutzart'],
  Grenzpunkt: ['gml_id', 'abmarkung_marke'],
};

export interface Lage {
  strasse: string;
  /** Leer, wenn nur die Straße angegeben ist. */
  nummern: string[];
  /** Nur mit Namen, eine bloße Schlüsselnummer sagt niemandem etwas. */
  ortsteil?: string | undefined;
}

const NUMMER = String.raw`\d+(?:\s?[a-z])?(?:\s?[-/]\s?\d+(?:\s?[a-z])?)?(?:\s\d/\d)?`;
/** Der Name endet dort, wo nur noch Nummern folgen. So bleibt das Datum in „Straße des 17. Juni 5“ heil. */
const MIT_NUMMERN = new RegExp(String.raw`^(.*?\S)\s+(${NUMMER}(?:\s*,\s*${NUMMER})*)$`, 'i');
/** Bundesstraßen und Ähnliches, zum Beispiel „K 17“. */
const STRASSENKLASSE = /^[ABKL]\s?\d+$/;

/** Versteht Angaben wie „Ringstraße 3, 5; Am Teich 1“. Jede Straße kommt je Ortsteil einmal vor. */
export function zerlegeLage(text: string): Lage[] {
  const strassen = new Map<string, { strasse: string; nummern: Set<string>; ortsteil: string | undefined }>();
  for (const teil of text.split(';')) {
    const [angabe = '', ortsteil] = teil.split(/,\s*Ortsteil\s+/).map((stueck) => stueck.trim());
    if (!angabe) continue;
    const [, strasse = angabe, nummern = ''] = (!STRASSENKLASSE.test(angabe) && MIT_NUMMERN.exec(angabe)) || [];
    const kennung = `${strasse}/${ortsteil}`;
    const bisher = strassen.get(kennung) ?? { strasse, nummern: new Set(), ortsteil: ortsteil && /\D/.test(ortsteil) ? ortsteil : undefined };
    // Eine Null steht im Saarland für „ohne Nummer“.
    for (const nummer of nummern.split(',').map((wert) => wert.trim())) if (/[1-9]/.test(nummer)) bisher.nummern.add(nummer);
    strassen.set(kennung, bisher);
  }
  return [...strassen.values()].map(({ strasse, nummern, ortsteil }) => ({ strasse, nummern: [...nummern], ortsteil }));
}

/** Die Länder schreiben dieselbe Bezeichnung verschieden, mal mit Umlaut und Komma und mal ohne. */
export const vereinheitliche = (text: string): string => text.normalize('NFC').toLowerCase()
  .replaceAll('ä', 'ae').replaceAll('ö', 'oe').replaceAll('ü', 'ue').replaceAll('ß', 'ss').replace(/[^a-z]/g, '');
const nachName = <T extends string>(arten: readonly T[]): Map<string, T> => new Map(arten.map((art) => [vereinheitliche(art.slice('AX_'.length)), art]));

export const BAUWERKE: ReadonlyMap<string, Objektart> = nachName(['AX_Gebaeude', 'AX_Bauteil', ...BAUWERKSARTEN]);
export const NUTZUNGEN: ReadonlyMap<string, Objektart> = nachName(NUTZUNGSARTEN);

/** Für diese Nutzungen steht der Name des Flurstücks im Plan. Bei Häusern steht er schon an der Straße. */
const NAMENSARTEN: Partial<Record<Objektart, string>> = {
  AX_Strassenverkehr: 'Strasse', AX_Weg: 'Weg', AX_Platz: 'Platz', AX_Bahnverkehr: 'Bahnverkehr',
  AX_Fliessgewaesser: 'Fliessgewaesser', AX_StehendesGewaesser: 'StehendesGewaesser',
  AX_Landwirtschaft: 'Gewanne', AX_Wald: 'Gewanne', AX_Gehoelz: 'Gewanne',
};

/** Hat dieselbe Schnittstelle wie der Leser für NAS-Dateien. */
export class VereinfachtLeser {
  readonly #roh = new Rohleser(ARTEN);

  schreibe(stueck: string): void {
    this.#roh.schreibe(stueck);
  }

  beende(): NasErgebnis {
    const { objekte: rohe, koordinatensystem, hinweise } = this.#roh.beende();
    const objekte = new Map<string, NasObjekt>();
    let unbekannteBauwerke = 0;
    let unbekannteNutzungen = 0;

    for (const roh of fasseTeileZusammen(rohe)) {
      const uebernimm = (typ: Objektart, felder: NasObjekt['felder'] = {}): void => {
        const { id, flaechen, linien, punkte } = roh;
        objekte.set(id, { typ, id, flaechen, linien, punkte, felder, verweise: {} });
      };
      if (roh.typ === 'Flurstueck') {
        uebernimm('AX_Flurstueck', flurstuecksnummer(roh));
      } else if (roh.typ === 'GebaeudeBauwerk') {
        const art = BAUWERKE.get(vereinheitliche(roh.felder.gebnutzbez ?? ''));
        if (!art) unbekannteBauwerke++;
        uebernimm(art ?? 'AX_SonstigesBauwerkOderSonstigeEinrichtung', bauwerksfelder(roh, art));
      } else if (roh.typ === 'Nutzung') {
        const art = NUTZUNGEN.get(vereinheitliche(roh.felder.nutzart ?? ''));
        if (art) uebernimm(art);
        else unbekannteNutzungen++;
      } else {
        const { id, punkte, felder: { abmarkung_marke: marke } } = roh;
        const leer = { flaechen: [], linien: [] };
        objekte.set(id, { typ: 'AX_Grenzpunkt', id, ...leer, punkte: [], felder: marke ? { abmarkung_Marke: marke } : {}, verweise: {} });
        objekte.set(`Ort ${id}`, { typ: 'AX_PunktortTA', id: `Ort ${id}`, ...leer, punkte, felder: {}, verweise: { istTeilVon: [id] } });
      }
    }
    verbindeHausnummern(rohe.map(({ id, felder: { oid = id, lagebeztxt, gmdschl } }) => ({ id: oid, lage: lagebeztxt, gemeinde: gmdschl })), objekte);
    verbindeNamen(rohe, objekte);

    if (unbekannteBauwerke > 0) {
      hinweise.push(`${unbekannteBauwerke} ${unbekannteBauwerke === 1 ? 'Bauwerk ist' : 'Bauwerke sind'} von unbekannter Art und als Umriss gezeichnet`);
    }
    if (unbekannteNutzungen > 0) {
      hinweise.push(`${unbekannteNutzungen} ${unbekannteNutzungen === 1 ? 'Nutzungsfläche' : 'Nutzungsflächen'} von unbekannter Art weggelassen`);
    }
    return { objekte: [...objekte.values()], koordinatensystem, hinweise };
  }
}

/** Objekte aus mehreren Flächen kommen im Saarland einzeln, aber mit derselben Kennung. */
function fasseTeileZusammen(rohe: Rohobjekt[]): Rohobjekt[] {
  const jeKennung = new Map<string, Rohobjekt>();
  for (const roh of rohe) {
    const id = roh.felder.oid ?? roh.felder.gml_id ?? roh.id;
    const erstes = jeKennung.get(id);
    if (!erstes) jeKennung.set(id, { ...roh, id });
    else jeKennung.set(id, { ...erstes, flaechen: [...erstes.flaechen, ...roh.flaechen], linien: [...erstes.linien, ...roh.linien], punkte: [...erstes.punkte, ...roh.punkte] });
  }
  return [...jeKennung.values()];
}

function flurstuecksnummer({ felder: { flurstnr = '', flstnrzae, flstnrnen } }: Rohobjekt): NasObjekt['felder'] {
  const [zaehler = '', nenner = ''] = flstnrzae ? [flstnrzae, flstnrnen] : flurstnr.split('/');
  return { ...(zaehler && { zaehler }), ...(nenner && { nenner }) };
}

function bauwerksfelder({ felder: { funktion = '', anzahlgs } }: Rohobjekt, art: Objektart | undefined): NasObjekt['felder'] {
  if (art === 'AX_Gebaeude') return anzahlgs ? { anzahlDerOberirdischenGeschosse: anzahlgs } : {};
  // Überdachungen werden gestrichelt gezeichnet, 1610 ist ihr Schlüssel im Kataster.
  return art !== 'AX_Bauteil' && funktion.startsWith('Überdachung') ? { bauwerksfunktion: '1610' } : {};
}

/**
 * Bei Wohnblöcken nennt Thüringen an jedem Gebäude die Nummern des ganzen Blocks.
 * Eine Nummer zählt deshalb nur bei den Gebäuden, die am wenigsten andere nennen.
 */
export function verbindeHausnummern(gebaeudelagen: { id: string; lage: string | undefined; gemeinde?: string | undefined }[], objekte: Map<string, NasObjekt>): void {
  const kandidaten = new Map<string, { strasse: string; hausnummer: string; gemeinde: string | undefined; anzahl: number; gebaeude: string[] }>();
  for (const { id, lage = '', gemeinde } of gebaeudelagen) {
    if (objekte.get(id)?.typ !== 'AX_Gebaeude') continue;
    const adressen = zerlegeLage(lage).flatMap(({ strasse, nummern }) => nummern.map((hausnummer) => ({ strasse, hausnummer, gemeinde })));
    for (const adresse of adressen) {
      const kennung = ['Haus', adresse.gemeinde, adresse.strasse, adresse.hausnummer].join('/');
      const bisher = kandidaten.get(kennung);
      if (!bisher || adressen.length < bisher.anzahl) kandidaten.set(kennung, { ...adresse, anzahl: adressen.length, gebaeude: [id] });
      else if (adressen.length === bisher.anzahl && !bisher.gebaeude.includes(id)) bisher.gebaeude.push(id);
    }
  }
  for (const [id, { strasse, hausnummer, gemeinde, gebaeude }] of kandidaten) {
    objekte.set(id, { typ: 'AX_LagebezeichnungMitHausnummer', id, flaechen: [], linien: [], punkte: [], felder: { unverschluesselt: strasse, hausnummer, ...(gemeinde && { gemeinde }) }, verweise: {} });
    for (const haus of gebaeude) (objekte.get(haus)!.verweise.zeigtAuf ??= []).push(id);
  }
}

function verbindeNamen(rohe: Rohobjekt[], objekte: Map<string, NasObjekt>): void {
  for (const { typ, id: gmlId, felder: { oid = gmlId, lagebeztxt = '', tntxt = '' } } of rohe) {
    if (typ !== 'Flurstueck') continue;
    // Thüringen nennt ersatzweise die Gemarkung, das ist kein Name des Orts.
    const namen = zerlegeLage(lagebeztxt).filter(({ strasse, nummern }) => nummern.length === 0 && !strasse.startsWith('Gemarkung ')).map(({ strasse }) => strasse);
    const name = namen.find((kandidat) => !STRASSENKLASSE.test(kandidat)) ?? namen[0];
    if (!name) continue;
    const flurstueck = objekte.get(oid)!;
    if (tntxt) benenne(flurstueck, name, hauptnutzung(tntxt), objekte);
    else flurstueck.felder[NAME_OHNE_NUTZUNG] = name;
  }
}

/** Steht so lange am Flurstück, bis die Nutzung bekannt ist. */
const NAME_OHNE_NUTZUNG = 'nameOhneNutzung';

function benenne(flurstueck: NasObjekt, name: string, nutzung: Objektart | undefined, objekte: Map<string, NasObjekt>): void {
  const art = nutzung && NAMENSARTEN[nutzung];
  if (!art) return;
  const id = ['Lage', art, name].join('/');
  objekte.set(id, { typ: 'AX_LagebezeichnungOhneHausnummer', id, flaechen: [], linien: [], punkte: [], felder: { unverschluesselt: name, art }, verweise: {} });
  flurstueck.verweise.zeigtAuf = [id];
}

/** Schleswig-Holstein nennt am Flurstück keine Nutzung. Dann zählt die Nutzungsfläche, in der es liegt. Beide kommen mit getrennten Anfragen. */
export function ergaenzeNamen(objekte: NasObjekt[]): NasObjekt[] {
  const offene = objekte.filter(({ felder }) => felder[NAME_OHNE_NUTZUNG]);
  if (offene.length === 0) return objekte;
  const jeKennung = new Map(objekte.map((objekt) => [objekt.id, objekt]));
  const nutzungen = objekte.filter(({ typ }) => (NUTZUNGSARTEN as readonly string[]).includes(typ)).map(({ typ, flaechen }) => ({
    typ, kanten: flaechen.flatMap(({ aussen, innen }) => [aussen, ...innen]).flatMap((ecken) => kantenVon({ ecken, geschlossen: true })),
  }));
  for (const flurstueck of offene) {
    const { [NAME_OHNE_NUTZUNG]: name = '', ...felder } = flurstueck.felder;
    flurstueck.felder = felder;
    const punkt = punktIn(flurstueck);
    benenne(flurstueck, name, punkt && nutzungen.find(({ kanten }) => liegtInnen(punkt, kanten))?.typ, jeKennung);
  }
  return [...jeKennung.values()];
}

/** Die größte Nutzung aus Angaben wie „Platz;103|Straßenverkehr;2594“. */
function hauptnutzung(text: string): Objektart | undefined {
  const [groesste] = [...text.matchAll(/([^;|]+);\s*(\d+)/g)].sort((a, b) => Number(b[2]) - Number(a[2]));
  if (!groesste) return undefined;
  // In Sachsen-Anhalt steht die genauere Nutzung in Klammern, im Saarland und in Hamburg hinter einem Schrägstrich. Den hat aber auch „Unland/Vegetationslose Fläche“.
  const nutzung = groesste[1]!.replace(/\(.*/, '');
  return NUTZUNGEN.get(vereinheitliche(nutzung.split(' / ')[0]!)) ?? NUTZUNGEN.get(vereinheitliche(nutzung.split('/')[0]!));
}
