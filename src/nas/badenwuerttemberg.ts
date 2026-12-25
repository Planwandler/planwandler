/**
 * Baden-Württemberg hat ein eigenes Schema, nennt darin aber fast alles, auch die amtlichen Textstellen.
 * Was zusammengehört, kommt mit getrennten Anfragen und wird danach verbunden.
 */
import type { Bereich } from './geometrie.ts';
import type { NasErgebnis, NasObjekt, Objektart } from './leser.ts';
import { Rohleser, type Rohobjekt } from './rohleser.ts';
import { BAUWERKE, NUTZUNGEN, vereinheitliche } from './vereinfacht.ts';

/** Nur diese Objektarten und Felder werden übernommen. Der Verweis auf Buchungen am Flurstück gehört nie hierher. */
const ARTEN = {
  v_al_flurstueck: ['gml_id', 'zaehler', 'nenner'],
  v_al_gebaeude: ['gml_id', 'gebaeudefunktion_id'],
  v_al_lagebezeichnung: ['gml_id', 'nummernart', 'hausnummer', 'lagebezeichnung', 'gemeinde_id'],
  v_al_label_nummer1: ['gml_id', 'art', 'drehwinkel', 'referenz_gml_id'],
  v_al_label_name1: ['gml_id', 'inhalt', 'art', 'drehwinkel', 'referenz_gml_id'],
  v_al_grenzpunkt: ['gml_id', 'abmarkung_id', 'darstellung'],
  v_al_grenzlinie: ['gml_id', 'art_id'],
  v_al_tatsaechliche_nutzung: ['gml_id', 'objektname'],
  v_al_bauwerk_einrichtung_f: ['gml_id', 'objektname', 'unterart_typ', 'unterart_id'],
  v_al_bauwerk_einrichtung_l: ['gml_id', 'objektname', 'unterart_typ', 'unterart_id'],
  v_al_bauwerk_einrichtung_p: ['gml_id', 'objektname', 'unterart_typ', 'unterart_id'],
  v_al_bodenschaetzung_f: [
    'gml_id', 'nutzungsart_id', 'bodenart_id', 'zustand_id', 'entstehung_id', 'bodenstufe_id', 'klima_id', 'wasser_id', 'sonstige_angaben_id', 'bodenzahl', 'ackerzahl',
  ],
  v_al_grabloch: ['gml_id', 'bodenzahl'],
  v_al_vergleichsstueck: ['gml_id'],
};
type Art = keyof typeof ARTEN;

/** Welches Objekt welche Lagebezeichnung hat. */
export type Zuordnung = readonly [objekt: string, lagebezeichnung: string];

/** Hat dieselbe Schnittstelle wie der Leser für NAS-Dateien. */
export class BadenWuerttembergLeser {
  readonly #roh = new Rohleser(ARTEN);

  schreibe(stueck: string): void {
    this.#roh.schreibe(stueck);
  }

  beende(): NasErgebnis {
    const { objekte, ...rest } = this.#roh.beende();
    return { objekte: objekte.flatMap(deute), ...rest };
  }
}

function deute({ typ: art, id: gmlId, flaechen, linien, punkte, felder: f }: Rohobjekt): NasObjekt[] {
  const id = f.gml_id ?? gmlId;
  const objekt = (typ: Objektart, felder: Record<string, string | undefined> = {}, dazu: Partial<NasObjekt> = {}): NasObjekt => ({
    typ, id, flaechen, linien, punkte, verweise: {},
    felder: Object.fromEntries(Object.entries(felder).filter((eintrag): eintrag is [string, string] => Boolean(eintrag[1]))), ...dazu,
  });
  const text = (schriftinhalt?: string): NasObjekt =>
    objekt('AP_PTO', { art: f.art, schriftinhalt, drehwinkel: inBogenmass(f.drehwinkel) }, { verweise: { dientZurDarstellungVon: [f.referenz_gml_id ?? ''] } });

  switch (art as Art) {
    // Eine Null steht für „kein Nenner“.
    case 'v_al_flurstueck': return [objekt('AX_Flurstueck', { zaehler: f.zaehler, nenner: f.nenner === '0' ? undefined : f.nenner })];
    case 'v_al_gebaeude': return [objekt('AX_Gebaeude', { gebaeudefunktion: f.gebaeudefunktion_id })];
    case 'v_al_lagebezeichnung':
      // Andere Arten sind Pseudonummern für Garagen und Namen ohne Nummer.
      return f.nummernart === '1' ? [objekt('AX_LagebezeichnungMitHausnummer', { unverschluesselt: f.lagebezeichnung, hausnummer: f.hausnummer, gemeinde: f.gemeinde_id })] : [];
    case 'v_al_label_nummer1': return [text()];
    case 'v_al_label_name1': return NAMEN.includes(f.art ?? '') ? [text(f.inhalt)] : [];
    case 'v_al_grenzpunkt': return [
      objekt('AX_Grenzpunkt', { abmarkung_Marke: f.abmarkung_id }, { punkte: [] }),
      objekt('AX_PunktortTA', { kartendarstellung: f.darstellung }, { id: `Ort ${id}`, verweise: { istTeilVon: [id] } }),
    ];
    case 'v_al_grenzlinie': return [objekt('AX_BesondereFlurstuecksgrenze', { artDerFlurstuecksgrenze: f.art_id })];
    case 'v_al_tatsaechliche_nutzung': {
      const typ = NUTZUNGEN.get(vereinheitliche(f.objektname ?? ''));
      return typ ? [objekt(typ)] : [];
    }
    case 'v_al_bodenschaetzung_f': return [objekt('AX_Bodenschaetzung', {
      nutzungsart: f.nutzungsart_id, bodenart: f.bodenart_id, zustandsstufe: f.zustand_id, entstehungsart: mehrere(f.entstehung_id), bodenstufe: f.bodenstufe_id, klimastufe: f.klima_id,
      wasserverhaeltnisse: f.wasser_id, sonstigeAngaben: mehrere(f.sonstige_angaben_id), bodenzahlOderGruenlandgrundzahl: f.bodenzahl, ackerzahlOderGruenlandzahl: f.ackerzahl,
    })];
    case 'v_al_grabloch': return Number(f.bodenzahl) > 0 ? [
      objekt('AX_GrablochDerBodenschaetzung', { bodenzahlOderGruenlandgrundzahlGrabloch: f.bodenzahl }),
      objekt('AP_PTO', { art: 'WGL_TEXT' }, { id: `Text ${id}`, verweise: { dientZurDarstellungVon: [id] } }),
    ] : [];
    case 'v_al_vergleichsstueck': return [objekt('AX_MusterUndVergleichsstueck')];
    default: {
      const typ = BAUWERKSNAMEN.get(vereinheitliche(f.objektname ?? ''));
      return typ ? [objekt(typ, { bauwerksfunktion: f.unterart_typ?.startsWith('BWF') ? f.unterart_id : undefined })] : [];
    }
  }
}

/** Topografische Linien und die Ausgestaltung von Gebäuden zeichnet der Plan auch aus NAS-Dateien nicht. */
const BAUWERKSNAMEN = new Map<string, Objektart>([...BAUWERKE, ['besonderegebaeudelinie', 'AX_BesondereGebaeudelinie'], ['wegpfadsteig', 'AX_WegPfadSteig']]);

/** Die Liste nennt auch Kürzel für Gebäude und Nutzungen, die im Plan nicht vorkommen. */
const NAMEN = ['Strasse', 'Weg', 'Platz', 'Bahnverkehr', 'Fliessgewaesser', 'StehendesGewaesser', 'Gewanne', 'BSA'];

/** Das Land zählt die Grad im Uhrzeigersinn. */
const inBogenmass = (grad = '0'): string => String((-(Number(grad) % 360) * Math.PI) / 180);
const mehrere = (text = ''): string => text.replace(/\D+/g, ' ').trim();

/**
 * Hausnummern und Texte sind auch rings um die Umgebung geladen. Hier bleiben nur die, die etwas darin beschriften,
 * und Gebäude und Flurstücke bekommen ihre Lagebezeichnungen.
 */
export function verbindeLagen(objekte: NasObjekt[], zuordnungen: readonly Zuordnung[], { minX, minY, maxX, maxY }: Bereich): NasObjekt[] {
  const lagen = new Map<string, string[]>();
  for (const [objekt, lage] of zuordnungen) lagen.set(objekt, [...lagen.get(objekt) ?? [], lage]);
  const anGebaeuden = new Set(objekte.filter(({ typ }) => typ === 'AX_Gebaeude').flatMap(({ id }) => lagen.get(id) ?? []));
  const istInnen = ({ punkte: [punkt] }: NasObjekt): boolean => punkt !== undefined && punkt.x >= minX && punkt.x <= maxX && punkt.y >= minY && punkt.y <= maxY;

  const geblieben = objekte.filter((objekt) => objekt.typ !== 'AX_LagebezeichnungMitHausnummer' || anGebaeuden.has(objekt.id) || istInnen(objekt));
  const vorhanden = new Set(geblieben.map(({ id }) => id));
  return geblieben
    .filter(({ typ, felder, verweise }) => typ !== 'AP_PTO' || !['ZAE_NEN', 'HNR'].includes(felder.art ?? '') || verweise.dientZurDarstellungVon!.some((id) => vorhanden.has(id)))
    .map((objekt) => {
      if (objekt.typ === 'AX_LagebezeichnungMitHausnummer') return { ...objekt, punkte: [] };
      const zeigtAuf = objekt.typ === 'AX_Gebaeude' ? lagen.get(objekt.id)?.filter((id) => vorhanden.has(id))
        : objekt.typ === 'AX_Flurstueck' ? lagen.get(objekt.id) : undefined;
      return zeigtAuf?.length ? { ...objekt, verweise: { zeigtAuf } } : objekt;
    });
}
