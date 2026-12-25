/** Kleiner DXF-Leser nur für Tests: zerlegt eine Datei in Elemente mit ihren Codes. */

export interface DxfElement {
  typ: string;
  codes: [number, string][];
}

export function leseAbschnitt(dxf: string, abschnitt: string): DxfElement[] {
  const zeilen = dxf.split(/\r?\n/);
  const elemente: DxfElement[] = [];
  let aktuell = '';
  for (let i = 0; i + 1 < zeilen.length; i += 2) {
    const code = Number(zeilen[i]);
    const wert = zeilen[i + 1]!;
    if (code === 0) {
      if (wert === 'ENDSEC') aktuell = '';
      elemente.push({ typ: wert, codes: [] });
      if (aktuell !== abschnitt) elemente.pop();
      if (wert === 'SECTION') aktuell = zeilen[i + 3]!;
    } else if (aktuell === abschnitt && elemente.length > 0) {
      elemente.at(-1)!.codes.push([code, wert]);
    }
  }
  return elemente;
}

export const wert = (element: DxfElement, code: number): string | undefined =>
  element.codes.find(([c]) => c === code)?.[1];

export const werte = (element: DxfElement, code: number): string[] =>
  element.codes.filter(([c]) => c === code).map(([, w]) => w);

/** Alle Eckpunkte der Polylinien einer Ebene, auf Millimeter gerundet. */
export function eckpunkte(elemente: DxfElement[], ebene: string): Set<string> {
  const punkte = new Set<string>();
  for (const e of elemente) {
    if (e.typ !== 'LWPOLYLINE' || wert(e, 8) !== ebene) continue;
    const y = werte(e, 20);
    werte(e, 10).forEach((x, i) => punkte.add(`${Number(x).toFixed(3)} ${Number(y[i]).toFixed(3)}`));
  }
  return punkte;
}
