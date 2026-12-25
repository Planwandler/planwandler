import { SaxesParser } from 'saxes';
import { ALTE_FELDER } from './format6.ts';
import { Geometrieleser, type Geometrien } from './geometrieleser.ts';
import { bestimmeKoordinatensystem, systemname, type Systemangaben } from './koordinatensystem.ts';

const schluesselfelder = <P extends string>(pfad: P) => [
  `${pfad}/AX_VerschluesselteLagebezeichnung/land`,
  `${pfad}/AX_VerschluesselteLagebezeichnung/regierungsbezirk`,
  `${pfad}/AX_VerschluesselteLagebezeichnung/kreis`,
  `${pfad}/AX_VerschluesselteLagebezeichnung/gemeinde`,
  `${pfad}/AX_VerschluesselteLagebezeichnung/lage`,
];

/** Objektarten der tatsächlichen Nutzung, zusammen decken sie die ganze Fläche ab. */
export const NUTZUNGSARTEN = [
  'AX_Wohnbauflaeche', 'AX_IndustrieUndGewerbeflaeche', 'AX_Halde', 'AX_Bergbaubetrieb', 'AX_TagebauGrubeSteinbruch',
  'AX_FlaecheGemischterNutzung', 'AX_FlaecheBesondererFunktionalerPraegung', 'AX_SportFreizeitUndErholungsflaeche',
  'AX_Friedhof', 'AX_Strassenverkehr', 'AX_Weg', 'AX_Platz', 'AX_Bahnverkehr', 'AX_Flugverkehr', 'AX_Schiffsverkehr',
  'AX_Landwirtschaft', 'AX_Wald', 'AX_Gehoelz', 'AX_Heide', 'AX_Moor', 'AX_Sumpf', 'AX_UnlandVegetationsloseFlaeche',
  'AX_Fliessgewaesser', 'AX_Hafenbecken', 'AX_StehendesGewaesser', 'AX_Meer',
] as const;
export type Nutzungsart = (typeof NUTZUNGSARTEN)[number];

/** Bauwerke, die keine Gebäude sind. */
export const BAUWERKSARTEN = [
  'AX_Turm', 'AX_BauwerkOderAnlageFuerIndustrieUndGewerbe', 'AX_VorratsbehaelterSpeicherbauwerk', 'AX_Transportanlage',
  'AX_BauwerkOderAnlageFuerSportFreizeitUndErholung', 'AX_HistorischesBauwerkOderHistorischeEinrichtung',
  'AX_SonstigesBauwerkOderSonstigeEinrichtung', 'AX_BauwerkImVerkehrsbereich', 'AX_BauwerkImGewaesserbereich',
] as const;
type Bauwerksart = (typeof BAUWERKSARTEN)[number];

const TEXTFELDER = ['art', 'schriftinhalt', 'skalierung', 'drehwinkel', 'horizontaleAusrichtung', 'vertikaleAusrichtung'];

/**
 * Nur diese Objektarten und Felder werden übernommen. Personen-, Anschrifts- und Buchungsdaten gehören nie hierher.
 * Felder sind mit ihrem ganzen Pfad angegeben, weil Namen wie `art` in einem Objekt mehrfach vorkommen.
 */
const OBJEKTARTEN = {
  AX_Flurstueck: [
    'flurstuecksnummer/AX_Flurstuecksnummer/zaehler',
    'flurstuecksnummer/AX_Flurstuecksnummer/nenner',
  ],
  AX_Gebaeude: ['anzahlDerOberirdischenGeschosse', 'gebaeudefunktion'],
  AX_Bauteil: [],
  AX_BesondereGebaeudelinie: [],
  AX_WegPfadSteig: [],
  AX_DammWallDeich: ['art'],
  // Nur ein Sammelobjekt, seine Linien liegen in eigenen Objekten.
  AX_BoeschungKliff: [],
  AX_Bodenschaetzung: [
    'nutzungsart', 'bodenart', 'zustandsstufe', 'entstehungsart', 'bodenstufe', 'klimastufe', 'wasserverhaeltnisse',
    'sonstigeAngaben', 'bodenzahlOderGruenlandgrundzahl', 'ackerzahlOderGruenlandzahl',
  ],
  AX_GrablochDerBodenschaetzung: ['bodenzahlOderGruenlandgrundzahlGrabloch'],
  AX_MusterUndVergleichsstueck: [],
  // Steuerliche Bewertung: Die Klassifizierung bleibt bewusst außen vor.
  AX_Bewertung: [],
  AX_BesondereFlurstuecksgrenze: ['artDerFlurstuecksgrenze'],
  ...(Object.fromEntries(BAUWERKSARTEN.map((art) => [art, ['bauwerksfunktion']])) as unknown as Record<Bauwerksart, readonly string[]>),
  AX_LagebezeichnungMitHausnummer: [
    'hausnummer',
    'lagebezeichnung/AX_Lagebezeichnung/unverschluesselt',
    ...schluesselfelder('lagebezeichnung/AX_Lagebezeichnung/verschluesselt'),
  ],
  AX_LagebezeichnungOhneHausnummer: [
    'lagebezeichnung/AX_Lagebezeichnung/unverschluesselt',
    ...schluesselfelder('lagebezeichnung/AX_Lagebezeichnung/verschluesselt'),
  ],
  AX_GeoreferenzierteGebaeudeadresse: ['hausnummer', 'adressierungszusatz'],
  AX_LagebezeichnungKatalogeintrag: ['bezeichnung', ...schluesselfelder('schluessel')],
  AX_Gemeinde: [
    'bezeichnung',
    ...['land', 'regierungsbezirk', 'kreis', 'gemeinde'].map((teil) => `gemeindekennzeichen/AX_Gemeindekennzeichen/${teil}`),
  ],
  AX_Grenzpunkt: ['abmarkung_Marke'],
  AX_PunktortTA: ['kartendarstellung'],
  AX_PunktortAU: ['kartendarstellung'],
  AX_PunktortAG: ['kartendarstellung'],
  ...(Object.fromEntries(NUTZUNGSARTEN.map((art) => [art, ['funktion']])) as unknown as Record<Nutzungsart, readonly string[]>),
  AP_PTO: TEXTFELDER,
  AP_LTO: TEXTFELDER,
  AP_LPO: ['art'],
  AP_PPO: ['art', 'drehwinkel', 'skalierung'],
} satisfies Record<string, readonly string[]>;
export type Objektart = keyof typeof OBJEKTARTEN;
/** Alles, was übernommen wird, zum Beispiel für Anfragen an Online-Dienste. */
export const OBJEKTARTNAMEN = Object.keys(OBJEKTARTEN) as Objektart[];

/** Felder, die in einem Objekt mehrmals vorkommen. Ihre Werte stehen durch Leerzeichen getrennt im Ergebnis. */
const MEHRFACHFELDER = ['artDerFlurstuecksgrenze', 'entstehungsart', 'sonstigeAngaben'];

/** Topografische Landschaftsmodelle. Ihre Lage ist gröber als die des Katasters. */
const LANDSCHAFTSMODELL = /DLM/;

const VERWEISE = ['dientZurDarstellungVon', 'zeigtAuf', 'istTeilVon'];
/** Manche Landesdienste nennen an der Hausnummer gleich ihr Gebäude und ihr Flurstück. */
const VERWEISE_DER_HAUSNUMMER = [...VERWEISE, 'beziehtSichAuf', 'gehoertZu'];
const OID = 'urn:adv:oid:';

export interface NasObjekt extends Geometrien {
  typ: Objektart;
  id: string;
  /** Feldwerte nach ihrem letzten Pfadteil, zum Beispiel `zaehler`. */
  felder: Record<string, string>;
  /** Kennungen der Objekte, auf die verwiesen wird. */
  verweise: Record<string, string[]>;
  /** Karten, für die eine Beschriftung gedacht ist, zum Beispiel `DKKM500`. */
  modelle?: string[];
}

export interface NasErgebnis {
  objekte: NasObjekt[];
  /** Kurzname wie `ETRS89_UTM32`, fehlt bei fehlender oder nicht eindeutiger Angabe. */
  koordinatensystem: string | undefined;
  /** Auffälligkeiten beim Lesen, in verständlichen Worten. */
  hinweise: string[];
}

/** Antwort eines Online-Dienstes. Sie kann weitere Sammlungen enthalten, eine je Objektart. */
const SAMMLUNG = 'FeatureCollection';
const WURZELN = ['AX_Bestandsdatenauszug', 'AX_NutzerbezogeneBestandsdatenaktualisierung_NBA', SAMMLUNG];

/** Operationen, die einen vorhandenen Bestand ändern. Allein ergeben sie keinen vollständigen Plan. */
const AENDERUNGEN = ['Replace', 'Delete', 'Update'];

const istObjektart = (name: string): name is Objektart => Object.hasOwn(OBJEKTARTEN, name);
const ohnePraefix = (name: string): string => name.slice(name.indexOf(':') + 1);

/** Liest eine NAS-Datei stückweise, damit auch große Dateien nicht als Ganzes im Speicher liegen. */
export class NasLeser {
  readonly #xml = new SaxesParser();
  #format6 = false;
  readonly #objekte: NasObjekt[] = [];
  #wurzelGeprueft = false;
  #objekt: NasObjekt | undefined;
  /** Elementnamen innerhalb des aktuellen Objekts. */
  #pfad: string[] = [];
  readonly #geometrie = new Geometrieleser();
  /** Modelle, zu denen das aktuelle Objekt gehört. */
  #modelle: string[] = [];
  #ausLandschaftsmodell = 0;
  #text: string | undefined;
  readonly #systeme: Systemangaben = { standard: new Set(), geometrien: new Set(), ohneAngabe: false };
  /** Zentrale Koordinatenangabe, die gerade gelesen wird. */
  #angabe: { system: string; standard: boolean } | undefined;
  /** Ob die Geometrie, die gerade gelesen wird, ihr Koordinatensystem selbst nennt. */
  #mitSystem = false;

  /** Format 6.0 ist nur für Landesdienste erlaubt, die noch nichts anderes liefern. */
  constructor({ auchFormat6 = false } = {}) {
    this.#xml.on('error', () => {
      throw new Error('Die Datei ist unvollständig oder beschädigt (kein gültiges XML). Bitte noch einmal herunterladen oder neu entpacken.');
    });
    this.#xml.on('opentag', (tag) => {
      const name = ohnePraefix(tag.name);
      if (name === 'ExceptionReport' && !this.#objekt) {
        throw new Error('Der Dienst hat statt Katasterdaten eine Fehlermeldung geschickt. Bitte später noch einmal versuchen.');
      }
      if (!this.#wurzelGeprueft || (name === SAMMLUNG && !this.#objekt)) {
        if (!WURZELN.includes(name)) {
          throw new Error('Das ist keine NAS-Datei mit ALKIS-Bestandsdaten. Bitte prüfen, ob es die richtige Datei ist.');
        }
        const format = /\/gid\/([\d.]+)$/.exec(String(tag.attributes.xmlns ?? tag.attributes['xmlns:adv'] ?? ''))?.[1];
        this.#format6 = auchFormat6 && format === '6.0';
        if (format && !format.startsWith('7.') && !this.#format6) {
          throw new Error(`Die Datei liegt im Format ${format} vor. Unterstützt wird nur Format 7 (GeoInfoDok 7). Bitte das Amt um eine Lieferung in diesem Format.`);
        }
        this.#wurzelGeprueft = true;
      } else if (this.#objekt) {
        this.#pfad.push(name);
        this.#imObjekt(() => {
          this.#oeffne(name, String(tag.attributes['xlink:href'] ?? ''));
          if (this.#pfad[0] === 'position') this.#merkeSystem(String(tag.attributes.srsName ?? ''));
        });
      } else if (istObjektart(name)) {
        const id = String(tag.attributes['gml:id'] ?? '');
        this.#modelle = [];
        this.#objekt = { typ: name, id, flaechen: [], linien: [], punkte: [], felder: {}, verweise: {} };
      } else if (AENDERUNGEN.includes(name)) {
        throw new Error(`Die Datei enthält Änderungen an einem vorhandenen Bestand („${name}“) und ergibt allein keinen richtigen Plan. ` +
          'Bitte das Amt um eine vollständige Lieferung oder einen Bestandsdatenauszug.');
      } else {
        this.#oeffneAngabe(name, String(tag.attributes['xlink:href'] ?? ''), String(tag.attributes.srsName ?? ''));
      }
    });
    this.#xml.on('text', (text) => {
      if (this.#text !== undefined) this.#text += text;
      else this.#geometrie.lies(text);
    });
    this.#xml.on('closetag', (tag) => {
      if (!this.#objekt) {
        this.#schliesseAngabe(ohnePraefix(tag.name));
        return;
      }
      if (this.#pfad.length === 0) {
        // Landschaftsmodelle heißen Basis-DLM, DLM50 und so weiter, das Kataster DLKM.
        if (this.#modelle.length > 0 && this.#modelle.every((modell) => LANDSCHAFTSMODELL.test(modell))) this.#ausLandschaftsmodell++;
        else this.#objekte.push(this.#objekt);
        if (this.#modelle.length > 0 && this.#objekt.typ.startsWith('AP_')) this.#objekt.modelle = this.#modelle;
        this.#objekt = undefined;
        return;
      }
      this.#imObjekt(() => this.#schliesse(ohnePraefix(tag.name)));
      this.#pfad.pop();
    });
  }

  schreibe(stueck: string): void {
    this.#xml.write(stueck);
  }

  beende(): NasErgebnis {
    this.#xml.close();
    const { koordinatensystem, hinweise } = bestimmeKoordinatensystem(this.#systeme);
    const anzahl = this.#ausLandschaftsmodell;
    if (anzahl > 0) {
      hinweise.push(`${anzahl} ${anzahl === 1 ? 'Objekt' : 'Objekte'} aus dem gröberen Landschaftsmodell (Basis-DLM) weggelassen`);
    }
    return { objekte: this.#objekte, koordinatensystem, hinweise };
  }

  #oeffneAngabe(name: string, ziel: string, system: string): void {
    if (name === 'AA_Koordinatenreferenzsystemangaben') {
      this.#angabe = { system: '', standard: true };
    } else if (name === 'Envelope' && system) {
      // Gilt in einer Sammlung für alle Geometrien ohne eigene Angabe.
      this.#systeme.standard.add(systemname(system));
    } else if (this.#angabe && name === 'crs') {
      this.#angabe.system = systemname(ziel);
    } else if (this.#angabe && name === 'standard') {
      this.#text = '';
    }
  }

  #schliesseAngabe(name: string): void {
    if (!this.#angabe) return;
    if (name === 'standard') {
      this.#angabe.standard = !['false', '0'].includes((this.#text ?? '').trim());
      this.#text = undefined;
    } else if (name === 'AA_Koordinatenreferenzsystemangaben') {
      if (this.#angabe.standard && this.#angabe.system) this.#systeme.standard.add(this.#angabe.system);
      this.#angabe = undefined;
    }
  }

  #merkeSystem(angabe: string): void {
    if (this.#pfad.length === 1) this.#mitSystem = false;
    if (!angabe) return;
    this.#systeme.geometrien.add(systemname(angabe));
    this.#mitSystem = true;
  }

  #imObjekt(schritt: () => void): void {
    const { typ, id } = this.#objekt!;
    try {
      schritt();
    } catch (fehler) {
      throw new Error(`Ein Objekt in der Datei lässt sich nicht zeichnen (${typ} ${id}: ${(fehler as Error).message}). ` +
        'Ohne das Objekt wäre der Plan falsch. Frag beim Amt nach einer anderen Lieferung und nenne diese Meldung.', { cause: fehler });
    }
  }

  #istModell(): boolean {
    return this.#pfad[0] === 'modellart' && this.#pfad.length === 3;
  }

  #istFeld(): boolean {
    const felder: readonly string[] = OBJEKTARTEN[this.#objekt!.typ];
    const pfad = this.#pfad.join('/');
    return felder.includes(pfad) || this.#altesFeld(pfad) !== undefined;
  }

  #altesFeld(pfad: string): ((wert: string) => string) | undefined {
    return this.#format6 ? ALTE_FELDER[this.#objekt!.typ]?.[pfad] : undefined;
  }

  #oeffne(name: string, ziel: string): void {
    // Nur `position` ist die Lage im Plan, andere Geometrien wie Objektkoordinaten sind Zusatzangaben.
    if (this.#pfad[0] === 'position') {
      if (name !== 'position') this.#geometrie.oeffne(name);
    } else if (this.#istModell()) {
      // Eigene Modelle der Länder stehen nur am Ende eines Verweises.
      this.#text = ziel.slice(ziel.lastIndexOf('/') + 1);
    } else if (this.#istFeld()) {
      this.#text = '';
    } else if (this.#pfad.length === 1 && ziel.startsWith(OID)
      && (this.#objekt!.typ === 'AX_LagebezeichnungMitHausnummer' ? VERWEISE_DER_HAUSNUMMER : VERWEISE).includes(name)) {
      (this.#objekt!.verweise[name] ??= []).push(ziel.slice(OID.length));
    }
  }

  #schliesse(name: string): void {
    if (this.#pfad[0] === 'position') {
      if (name !== 'position') this.#geometrie.schliesse(name, this.#objekt!);
      else if (!this.#mitSystem) this.#systeme.ohneAngabe = true;
    } else if (this.#text !== undefined && this.#istModell()) {
      this.#modelle.push(this.#text.trim());
      this.#text = undefined;
    } else if (this.#text !== undefined && this.#istFeld()) {
      const { felder } = this.#objekt!;
      const wert = this.#text.trim();
      const feld = this.#altesFeld(this.#pfad.join('/'))?.(wert) ?? name;
      felder[feld] = MEHRFACHFELDER.includes(feld) && felder[feld] ? `${felder[feld]} ${wert}` : wert;
      this.#text = undefined;
    }
  }
}
