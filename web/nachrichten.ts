/** Nachrichten zwischen Seite und Worker. */
import type { Punkt } from '../src/nas/geometrie.ts';
import type { Einstellungen, Umwandlung } from '../src/umwandeln.ts';
import type { Landeskuerzel } from './laender.ts';

export interface Leseauftrag {
  art: 'lies';
  datei: File;
  /** Pfad der gewünschten XML-Datei, wenn `datei` ein Archiv mit mehreren ist. */
  ausArchiv?: string | undefined;
  einstellungen: Einstellungen;
}

/** Holt die Umgebung eines Ortes vom Land. `ort` in amtlicher Lage, `kantenlaenge` in Metern. */
export interface Ladeauftrag {
  art: 'lade';
  land: Landeskuerzel;
  ort: Punkt;
  kantenlaenge: number;
  einstellungen: Einstellungen;
}

export type Auftrag =
  | Leseauftrag
  | Ladeauftrag
  /** Wandelt die zuletzt gelesenen Daten mit anderen Einstellungen um, ohne sie neu zu holen. */
  | { art: 'zeichne'; einstellungen: Einstellungen };

export type Antwort =
  /** Das Archiv enthält mehrere XML-Dateien, eine davon muss gewählt werden. */
  | { art: 'auswahl'; dateien: { name: string; groesse: number }[] }
  | { art: 'gelesen'; anteil: number }
  | { art: 'zeichnet' }
  | { art: 'fertig' } & Umwandlung
  | { art: 'fehler'; meldung: string };
