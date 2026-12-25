import { ebenenVon } from '../plan/auswahl.ts';
import { farbeVon } from '../plan/farben.ts';
import { ausdehnung } from '../plan/helfer.ts';
import type { Ebene, Fuellung, Kreis, Linienzug, Plan, PlanText } from '../plan/modell.ts';

/** Sammelt Codepaare und vergibt die eindeutigen Kennungen (Handles). */
class DxfText {
  readonly #zeilen: string[] = [];
  #kennung = 0;

  paar(code: number, wert: string | number): void {
    this.#zeilen.push(String(code), String(wert));
  }

  paare(...liste: [number, string | number][]): void {
    for (const [code, wert] of liste) this.paar(code, wert);
  }

  neueKennung(): string {
    return (++this.#kennung).toString(16).toUpperCase();
  }

  anhaengen(anderer: DxfText): void {
    for (const zeile of anderer.#zeilen) this.#zeilen.push(zeile);
  }

  toString(): string {
    return this.#zeilen.join('\r\n') + '\r\n';
  }
}

const zahl = (wert: number, stellen = 4): string => String(Number(wert.toFixed(stellen)));

/**
 * Schreibt den Plan als DXF im Format AutoCAD 2000 (AC1015), Einheit Meter.
 * `grenzen` bestimmt die Startansicht. Ist nur ein Teil des Plans zu sehen, gibt der Aufrufer sie vor.
 */
export function schreibeDxf(plan: Plan, grenzen = ausdehnung(plan.linien)): string {
  if (grenzen.minX === Infinity) throw new Error('Der Plan enthält keine Linien. Vermutlich fehlen in der Datei Flurstücke und Gebäude. Bitte das Amt um eine Lieferung, die sie enthält.');
  const ebenen = ebenenVon(plan);

  // Der Kopf nennt die nächste freie Kennung, deshalb entsteht der Rest zuerst.
  const rest = new DxfText();
  const modellbereich = rest.neueKennung();
  const papierbereich = rest.neueKennung();
  const plotstil = rest.neueKennung();
  schreibeTabellen(rest, ebenen.map((ebene) => [ebene, farbeVon(ebene, plan.fuellungen.length > 0).nummer]), grenzen, modellbereich, papierbereich, plotstil);
  schreibeBloecke(rest, modellbereich, papierbereich);
  rest.paare([0, 'SECTION'], [2, 'ENTITIES']);
  for (const fuellung of plan.fuellungen) schreibeFuellung(rest, fuellung, modellbereich);
  for (const linie of plan.linien) schreibeLinie(rest, linie, modellbereich);
  for (const kreis of plan.kreise) schreibeKreis(rest, kreis, modellbereich);
  for (const text of plan.texte) schreibeText(rest, text, modellbereich);
  rest.paar(0, 'ENDSEC');
  schreibeObjekte(rest, plotstil);
  rest.paar(0, 'EOF');

  const dxf = new DxfText();
  dxf.paare(
    [0, 'SECTION'], [2, 'HEADER'],
    [9, '$ACADVER'], [1, 'AC1015'],
    [9, '$DWGCODEPAGE'], [3, 'ANSI_1252'],
    [9, '$INSUNITS'], [70, 6],
    [9, '$MEASUREMENT'], [70, 1],
    [9, '$EXTMIN'], [10, zahl(grenzen.minX)], [20, zahl(grenzen.minY)], [30, 0],
    [9, '$EXTMAX'], [10, zahl(grenzen.maxX)], [20, zahl(grenzen.maxY)], [30, 0],
    [9, '$HANDSEED'], [5, rest.neueKennung()],
    [0, 'ENDSEC'],
    // Diese beiden Objektarten gehören nicht zum Grundumfang von AutoCAD 2000 und müssen angemeldet werden.
    [0, 'SECTION'], [2, 'CLASSES'],
    [0, 'CLASS'], [1, 'ACDBDICTIONARYWDFLT'], [2, 'AcDbDictionaryWithDefault'], [3, 'ObjectDBX Classes'], [90, 0], [280, 0], [281, 0],
    [0, 'CLASS'], [1, 'ACDBPLACEHOLDER'], [2, 'AcDbPlaceHolder'], [3, 'ObjectDBX Classes'], [90, 0], [280, 0], [281, 0],
    [0, 'ENDSEC'],
  );
  dxf.anhaengen(rest);
  return dxf.toString();
}

function schreibeTabellen(
  dxf: DxfText,
  ebenen: [Ebene, number][],
  grenzen: ReturnType<typeof ausdehnung>,
  modellbereich: string,
  papierbereich: string,
  plotstil: string,
): void {
  const tabelle = (name: string, eintraege: ((besitzer: string) => void)[]): void => {
    const kennung = dxf.neueKennung();
    dxf.paare([0, 'TABLE'], [2, name], [5, kennung], [330, 0], [100, 'AcDbSymbolTable'], [70, eintraege.length]);
    if (name === 'DIMSTYLE') dxf.paar(100, 'AcDbDimStyleTable');
    for (const eintrag of eintraege) eintrag(kennung);
    dxf.paar(0, 'ENDTAB');
  };
  const eintrag = (typ: string, klasse: string, kennung = dxf.neueKennung()) =>
    (name: string, ...codes: [number, string | number][]) => (besitzer: string): void =>
      dxf.paare(
        [0, typ], [typ === 'DIMSTYLE' ? 105 : 5, kennung], [330, besitzer],
        [100, 'AcDbSymbolTableRecord'], [100, klasse], [2, name], ...codes,
      );

  const breite = grenzen.maxX - grenzen.minX;
  const hoehe = grenzen.maxY - grenzen.minY;

  dxf.paare([0, 'SECTION'], [2, 'TABLES']);
  // Startansicht auf den Plan, sonst zeigen manche Programme zuerst den leeren Nullpunkt.
  tabelle('VPORT', [eintrag('VPORT', 'AcDbViewportTableRecord')(
    '*Active', [70, 0],
    [10, 0], [20, 0], [11, 1], [21, 1],
    [12, zahl(grenzen.minX + breite / 2)], [22, zahl(grenzen.minY + hoehe / 2)],
    [13, 0], [23, 0], [14, 10], [24, 10], [15, 10], [25, 10],
    [16, 0], [26, 0], [36, 1], [17, 0], [27, 0], [37, 0],
    [40, zahl(Math.max(breite, hoehe, 1) * 1.05)], [41, 1.5], [42, 50],
    [43, 0], [44, 0], [50, 0], [51, 0], [71, 0], [72, 1000], [73, 1], [74, 3], [75, 0], [76, 0], [77, 0], [78, 0],
  )]);
  tabelle('LTYPE', [
    ...['ByBlock', 'ByLayer', 'Continuous'].map((name) =>
      eintrag('LTYPE', 'AcDbLinetypeTableRecord')(name, [70, 0], [3, ''], [72, 65], [73, 0], [40, 0])),
    // LibreCAD beachtet nur den Namen und nimmt sein eigenes Muster. Bei DASHED wäre es für kleine Dächer zu grob.
    // Strich der Länge 1 und halb so lange Lücke, jede Linie skaliert das Muster auf ihre Strichlänge.
    eintrag('LTYPE', 'AcDbLinetypeTableRecord')(
      'DASHEDTINY', [70, 0], [3, '__ __ __'], [72, 65], [73, 2], [40, 1.5], [49, 1], [74, 0], [49, -0.5], [74, 0],
    ),
  ]);
  tabelle('LAYER', [['0', 7] as const, ...ebenen].map(([name, farbe]) =>
    eintrag('LAYER', 'AcDbLayerTableRecord')(name, [70, 0], [62, farbe], [6, 'Continuous'], [370, -3], [390, plotstil])));
  tabelle('STYLE', [eintrag('STYLE', 'AcDbTextStyleTableRecord')(
    'Standard', [70, 0], [40, 0], [41, 1], [50, 0], [71, 0], [42, 2.5], [3, 'arial.ttf'], [4, ''],
  )]);
  tabelle('VIEW', []);
  tabelle('UCS', []);
  tabelle('APPID', [eintrag('APPID', 'AcDbRegAppTableRecord')('ACAD', [70, 0])]);
  tabelle('DIMSTYLE', [eintrag('DIMSTYLE', 'AcDbDimStyleTableRecord')('Standard', [70, 0])]);
  tabelle('BLOCK_RECORD', [
    eintrag('BLOCK_RECORD', 'AcDbBlockTableRecord', modellbereich)('*Model_Space'),
    eintrag('BLOCK_RECORD', 'AcDbBlockTableRecord', papierbereich)('*Paper_Space'),
  ]);
  dxf.paar(0, 'ENDSEC');
}

function schreibeBloecke(dxf: DxfText, modellbereich: string, papierbereich: string): void {
  dxf.paare([0, 'SECTION'], [2, 'BLOCKS']);
  for (const [name, besitzer] of [['*Model_Space', modellbereich], ['*Paper_Space', papierbereich]] as const) {
    dxf.paare(
      [0, 'BLOCK'], [5, dxf.neueKennung()], [330, besitzer], [100, 'AcDbEntity'], [8, '0'],
      [100, 'AcDbBlockBegin'], [2, name], [70, 0], [10, 0], [20, 0], [30, 0], [3, name], [1, ''],
      [0, 'ENDBLK'], [5, dxf.neueKennung()], [330, besitzer], [100, 'AcDbEntity'], [8, '0'], [100, 'AcDbBlockEnd'],
    );
  }
  dxf.paar(0, 'ENDSEC');
}

/** Vollflächige Schraffur (HATCH). Löcher sind weitere Ränder und bleiben frei. */
function schreibeFuellung(dxf: DxfText, { ebene, ringe }: Fuellung, besitzer: string): void {
  dxf.paare(
    [0, 'HATCH'], [5, dxf.neueKennung()], [330, besitzer], [100, 'AcDbEntity'], [8, ebene],
    [100, 'AcDbHatch'], [10, 0], [20, 0], [30, 0], [210, 0], [220, 0], [230, 1],
    [2, 'SOLID'], [70, 1], [71, 0], [91, ringe.length],
  );
  ringe.forEach((ring, i) => {
    const mitBogen = ring.some(({ bulge }) => bulge !== 0);
    // 1 kennzeichnet den Außenring, 2 einen Linienzug.
    dxf.paare([92, i === 0 ? 3 : 2], [72, mitBogen ? 1 : 0], [73, 1], [93, ring.length]);
    for (const { x, y, bulge } of ring) {
      dxf.paare([10, zahl(x)], [20, zahl(y)]);
      if (mitBogen) dxf.paar(42, zahl(bulge, 10));
    }
    dxf.paar(97, 0);
  });
  dxf.paare([75, 0], [76, 1], [98, 1], [10, 0], [20, 0]);
}

function schreibeLinie(dxf: DxfText, { ebene, ecken, geschlossen, breite, strichlaenge }: Linienzug, besitzer: string): void {
  dxf.paare(
    [0, 'LWPOLYLINE'], [5, dxf.neueKennung()], [330, besitzer], [100, 'AcDbEntity'], [8, ebene],
    ...(strichlaenge ? [[6, 'DASHEDTINY'], [48, zahl(strichlaenge)]] as [number, string][] : []),
    // 128 lässt das Strichmuster über die Ecken durchlaufen.
    [100, 'AcDbPolyline'], [90, ecken.length], [70, (geschlossen ? 1 : 0) + (strichlaenge ? 128 : 0)],
  );
  if (breite) dxf.paar(43, zahl(breite));
  for (const { x, y, bulge } of ecken) {
    dxf.paare([10, zahl(x)], [20, zahl(y)]);
    if (bulge !== 0) dxf.paar(42, zahl(bulge, 10));
  }
}

function schreibeKreis(dxf: DxfText, { ebene, x, y, radius }: Kreis, besitzer: string): void {
  dxf.paare(
    [0, 'CIRCLE'], [5, dxf.neueKennung()], [330, besitzer], [100, 'AcDbEntity'], [8, ebene],
    [100, 'AcDbCircle'], [10, zahl(x)], [20, zahl(y)], [30, 0], [40, zahl(radius)],
  );
}

const HORIZONTAL: Record<PlanText['horizontal'], number> = { links: 0, mitte: 1, rechts: 2 };
const VERTIKAL: Record<PlanText['vertikal'], number> = { basis: 0, mitte: 2, oben: 3 };

/** Zeichen außerhalb von ASCII als \U+XXXX, damit jedes Programm sie unabhängig von der Zeichentabelle liest. */
const kodiere = (inhalt: string): string =>
  inhalt
    .replace(/[\x00-\x1F]+/g, ' ')
    .replace(/[^\x20-\x7E]/g, (zeichen) => `\\U+${zeichen.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`);

function schreibeText(dxf: DxfText, text: PlanText, besitzer: string): void {
  dxf.paare(
    [0, 'TEXT'], [5, dxf.neueKennung()], [330, besitzer], [100, 'AcDbEntity'], [8, text.ebene],
    [100, 'AcDbText'], [10, zahl(text.x)], [20, zahl(text.y)], [30, 0], [40, zahl(text.hoehe)], [1, kodiere(text.inhalt)],
    [50, zahl((text.drehung * 180) / Math.PI, 6)], [7, 'Standard'], [72, HORIZONTAL[text.horizontal]],
    [11, zahl(text.x)], [21, zahl(text.y)], [31, 0], [100, 'AcDbText'], [73, VERTIKAL[text.vertikal]],
  );
}

/** AutoCAD verlangt an jeder Ebene einen Plotstil. „Normal“ druckt mit den Eigenschaften der Ebene. */
function schreibeObjekte(dxf: DxfText, plotstil: string): void {
  const wurzel = dxf.neueKennung();
  const gruppen = dxf.neueKennung();
  const plotstile = dxf.neueKennung();
  dxf.paare(
    [0, 'SECTION'], [2, 'OBJECTS'],
    [0, 'DICTIONARY'], [5, wurzel], [330, 0], [100, 'AcDbDictionary'], [281, 1], [3, 'ACAD_GROUP'], [350, gruppen],
    [3, 'ACAD_PLOTSTYLENAME'], [350, plotstile],
    [0, 'DICTIONARY'], [5, gruppen], [330, wurzel], [100, 'AcDbDictionary'], [281, 1],
    [0, 'ACDBDICTIONARYWDFLT'], [5, plotstile], [330, wurzel], [100, 'AcDbDictionary'], [281, 1], [3, 'Normal'], [350, plotstil],
    [100, 'AcDbDictionaryWithDefault'], [340, plotstil],
    [0, 'ACDBPLACEHOLDER'], [5, plotstil], [330, plotstile],
    [0, 'ENDSEC'],
  );
}
