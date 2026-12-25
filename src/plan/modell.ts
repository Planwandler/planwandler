import type { Ecke } from '../nas/geometrie.ts';

export type Fuellebene =
  | 'FUELLUNG_SIEDLUNG' | 'FUELLUNG_VERKEHR' | 'FUELLUNG_VEGETATION' | 'FUELLUNG_GEWAESSER' | 'FUELLUNG_GEBAEUDE';

export type Ebene =
  | Fuellebene
  | 'GRENZE' | 'GRENZPUNKT' | 'FLURSTUECKSNUMMER' | 'ZUORDNUNGSPFEIL'
  | 'FLURGRENZE' | 'GEMEINDEGRENZE'
  | 'ZUORDNUNGSHAKEN' | 'FLIESSRICHTUNG' | 'SYMBOL'
  | 'GEBAEUDETEIL' | 'BAUWERK' | 'WEG' | 'WALL'
  | 'GEBAEUDE' | 'HAUSNUMMER' | 'GESCHOSSE'
  | 'STRASSENNAME' | 'GEWAESSERNAME' | 'LAGENAME'
  | 'BODENSCHAETZUNG' | 'BEWERTUNG'
  | 'NUTZUNG_UMRISS' | Notizebene;

/** Angaben unter dem Plan. Sie gehören zu keiner Stelle darin und lassen sich nicht ausblenden. */
export type Notizebene = 'QUELLE' | 'NULLPUNKT';
export const istNotiz = ({ ebene }: { ebene: Ebene }): boolean => ebene === 'QUELLE' || ebene === 'NULLPUNKT';

/** Was zusammengehört, zählt beim Zuschneiden gemeinsam. */
export interface Zugehoerig {
  /** Gleicher Wert bei allen Teilen, die nur zusammen einen Sinn ergeben, zum Beispiel Umriss und Löcher einer Fläche. */
  gruppe?: string;
  /** Gruppen, mit denen das Element mitkommt, zum Beispiel das Flurstück zu seiner Nummer. Umgekehrt gilt das nicht. */
  traeger?: string[];
}

export interface Linienzug extends Zugehoerig {
  ebene: Ebene;
  ecken: Ecke[];
  geschlossen: boolean;
  /** Linienbreite in Metern, sonst so dünn wie möglich. */
  breite?: number;
  /** Länge eines Strichs in Metern, wenn die Linie gestrichelt ist. */
  strichlaenge?: number;
}

/** Einfarbige Fläche. Der erste Ring ist der äußere, weitere sind Löcher. */
export interface Fuellung extends Zugehoerig {
  ebene: Fuellebene;
  ringe: Ecke[][];
}

export interface Kreis extends Zugehoerig {
  ebene: Ebene;
  x: number;
  y: number;
  radius: number;
}

export interface PlanText extends Zugehoerig {
  ebene: Ebene;
  inhalt: string;
  x: number;
  y: number;
  /** Höhe der Großbuchstaben in Metern */
  hoehe: number;
  /** Bogenmaß, gegen den Uhrzeigersinn */
  drehung: number;
  horizontal: 'links' | 'mitte' | 'rechts';
  vertikal: 'basis' | 'mitte' | 'oben';
}

/** Fertiger Lageplan, unabhängig von NAS und DXF. Koordinaten in Metern. */
export interface Plan {
  /** Liegt unter allem anderen. Ohne Füllung leer. */
  fuellungen: Fuellung[];
  linien: Linienzug[];
  kreise: Kreis[];
  texte: PlanText[];
  /** Was im Plan fehlt oder weggelassen wurde, in verständlichen Worten. */
  hinweise: string[];
}
