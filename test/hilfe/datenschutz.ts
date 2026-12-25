/**
 * Sucht Inhalte geschützter Objekte in der Ausgabe. Liest die NAS-Datei dafür unabhängig vom `NasLeser`.
 * Rückgaben enthalten nur Anzahlen und Fundorte, nie die gefundenen Werte, damit auch ein roter Test nichts verrät.
 */
import { SaxesParser } from 'saxes';
import { schreibeDxf } from '../../src/dxf/schreiber.ts';
import type { NasObjekt } from '../../src/nas/leser.ts';
import type { Plan } from '../../src/plan/modell.ts';

export const GESCHUETZT = /^AX_(Person|Anschrift|Namensnummer|Buchung)/;

/** Zusammenhängende Angaben wie `1950-01-01` und zusätzlich ihre einzelnen Wörter. */
function woerter(text: string): string[] {
  const klein = text.toLowerCase();
  return [...klein.split(/\s+/), ...klein.split(/[^\p{L}\p{N}]+/u)].filter((wort) => wort !== '');
}

export interface Schutzliste {
  /** Kennungen aller geschützten Objekte. */
  kennungen: Set<string>;
  /** Wörter, die nur in geschützten Objekten vorkommen. */
  woerter: Set<string>;
  /** Anzahl der geschützten Objekte je Objektart. */
  anzahl: Record<string, number>;
}

/**
 * Personen heißen manchmal wie Straßen. Wörter, die auch in übernommenen Objektarten stehen, beweisen deshalb kein Leck
 * und bleiben außen vor. Dass solche Objekte nicht ins Modell gelangen, sichert der Vergleich der Kennungen.
 */
export function erstelleSchutzliste(stuecke: Iterable<string>, uebernommen: Set<string>): Schutzliste {
  const kennungen = new Set<string>();
  const geschuetzt = new Set<string>();
  const oeffentlich = new Set<string>();
  const anzahl: Record<string, number> = {};
  let objekt: { name: string; ziel: Set<string> } | undefined;
  let text = '';
  const uebertrage = (): void => {
    if (objekt) for (const wort of woerter(text)) objekt.ziel.add(wort);
    text = '';
  };

  const xml = new SaxesParser();
  xml.on('error', () => { throw new Error('Testdatei ist kein gültiges XML'); });
  xml.on('opentag', ({ name, attributes }) => {
    uebertrage();
    const kennung = attributes['gml:id'];
    if (objekt || kennung === undefined) return;
    if (GESCHUETZT.test(name)) {
      kennungen.add(String(kennung));
      anzahl[name] = (anzahl[name] ?? 0) + 1;
      objekt = { name, ziel: geschuetzt };
    } else if (uebernommen.has(name)) {
      objekt = { name, ziel: oeffentlich };
    }
  });
  xml.on('text', (stueck) => { if (objekt) text += stueck; });
  xml.on('closetag', ({ name }) => {
    uebertrage();
    if (name === objekt?.name) objekt = undefined;
  });
  for (const stueck of stuecke) xml.write(stueck);
  xml.close();
  return { kennungen, woerter: new Set([...geschuetzt].filter((wort) => !oeffentlich.has(wort))), anzahl };
}

function* zeichenketten(wert: unknown): Generator<string> {
  if (typeof wert === 'string') yield wert;
  else if (wert && typeof wert === 'object') {
    for (const [name, inhalt] of Object.entries(wert)) {
      if (!Array.isArray(wert)) yield name;
      yield* zeichenketten(inhalt);
    }
  }
}

/** Alle Texte einer DXF-Datei samt Kommentaren, ohne Zahlenwerte und interne Kennungen. */
function* dxfTexte(dxf: string): Generator<string> {
  const zeilen = dxf.split(/\r?\n/);
  for (let i = 0; i + 1 < zeilen.length; i += 2) {
    const code = Number(zeilen[i]);
    if ((code < 10 && code !== 5) || code === 999 || code >= 1000) {
      yield zeilen[i + 1]!.replace(/\\U\+([0-9A-F]{4})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
    }
  }
}

const enthalten = (texte: Iterable<string>, liste: Schutzliste): number => {
  let treffer = 0;
  for (const text of texte) {
    if (liste.kennungen.has(text) || woerter(text).some((wort) => liste.woerter.has(wort))) treffer++;
  }
  return treffer;
};

export const OHNE_FUNDE = { objekte: 0, modell: 0, plan: 0, hinweise: 0, dxf: 0 };

/** Zählt je Ausgabe die Texte mit geschütztem Inhalt. */
export function zaehleFunde(liste: Schutzliste, objekte: NasObjekt[], plan: Plan, hinweise: string[]): typeof OHNE_FUNDE {
  return {
    objekte: objekte.filter(({ typ, id }) => GESCHUETZT.test(typ) || liste.kennungen.has(id)).length,
    modell: enthalten(zeichenketten(objekte), liste),
    plan: enthalten(zeichenketten({ ...plan, hinweise: [] }), liste),
    hinweise: enthalten([...hinweise, ...plan.hinweise], liste),
    dxf: enthalten(dxfTexte(schreibeDxf(plan)), liste),
  };
}

/** Prüft eine Fehlermeldung samt Ursachen, ohne sie auszugeben. Die Ablaufspur nennt darüber hinaus nur Codestellen. */
export function zaehleFundeImFehler(liste: Schutzliste, schritt: () => unknown): number {
  try {
    schritt();
  } catch (fehler) {
    const texte: string[] = [];
    for (let e = fehler; e instanceof Error; e = e.cause) texte.push(e.message);
    return enthalten(texte, liste);
  }
  throw new Error('Der erwartete Fehler blieb aus');
}
