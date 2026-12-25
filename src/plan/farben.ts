import type { Ebene } from './modell.ts';

export interface Farbe {
  /** AutoCAD-Farbnummer für die DXF. */
  nummer: number;
  /** So zeigt sie DWG TrueView auf weißem Grund. */
  rgb: string;
}

/** Schwarz auf hellem und Weiß auf dunklem Grund. */
const SCHWARZ: Farbe = { nummer: 7, rgb: '#000000' };
/** Farbe 7 würde auf dunklem Grund weiß und wäre auf hellen Füllungen nicht zu lesen, dieses Dunkelgrau bleibt fest. */
const DUNKELGRAU: Farbe = { nummer: 250, rgb: '#545454' };
const GRAU: Farbe = { nummer: 8, rgb: '#808080' };
const ROT: Farbe = { nummer: 1, rgb: '#ff0000' };
const BLAU: Farbe = { nummer: 5, rgb: '#0000ff' };
const BRAUN: Farbe = { nummer: 34, rgb: '#b85c00' };

const FARBEN: Record<Ebene, Farbe> = {
  FUELLUNG_SIEDLUNG: { nummer: 51, rgb: '#ffff7f' },
  FUELLUNG_VERKEHR: { nummer: 254, rgb: '#dbdbdb' },
  FUELLUNG_VEGETATION: { nummer: 71, rgb: '#bfff7f' },
  FUELLUNG_GEWAESSER: { nummer: 141, rgb: '#7fdfff' },
  FUELLUNG_GEBAEUDE: { nummer: 253, rgb: '#bababa' },
  GRENZE: SCHWARZ,
  GRENZPUNKT: SCHWARZ,
  FLURSTUECKSNUMMER: SCHWARZ,
  FLURGRENZE: { nummer: 30, rgb: '#ff7f00' },
  GEMEINDEGRENZE: { nummer: 6, rgb: '#ff00ff' },
  ZUORDNUNGSPFEIL: GRAU,
  ZUORDNUNGSHAKEN: SCHWARZ,
  FLIESSRICHTUNG: BLAU,
  SYMBOL: SCHWARZ,
  GEBAEUDE: ROT,
  GEBAEUDETEIL: ROT,
  BAUWERK: GRAU,
  WEG: GRAU,
  WALL: { nummer: 94, rgb: '#00b800' },
  HAUSNUMMER: SCHWARZ,
  GESCHOSSE: ROT,
  STRASSENNAME: SCHWARZ,
  GEWAESSERNAME: BLAU,
  LAGENAME: GRAU,
  BODENSCHAETZUNG: BRAUN,
  BEWERTUNG: BRAUN,
  NUTZUNG_UMRISS: { nummer: 3, rgb: '#00ff00' },
  QUELLE: GRAU,
  NULLPUNKT: GRAU,
};

/** Farbe einer Ebene in DXF und Vorschau. Mit gefüllten Flächen wird Schwarz zu Dunkelgrau. */
export const farbeVon = (ebene: Ebene, mitFuellung: boolean): Farbe =>
  mitFuellung && FARBEN[ebene] === SCHWARZ ? DUNKELGRAU : FARBEN[ebene];
