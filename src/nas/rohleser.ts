import { SaxesParser } from 'saxes';
import { Geometrieleser, type Geometrien } from './geometrieleser.ts';
import { bestimmeKoordinatensystem, systemname, type Systemangaben } from './koordinatensystem.ts';

/** Objekt eines flachen Schemas, noch ohne Deutung. Feldnamen sind kleingeschrieben. */
export interface Rohobjekt extends Geometrien {
  typ: string;
  id: string;
  felder: Record<string, string>;
}

export interface Rohergebnis {
  objekte: Rohobjekt[];
  koordinatensystem: string | undefined;
  hinweise: string[];
}

/** So heißt das Feld mit der Lage in den Ländern. */
const GEOMETRIEFELDER = ['geometrie', 'shape', 'the_geom', 'geom'];

const ohnePraefix = (name: string): string => name.slice(name.indexOf(':') + 1);

/** Liest Objektarten, deren Felder einzeln nebeneinanderstehen. Nur die genannten Arten und Felder werden übernommen. */
export class Rohleser {
  readonly #xml = new SaxesParser();
  readonly #objekte: Rohobjekt[] = [];
  readonly #geometrie = new Geometrieleser();
  readonly #systeme: Systemangaben = { standard: new Set(), geometrien: new Set(), ohneAngabe: false };
  #wurzelGeprueft = false;
  #objekt: Rohobjekt | undefined;
  /** Elementnamen innerhalb des aktuellen Objekts, kleingeschrieben. */
  #pfad: string[] = [];
  #text: string | undefined;
  #mitSystem = false;

  constructor(arten: Record<string, readonly string[]>) {
    this.#xml.on('error', () => {
      throw new Error('Die Antwort ist unvollständig oder beschädigt (kein gültiges XML).');
    });
    this.#xml.on('opentag', (tag) => {
      const name = ohnePraefix(tag.name);
      if (!this.#wurzelGeprueft) {
        if (name !== 'FeatureCollection') throw new Error('Der Dienst hat statt Katasterdaten eine Fehlermeldung geschickt. Bitte später noch einmal versuchen.');
        this.#wurzelGeprueft = true;
      } else if (this.#objekt) {
        this.#pfad.push(name.toLowerCase());
        if (this.#inGeometrie()) this.#oeffneGeometrie(name, String(tag.attributes.srsName ?? ''));
        else if (arten[this.#objekt.typ]!.includes(name.toLowerCase())) this.#text = '';
      } else if (Object.hasOwn(arten, name)) {
        this.#objekt = { typ: name, id: String(tag.attributes['gml:id'] ?? ''), flaechen: [], linien: [], punkte: [], felder: {} };
      }
    });
    this.#xml.on('text', (text) => {
      if (this.#text !== undefined) this.#text += text;
      else this.#geometrie.lies(text);
    });
    this.#xml.on('closetag', (tag) => {
      const objekt = this.#objekt;
      if (!objekt) return;
      if (this.#pfad.length === 0) {
        this.#objekte.push(objekt);
        this.#objekt = undefined;
        return;
      }
      if (this.#inGeometrie()) {
        if (this.#pfad.length > 1) this.#versuche(() => this.#geometrie.schliesse(ohnePraefix(tag.name), objekt));
        else if (!this.#mitSystem) this.#systeme.ohneAngabe = true;
      } else if (this.#text !== undefined) {
        const wert = this.#text.trim();
        if (wert) objekt.felder[this.#pfad.at(-1)!] = wert;
        this.#text = undefined;
      }
      this.#pfad.pop();
    });
  }

  schreibe(stueck: string): void {
    this.#xml.write(stueck);
  }

  beende(): Rohergebnis {
    this.#xml.close();
    // Objekte ohne Lage, zum Beispiel Straßennamen, brauchen kein Koordinatensystem.
    const mitLage = this.#systeme.ohneAngabe || this.#systeme.geometrien.size > 0;
    return { objekte: this.#objekte, ...(mitLage ? bestimmeKoordinatensystem(this.#systeme) : { koordinatensystem: undefined, hinweise: [] }) };
  }

  #inGeometrie(): boolean {
    return GEOMETRIEFELDER.includes(this.#pfad[0]!);
  }

  #oeffneGeometrie(name: string, system: string): void {
    if (this.#pfad.length === 1) {
      this.#mitSystem = false;
      return;
    }
    if (system) {
      this.#systeme.geometrien.add(systemname(system));
      this.#mitSystem = true;
    }
    this.#versuche(() => this.#geometrie.oeffne(name));
  }

  #versuche(schritt: () => void): void {
    try {
      schritt();
    } catch (fehler) {
      const { typ, id } = this.#objekt!;
      throw new Error(`Ein Objekt des Landesdienstes lässt sich nicht zeichnen (${typ} ${id}: ${(fehler as Error).message}). ` +
        'Ohne das Objekt wäre der Plan falsch.', { cause: fehler });
    }
  }
}
