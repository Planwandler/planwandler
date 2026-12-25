/** Berlin hat ein eigenes Schema. Die Objektarten heißen darin wie im vollen Kataster, nur die Felder sind abgekürzt. */
import { BAUWERKSARTEN, NUTZUNGSARTEN, type NasErgebnis, type NasObjekt, type Objektart } from './leser.ts';
import { Rohleser, type Rohobjekt } from './rohleser.ts';
import { verbindeHausnummern } from './vereinfacht.ts';

/** Nur diese Objektarten und Felder werden übernommen. Personendaten gehören nie hierher. */
const ARTEN = {
  flurstuecke: ['uuid', 'zae', 'nen'],
  gebaeudeflaechen: ['uuid', 'bezeich', 'gfk', 'aog', 'namlag'],
  gebaeudelinien: ['uuid', 'bezeich'],
  bauwerkeflaechen: ['uuid', 'bezeich', 'bwf'],
  bauwerkelinien: ['uuid', 'bezeich', 'bwf'],
  besondereflurstuecksgrenzen: ['uuid', 'arf'],
  tatsaechlichenutzungflaechen: ['uuid', 'bezeich'],
  // Mittellinien aus dem Straßennetz der Stadt, denn das Kataster nennt keine Straßennamen.
  c_strassenabschnitte: ['strassenname'],
};
type Art = keyof typeof ARTEN;

/** Gezeichnet wird dasselbe wie aus einer NAS-Datei. Fahrbahnkanten und Gleise gehören nicht dazu. */
const GEZEICHNET: ReadonlySet<string> = new Set<Objektart>(['AX_Gebaeude', 'AX_Bauteil', 'AX_BesondereGebaeudelinie', 'AX_WegPfadSteig', ...BAUWERKSARTEN, ...NUTZUNGSARTEN]);

/** Hat dieselbe Schnittstelle wie der Leser für NAS-Dateien. */
export class BerlinLeser {
  readonly #roh = new Rohleser(ARTEN);

  schreibe(stueck: string): void {
    this.#roh.schreibe(stueck);
  }

  beende(): NasErgebnis {
    const { objekte: rohe, ...rest } = this.#roh.beende();
    const objekte = new Map<string, NasObjekt>();
    for (const roh of rohe) {
      const objekt = deute(roh);
      const bisher = objekt && objekte.get(objekt.id);
      if (bisher) ergaenze(bisher, objekt);
      else if (objekt) objekte.set(objekt.id, objekt);
    }
    verbindeHausnummern(rohe.filter(({ felder }) => felder.bezeich === 'AX_Gebaeude').map(({ id, felder: { uuid = id, namlag } }) => ({ id: uuid, lage: namlag })), objekte);
    return { objekte: [...objekte.values()], ...rest };
  }
}

function deute({ typ: art, id: gmlId, flaechen, linien, punkte, felder: { uuid = gmlId, bezeich = '', zae, nen, aog, gfk, bwf, arf, strassenname } }: Rohobjekt): NasObjekt | undefined {
  const objekt = (typ: Objektart, felder: Record<string, string | undefined>, id = uuid): NasObjekt => ({
    typ, id, flaechen, linien, punkte, verweise: {},
    felder: Object.fromEntries(Object.entries(felder).filter((eintrag): eintrag is [string, string] => Boolean(eintrag[1]))),
  });
  switch (art as Art) {
    case 'flurstuecke': return objekt('AX_Flurstueck', { zaehler: zae, nenner: nen });
    case 'besondereflurstuecksgrenzen': return objekt('AX_BesondereFlurstuecksgrenze', { artDerFlurstuecksgrenze: arf });
    case 'c_strassenabschnitte':
      return strassenname ? objekt('AX_LagebezeichnungOhneHausnummer', { unverschluesselt: strassenname, art: 'Strasse' }, `Lage/${strassenname}`) : undefined;
    default:
      if (!GEZEICHNET.has(bezeich)) return undefined;
      return objekt(bezeich as Objektart, bezeich === 'AX_Gebaeude' ? { anzahlDerOberirdischenGeschosse: aog, gebaeudefunktion: gfk } : { bauwerksfunktion: bwf });
  }
}

/** Eine Grenze kommt für jede ihrer Bedeutungen einzeln, eine Straße in vielen Abschnitten. */
function ergaenze(bisher: NasObjekt, weiteres: NasObjekt): void {
  const { artDerFlurstuecksgrenze: art } = weiteres.felder;
  if (art) {
    bisher.felder.artDerFlurstuecksgrenze += ` ${art}`;
    return;
  }
  bisher.flaechen.push(...weiteres.flaechen);
  bisher.linien.push(...weiteres.linien);
}
