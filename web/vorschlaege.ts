/** Vorschläge beim Tippen: erst Straßen, ab der Hausnummer einzelne Häuser. */
import { richteHaeuserEin } from './adressdienst.ts';
import type { Land } from './laender.ts';
import type { Hole } from './landesdienst.ts';
import { richteStrassenEin, type Vorschlaege } from './strassen.ts';
import { alsVorschlag } from './suche.ts';

export function richteVorschlaegeEin(
  land: Land, holeAdressen: Parameters<typeof richteHaeuserEin>[0], holeNas: Hole,
): Vorschlaege {
  const findeHaeuser = richteHaeuserEin(holeAdressen);
  const { schlageVor, bereiteVor } = richteStrassenEin(land, holeNas);
  return {
    async schlageVor(eingabe) {
      const haeuser = (await findeHaeuser(eingabe)).map(alsVorschlag);
      // Zahlen können auch zum Straßennamen gehören.
      return haeuser.length > 0 ? haeuser : schlageVor(eingabe);
    },
    bereiteVor,
  };
}
