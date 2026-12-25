/** Verständliche Namen für die Ebenen des Plans. In der DXF heißen sie weiterhin wie im Modell. */
import type { Wahlebene } from '../src/plan/auswahl.ts';
import type { Ebene } from '../src/plan/modell.ts';

export interface Ebenengruppe {
  titel: string;
  ebenen: { ebene: Wahlebene; name: string }[];
}

type Gruppentitel = 'Flurstücke' | 'Gebäude' | 'Straßen und Umgebung' | 'Nutzung und Boden' | 'Farbige Flächen';

/** Die Reihenfolge gilt auch für die Seite. */
const EBENEN: Record<Wahlebene, [Gruppentitel, string]> = {
  GRENZE: ['Flurstücke', 'Flurstücksgrenzen'],
  FLURSTUECKSNUMMER: ['Flurstücke', 'Flurstücksnummern'],
  ZUORDNUNGSPFEIL: ['Flurstücke', 'Pfeile zu kleinen Flurstücken'],
  ZUORDNUNGSHAKEN: ['Flurstücke', 'Haken für zusammengehörige Flächen'],
  GRENZPUNKT: ['Flurstücke', 'Grenzpunkte'],
  FLURGRENZE: ['Flurstücke', 'Flur- und Gemarkungsgrenzen'],
  GEMEINDEGRENZE: ['Flurstücke', 'Gemeinde-, Kreis- und Landesgrenzen'],
  GEBAEUDE: ['Gebäude', 'Gebäude'],
  GEBAEUDETEIL: ['Gebäude', 'Gebäudeteile'],
  HAUSNUMMER: ['Gebäude', 'Hausnummern'],
  GESCHOSSE: ['Gebäude', 'Geschosszahlen'],
  BAUWERK: ['Gebäude', 'Mauern, Masten und andere Bauwerke'],
  STRASSENNAME: ['Straßen und Umgebung', 'Straßennamen'],
  WEG: ['Straßen und Umgebung', 'Wege'],
  GEWAESSERNAME: ['Straßen und Umgebung', 'Gewässernamen'],
  FLIESSRICHTUNG: ['Straßen und Umgebung', 'Fließrichtung'],
  LAGENAME: ['Straßen und Umgebung', 'Weitere Ortsnamen'],
  WALL: ['Straßen und Umgebung', 'Wälle und Knicks'],
  SYMBOL: ['Straßen und Umgebung', 'Symbole'],
  NUTZUNG_UMRISS: ['Nutzung und Boden', 'Umrisse der Nutzung'],
  BODENSCHAETZUNG: ['Nutzung und Boden', 'Bodenschätzung'],
  BEWERTUNG: ['Nutzung und Boden', 'Steuerliche Bewertung'],
  FUELLUNG_GEBAEUDE: ['Farbige Flächen', 'Gebäudeflächen'],
  FUELLUNG_SIEDLUNG: ['Farbige Flächen', 'Siedlung'],
  FUELLUNG_VERKEHR: ['Farbige Flächen', 'Straßen, Wege und Bahn'],
  FUELLUNG_VEGETATION: ['Farbige Flächen', 'Felder, Wiesen und Wald'],
  FUELLUNG_GEWAESSER: ['Farbige Flächen', 'Gewässer'],
};

/** Ordnet die vorhandenen Ebenen für das Bedienfeld. Leere Gruppen fehlen. */
export function gruppiere(vorhanden: Ebene[]): Ebenengruppe[] {
  const gruppen = new Map<string, Ebenengruppe>();
  for (const [ebene, [titel, name]] of Object.entries(EBENEN) as [Wahlebene, [Gruppentitel, string]][]) {
    if (!vorhanden.includes(ebene)) continue;
    const gruppe = gruppen.get(titel) ?? { titel, ebenen: [] };
    gruppe.ebenen.push({ ebene, name });
    gruppen.set(titel, gruppe);
  }
  return [...gruppen.values()];
}
