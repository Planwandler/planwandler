import type { Ecke, Punkt } from '../nas/geometrie.ts';
import type { NasObjekt } from '../nas/leser.ts';
import { melde } from './helfer.ts';
import type { Ebene, Plan, Zugehoerig } from './modell.ts';

/** Ein Strich der Zeichnung: Punkte in Papiermillimetern um die Einfügestelle, wahlweise mit Bogen zum nächsten Punkt. */
interface Strich {
  punkte: [x: number, y: number, bulge?: number][];
  geschlossen?: boolean;
}

interface Zeichnung {
  ebene: Ebene;
  striche: Strich[];
  /** Steht aufrecht in der Mitte des Symbols. */
  buchstabe?: string;
  /** Haken und Pfeile richten sich nach dem Gelände, alle anderen Symbole stehen aufrecht. */
  drehbar?: boolean;
}

const BUCHSTABE_MM = 3;

const kreis = (x: number, y: number, radius: number): Strich =>
  ({ punkte: [[x - radius, y, 1], [x + radius, y, 1]], geschlossen: true });
const QUADRAT: Strich = { punkte: [[-2, -2], [2, -2], [2, 2], [-2, 2]], geschlossen: true };
const HAUS: Strich = { punkte: [[-2.5, -3], [2.5, -3], [2.5, 2], [0, 3.2], [-2.5, 2]], geschlossen: true };

const HAKEN: Zeichnung = { ebene: 'ZUORDNUNGSHAKEN', drehbar: true, striche: [{ punkte: [[0, 0], [0, 2], [1, 1]] }] };
/** Zeigt ohne Drehung nach links, so ist der Winkel in den Daten gemeint. */
const FLIESSPFEIL: Zeichnung = {
  ebene: 'FLIESSRICHTUNG', drehbar: true, striche: [{ punkte: [[-3, 0], [3, 0]] }, { punkte: [[-1.5, 0.6], [-3, 0], [-1.5, -0.6]] }],
};
const UMSPANNSTATION: Zeichnung = {
  ebene: 'SYMBOL',
  striche: [QUADRAT, { punkte: [[0.3, 1.5], [-0.5, 0], [0.5, 0.2], [-0.2, -1.5]] }, { punkte: [[-0.5, -0.8], [-0.2, -1.5], [0.4, -1]] }],
};
const KINDERGARTEN: Zeichnung = {
  ebene: 'SYMBOL',
  striche: [HAUS, kreis(0, 1, 0.5), { punkte: [[0, 0.5], [0, -1]] }, { punkte: [[-1, 0], [1, 0]] }, { punkte: [[-0.8, -2.3], [0, -1], [0.8, -2.3]] }],
};
const KLEINGARTEN: Zeichnung = {
  ebene: 'SYMBOL', striche: [HAUS, kreis(0, 0.8, 0.35), kreis(-1.2, -1.6, 0.35), kreis(1.2, -1.6, 0.35)],
};
const PARKPLATZ: Zeichnung = { ebene: 'SYMBOL', striche: [QUADRAT], buchstabe: 'P' };
const PARKHAUS: Zeichnung = { ebene: 'SYMBOL', striche: [HAUS], buchstabe: 'P' };
const SUMPF: Zeichnung = { ebene: 'SYMBOL', striche: [{ punkte: [[-1.5, 0.4], [3, 0.4]] }, { punkte: [[-3, -0.4], [1.5, -0.4]] }] };
/** Gekreuzte Hämmer. */
const TAGEBAU: Zeichnung = {
  ebene: 'SYMBOL',
  striche: [
    { punkte: [[-2, -2], [1.4, 1.4]] }, { punkte: [[2, -2], [-1.4, 1.4]] },
    { punkte: [[0.6, 2.2], [2.2, 0.6]] }, { punkte: [[-0.6, 2.2], [-2.2, 0.6]] },
  ],
};

const HAKEN_BODENSCHAETZUNG: Zeichnung = { ebene: 'BODENSCHAETZUNG', drehbar: true, striche: [{ punkte: [[0, 0], [0, 4.5], [2.5, 2]] }] };
/** Umgibt die Wertzahl eines Grablochs. */
const WERTZAHLKREIS: Zeichnung = { ebene: 'BODENSCHAETZUNG', striche: [kreis(0, 0, 2.25)] };

/** Je Art des Symbols, Objektart und Funktion des Objekts, zu dem es gehört. Fehlt die Funktion, gilt es für alle. */
const ZEICHNUNGEN: Record<string, Zeichnung> = {
  'Haken AX_Flurstueck': HAKEN,
  'Haken AX_Bodenschaetzung': HAKEN_BODENSCHAETZUNG,
  'WGL AX_GrablochDerBodenschaetzung': WERTZAHLKREIS,
  'Fließpfeil AX_Fliessgewaesser': FLIESSPFEIL,
  'GFK AX_Gebaeude 2461': PARKHAUS,
  'GFK AX_Gebaeude 2462': PARKHAUS,
  'GFK AX_Gebaeude 2523': UMSPANNSTATION,
  'GFK AX_Gebaeude 3065': KINDERGARTEN,
  'FKT AX_Platz 5310': PARKPLATZ,
  'FKT AX_SportFreizeitUndErholungsflaeche 4440': KLEINGARTEN,
  'FKT AX_TagebauGrubeSteinbruch': TAGEBAU,
  'Sumpf AX_Sumpf': SUMPF,
};

const KREUZ: Strich[] = [{ punkte: [[-1, -1], [1, 1]] }, { punkte: [[-1, 1], [1, -1]] }];

/** Zeichnet die Symbole, deren Platz das Amt festgelegt hat, und die Standorte der Grablöcher. */
export function zeichneSymbole(objekte: NasObjekt[], plan: Plan, meter: (mm: number) => number): void {
  for (const { id, typ, punkte } of objekte) {
    if (typ !== 'AX_GrablochDerBodenschaetzung') continue;
    // Das Kreuz passt in einen Kreis mit 1,5 mm Radius.
    for (const punkt of punkte) zeichne({ ebene: 'BODENSCHAETZUNG', striche: KREUZ }, punkt, 0, plan, (mm) => meter(mm * 1.5 * Math.SQRT1_2), { gruppe: id });
  }
  const symbole = objekte.filter(({ typ }) => typ === 'AP_PPO');
  const gesucht = new Set(symbole.flatMap(({ verweise }) => verweise.dientZurDarstellungVon ?? []));
  const ziele = new Map(objekte.filter(({ id }) => gesucht.has(id)).map((o) => [o.id, o]));
  const gezeichnet = new Set<string>();
  let unbekannt = 0;
  for (const { id, felder, punkte, verweise } of symbole) {
    // Symbole zu Objekten, die der Leser nicht übernimmt, gehören zu Inhalten außerhalb des Plans.
    const ziel = ziele.get(verweise.dientZurDarstellungVon?.[0] ?? '');
    if (!ziel) continue;
    const art = `${felder.art} ${ziel.typ}`;
    const zeichnung = ZEICHNUNGEN[`${art} ${ziel.felder.gebaeudefunktion ?? ziel.felder.funktion}`] ?? ZEICHNUNGEN[art];
    if (!zeichnung) {
      unbekannt++;
      continue;
    }
    for (const [i, punkt] of punkte.entries()) {
      const drehung = zeichnung.drehbar ? Number(felder.drehwinkel ?? 0) : 0;
      const schluessel = [art, punkt.x, punkt.y, drehung].join('|');
      if (gezeichnet.has(schluessel)) continue;
      gezeichnet.add(schluessel);
      zeichne(zeichnung, punkt, drehung, plan, (mm) => meter(mm) * Number(felder.skalierung || 1),
        // Kreis und Kreuz eines Grablochs gehören zusammen.
        { gruppe: ziel.typ === 'AX_GrablochDerBodenschaetzung' ? ziel.id : `${id} ${i}` });
    }
  }
  melde(plan, unbekannt, 'Symbol', 'Symbole', 'weggelassen, noch nicht unterstützt');
}

/** Kreis mit Kreuz für Bauwerke, von denen nur der Standort bekannt ist. */
export function zeichneStandort(punkt: Punkt, plan: Plan, meter: (mm: number) => number, gruppe: string): void {
  const e = Math.SQRT1_2;
  const striche: Strich[] = [kreis(0, 0, 1), { punkte: [[-e, -e], [e, e]] }, { punkte: [[-e, e], [e, -e]] }];
  zeichne({ ebene: 'BAUWERK', striche }, punkt, 0, plan, meter, { gruppe });
}

const STRAUCH: Zeichnung = { ebene: 'WALL', striche: [kreis(0, 0, 0.6)] };
const QUERSTRICH: Zeichnung = { ebene: 'WALL', drehbar: true, striche: [{ punkte: [[0, -1], [0, 1]] }] };

/** Zeichen entlang eines Knicks. Der Strich steht quer zur Richtung des Walls. */
export function zeichneKnickzeichen(
  art: 'strauch' | 'strich', ort: Punkt, richtung: number, plan: Plan, meter: (mm: number) => number, wall: string,
): void {
  zeichne(art === 'strauch' ? STRAUCH : QUERSTRICH, ort, art === 'strauch' ? 0 : richtung, plan, meter, { traeger: [wall] });
}

function zeichne(
  { ebene, striche, buchstabe }: Zeichnung, ort: Punkt, drehung: number, plan: Plan, meter: (mm: number) => number, zugehoerig: Zugehoerig,
): void {
  const [cos, sin] = [Math.cos(drehung), Math.sin(drehung)];
  const ecke = ([x, y, bulge = 0]: Strich['punkte'][number]): Ecke =>
    ({ x: ort.x + meter(x * cos - y * sin), y: ort.y + meter(x * sin + y * cos), bulge });
  plan.linien.push(...striche.map(({ punkte, geschlossen = false }) => ({ ebene, ...zugehoerig, ecken: punkte.map(ecke), geschlossen })));
  if (buchstabe) {
    plan.texte.push({
      ebene, ...zugehoerig, inhalt: buchstabe, x: ort.x, y: ort.y, hoehe: meter(BUCHSTABE_MM), drehung: 0, horizontal: 'mitte', vertikal: 'mitte',
    });
  }
}
