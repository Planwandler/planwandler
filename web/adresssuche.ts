/** Die Adresssuche eines Landes, egal ob sie über einen Adressdienst oder das Kataster läuft. */
import type { Adresse } from '../src/plan/adressen.ts';
import { findeHaus, richteHaeuserEin } from './adressdienst.ts';
import { richteHaussucheEin, type Haus } from './hauslage.ts';
import type { Land } from './laender.ts';
import type { Hole } from './landesdienst.ts';
import type { Vorschlaege } from './strassen.ts';
import { richteVorschlaegeEin } from './vorschlaege.ts';

export interface Adresssuche extends Vorschlaege {
  /** `genau` nur, wenn die Eingabe ein einziges Haus meint. */
  findeHaus(eingabe: string): Promise<{ genau: Adresse | Haus | undefined; vorschlaege: (Adresse | Haus)[] }>;
  /** Fragt nur nach, wenn die Lage noch fehlt. */
  holeLage(ziel: Adresse | Haus): Promise<Adresse>;
}

export function richteAdresssucheEin(land: Land, holeAdressen: Parameters<typeof richteHaeuserEin>[0], holeNas: Hole): Adresssuche {
  const kataster = richteHaussucheEin(land, holeNas);
  const holeLage = async (ziel: Adresse | Haus): Promise<Adresse> => 'ort' in ziel ? ziel : kataster.holeLage(ziel);
  if (!land.adressdienst) return { ...kataster, holeLage };
  return { ...richteVorschlaegeEin(land, holeAdressen, holeNas), findeHaus: (eingabe) => findeHaus(eingabe, holeAdressen), holeLage };
}
