/** Was eine NAS-Datei über ihr Koordinatensystem sagt. */
export interface Systemangaben {
  /** Zentrale Angaben, die für Geometrien ohne eigene Angabe gelten. */
  standard: Set<string>;
  /** Angaben direkt an den übernommenen Geometrien. */
  geometrien: Set<string>;
  /** Ob mindestens eine übernommene Geometrie keine eigene Angabe hat. */
  ohneAngabe: boolean;
}

const PRAEFIX = 'urn:adv:crs:';

/** So nennen Online-Dienste die Systeme: EPSG 25832 ist ETRS89 mit UTM-Zone 32. */
const EPSG = /^urn:ogc:def:crs:EPSG:[^:]*:258(3[1-3])$/;

/** Kurzname wie `ETRS89_UTM32`, andere Schreibweisen bleiben unverändert. */
export const systemname = (angabe: string): string => {
  const zone = EPSG.exec(angabe)?.[1];
  if (zone) return `ETRS89_UTM${zone}`;
  return angabe.startsWith(PRAEFIX) ? angabe.slice(PRAEFIX.length) : angabe;
};

/** Bestimmt das Koordinatensystem des Plans. Angaben an der Geometrie gehen der zentralen Angabe vor. */
export function bestimmeKoordinatensystem(
  { standard, geometrien, ohneAngabe }: Systemangaben,
): { koordinatensystem: string | undefined; hinweise: string[] } {
  const zentral = [...standard];
  const eigene = [...geometrien];
  const benutzt = ohneAngabe && zentral.length === 1 ? [...new Set([...eigene, ...zentral])] : eigene;
  if (benutzt.length > 1) {
    throw new Error(`Die Datei enthält verschiedene Koordinatensysteme (${benutzt.sort().join(', ')}). ` +
      'In einem gemeinsamen Plan lägen Teile an der falschen Stelle. Bitte das Amt um eine Datei mit nur einem Koordinatensystem.');
  }

  const [system] = benutzt;
  if (system) {
    const abweichend = zentral.filter((angabe) => angabe !== system);
    const hinweise: string[] = [];
    if (ohneAngabe && zentral.length !== 1) {
      hinweise.push(`Nur ein Teil der Geometrien nennt ein Koordinatensystem, für alle wird ${system} angenommen`);
    } else if (abweichend.length > 0) {
      hinweise.push(`Zentral ist ${abweichend.join(', ')} angegeben, die Geometrien nennen ${system}. Es gilt die Angabe der Geometrien`);
    }
    return { koordinatensystem: system, hinweise };
  }
  if (zentral.length === 1) return { koordinatensystem: zentral[0], hinweise: [] };
  return {
    koordinatensystem: undefined,
    hinweise: [zentral.length === 0
      ? 'Die Datei nennt kein Koordinatensystem, die Koordinaten sind unverändert übernommen'
      : `Das Koordinatensystem ist nicht eindeutig (${zentral.join(', ')}), die Koordinaten sind unverändert übernommen`],
  };
}
