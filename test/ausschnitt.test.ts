import { describe, expect, it } from 'vitest';
import type { Bereich } from '../src/nas/geometrie.ts';
import { schneideZu } from '../src/plan/auswahl.ts';
import type { Ebene, Plan } from '../src/plan/modell.ts';
import { bogen, flaeche, gebaeudeMitGeschossen, lage, linie, mehrteilig, objekt, pfeil, punktort, grenzpunkt, strasse, hausnummer, text } from './hilfe/nas.ts';
import { plane } from './hilfe/plan.ts';

const rechteck = (minX: number, minY: number, maxX: number, maxY: number): Bereich => ({ minX, minY, maxX, maxY });
const quadrat = (x: number, y: number, seite: number): string =>
  linie(`${x} ${y} ${x + seite} ${y} ${x + seite} ${y + seite} ${x} ${y + seite} ${x} ${y}`);
const mitFlaeche = (typ: string, id: string, geometrie: string, zusatz = ''): string =>
  objekt(typ, id, `<position>${geometrie}</position>${zusatz}`);
const grundstueck = (id: string, geometrie: string, zaehler = '1', nenner?: string): string =>
  mitFlaeche('AX_Flurstueck', id, geometrie, '<flurstuecksnummer><AX_Flurstuecksnummer>' +
    `<zaehler>${zaehler}</zaehler>${nenner ? `<nenner>${nenner}</nenner>` : ''}</AX_Flurstuecksnummer></flurstuecksnummer>`);
/** Eine Linie steht im Format ohne den Rahmen, den sie in einem Ring hat. */
const kurve = (posList: string): string => `<position>${linie(posList).replace(/<\/?gml:curveMember>/g, '')}</position>`;
const linien = (plan: Plan, ebene: Ebene) => plan.linien.filter((l) => l.ebene === ebene);
const inhalte = (plan: Plan): string[] => plan.texte.map(({ inhalt }) => inhalt);

describe('schneideZu: Flächen und Linien', () => {
  const NACHBARN = plane(...[0, 10, 20, 30].map((x, i) => grundstueck(`F${i}`, flaeche(quadrat(x, 0, 10)))));

  it('behält alle Flurstücke, die das Rechteck berührt, unzerschnitten', () => {
    // Beginnt mitten im ersten und endet mitten im dritten Flurstück.
    expect(schneideZu(NACHBARN, rechteck(5, 4, 25, 6)).linien).toEqual(NACHBARN.linien.slice(0, 3));
  });

  it('behält ein Flurstück ganz, auch wenn das Rechteck nur ein kleines Stück davon erfasst', () => {
    expect(schneideZu(NACHBARN, rechteck(-5, -5, 0.1, 0.1)).linien).toEqual(NACHBARN.linien.slice(0, 1));
  });

  it('behält ein Flurstück, das den Ausschnitt ganz umschließt', () => {
    expect(schneideZu(NACHBARN, rechteck(12, 4, 13, 5)).linien).toEqual([NACHBARN.linien[1]]);
  });

  it('zählt eine Berührung genau am Rand mit', () => {
    expect(schneideZu(NACHBARN, rechteck(40, 0, 50, 10)).linien).toEqual([NACHBARN.linien[3]]);
  });

  it('behält eine Linie, die den Ausschnitt nur durchquert', () => {
    const plan = plane(objekt('AX_BesondereFlurstuecksgrenze', 'B', `${kurve('-50 5 50 5')}<artDerFlurstuecksgrenze>3000</artDerFlurstuecksgrenze>`));
    expect(plan.linien).toHaveLength(1);
    expect(schneideZu(plan, rechteck(0, 0, 10, 10)).linien).toEqual(plan.linien);
    expect(schneideZu(plan, rechteck(0, 6, 10, 10)).linien).toEqual([]);
  });

  it('beachtet, wie weit sich ein Bogen wölbt', () => {
    // Halbkreis mit Radius 10, seine Sehne liegt auf x = 0.
    const plan = plane(grundstueck('F', flaeche(bogen('0 -10 10 0 0 10') + linie('0 10 0 -10'))));
    expect(schneideZu(plan, rechteck(9, -1, 20, 1)).linien).toHaveLength(1);
    expect(schneideZu(plan, rechteck(9, 8, 20, 9)).linien).toHaveLength(0);
  });

  it('behält auch die Löcher einer Fläche, die weit vom Ausschnitt entfernt liegen', () => {
    const plan = plane(grundstueck('F', flaeche(quadrat(0, 0, 100), quadrat(80, 80, 10))));
    expect(schneideZu(plan, rechteck(5, 5, 6, 6)).linien).toEqual(plan.linien);
    expect(plan.linien).toHaveLength(2);
  });

  it('lässt eine Fläche weg, wenn der Ausschnitt ganz in ihrem Loch liegt', () => {
    const plan = plane(grundstueck('F', flaeche(quadrat(0, 0, 100), quadrat(40, 40, 20))));
    expect(schneideZu(plan, rechteck(45, 45, 50, 50)).linien).toEqual([]);
  });

  it('behält alle Teile eines Flurstücks aus mehreren Flächen', () => {
    const plan = plane(grundstueck('F', mehrteilig(flaeche(quadrat(0, 0, 10)), flaeche(quadrat(50, 0, 10)))));
    expect(schneideZu(plan, rechteck(1, 1, 2, 2)).linien).toHaveLength(2);
  });

  it('behandelt Füllungen wie die Umrisse, samt Löchern', () => {
    const ecken = (x: number, seite: number) => [[x, x], [x + seite, x], [x + seite, x + seite], [x, x + seite]].map(([a, b]) => ({ x: a!, y: b!, bulge: 0 }));
    const plan: Plan = {
      fuellungen: [{ ebene: 'FUELLUNG_VERKEHR', ringe: [ecken(0, 100), ecken(40, 20)] }], linien: [], kreise: [], texte: [], hinweise: [],
    };
    expect(schneideZu(plan, rechteck(5, 5, 6, 6)).fuellungen).toEqual(plan.fuellungen);
    expect(schneideZu(plan, rechteck(45, 45, 50, 50)).fuellungen).toEqual([]);
  });

  it('behält Teile eines Gebäudes, das ganz bleibt, aber keine Teile anderer Gebäude', () => {
    const plan = plane(
      mitFlaeche('AX_Gebaeude', 'G1', flaeche(quadrat(0, 0, 20))), mitFlaeche('AX_Bauteil', 'T1', flaeche(quadrat(15, 0, 5))),
      mitFlaeche('AX_Gebaeude', 'G2', flaeche(quadrat(40, 0, 20))), mitFlaeche('AX_Bauteil', 'T2', flaeche(quadrat(40, 0, 5))),
    );
    const neu = schneideZu(plan, rechteck(-5, -5, 5, 5));
    expect(neu.linien).toEqual([linien(plan, 'GEBAEUDE')[0], linien(plan, 'GEBAEUDETEIL')[0]]);
  });
});

describe('schneideZu: Punkte, Texte und Zeichen', () => {
  it('behält nur Grenzpunkte im Ausschnitt', () => {
    const plan = plane(grenzpunkt('P1', '1000'), punktort('O1', 'P1', '0 0'), grenzpunkt('P2', '1000'), punktort('O2', 'P2', '10 0'));
    expect(schneideZu(plan, rechteck(-1, -1, 1, 1)).kreise).toEqual([plan.kreise[0]]);
  });

  it('wählt Straßennamen ohne Flurstück nach ihrer Position', () => {
    const plan = plane(strasse('S', 'x'), ...['5 5', '50 5'].map((pos, i) =>
      text(`T${i}`, { art: 'Strasse', ziel: 'S', pos, schriftinhalt: `Straße ${i}` })));
    expect(inhalte(schneideZu(plan, rechteck(0, 0, 10, 10)))).toEqual(['Straße 0']);
  });

  describe('Straßennamen', () => {
    /** Straße aus zwei Flurstücken von x = 0 bis 100 und 100 bis 200, daneben ein fremdes Flurstück. */
    const strassenplan = (...positionen: string[]) => {
      const stueck = (id: string, x: number, ziel: string) => mitFlaeche('AX_Flurstueck', id,
        flaeche(linie(`${x} 0 ${x + 100} 0 ${x + 100} 10 ${x} 10 ${x} 0`)), `<zeigtAuf xlink:href="urn:adv:oid:${ziel}"/>`);
      return plane(stueck('F1', 0, 'L1'), stueck('F2', 100, 'L1'), stueck('F3', 300, 'L2'),
        lage('L1', { klartext: 'x' }), lage('L2', { klartext: 'y' }),
        ...positionen.map((pos, i) => text(`T${i}`, { art: 'Strasse', ziel: 'L1', pos, schriftinhalt: `Name ${i}` })));
    };

    it('kommen mit dem Straßenflurstück mit, auf dem sie stehen', () => {
      const plan = strassenplan('90 5', '110 5');
      expect(inhalte(schneideZu(plan, rechteck(1, 1, 2, 2)))).toEqual(['Name 0']);
      expect(inhalte(schneideZu(plan, rechteck(99, 1, 101, 2)))).toEqual(['Name 0', 'Name 1']);
    });

    it('kommen mit jedem Flurstück der Straße mit, wenn sie daneben stehen', () => {
      expect(inhalte(schneideZu(strassenplan('150 20'), rechteck(1, 1, 2, 2)))).toEqual(['Name 0']);
    });

    it('kommen nicht mit einem Flurstück mit, das zu einer anderen Straße gehört', () => {
      expect(inhalte(schneideZu(strassenplan('350 5', '90 5'), rechteck(390, 1, 391, 2)))).toEqual([]);
    });
  });

  it('nimmt die Nummer eines berührten Flurstücks samt Bruchstrich und Pfeil mit', () => {
    const plan = plane(grundstueck('F', flaeche(quadrat(0, 0, 10)), '12', '3'), pfeil('P', 'F', '9 9 40 40'),
      text('T', { art: 'ZAE_NEN', ziel: 'F', pos: '50 50' }));
    const neu = schneideZu(plan, rechteck(-5, -5, 1, 1));
    expect(inhalte(neu)).toEqual(['12', '3']);
    expect(neu.linien).toEqual(plan.linien);
  });

  it('zieht über eine Nummer im Ausschnitt kein Flurstück herein, lässt sie aber nicht ohne Pfeil', () => {
    const plan = plane(grundstueck('F', flaeche(quadrat(0, 0, 10)), '12', '3'), pfeil('P', 'F', '9 9 40 40'),
      text('T', { art: 'ZAE_NEN', ziel: 'F', pos: '50 50' }));
    const neu = schneideZu(plan, rechteck(48, 48, 52, 52));
    expect(linien(neu, 'GRENZE')).toEqual([]);
    expect(linien(neu, 'ZUORDNUNGSPFEIL')).toHaveLength(2);
    expect(inhalte(neu)).toEqual(['12', '3']);
  });

  it('trennt Zähler und Nenner nicht, wenn der Rand zwischen ihnen verläuft', () => {
    const plan = plane(grundstueck('F', flaeche(quadrat(0, 0, 10)), '12', '3'), text('T', { art: 'ZAE_NEN', ziel: 'F', pos: '50 50' }));
    expect(inhalte(schneideZu(plan, rechteck(40, 50.1, 60, 60)))).toEqual(['12', '3']);
  });

  it('nimmt Hausnummer und Geschosszahl mit ihrem Gebäude mit', () => {
    const haus = (id: string, x: number) => mitFlaeche('AX_Gebaeude', id, flaeche(quadrat(x, 0, 20)),
      `<anzahlDerOberirdischenGeschosse>2</anzahlDerOberirdischenGeschosse><zeigtAuf xlink:href="urn:adv:oid:H${id}"/>`);
    const plan = plane(haus('1', 0), haus('2', 50), hausnummer('H1', '7'), hausnummer('H2', '9'),
      text('T1', { art: 'HNR', ziel: 'H1', pos: '18 18' }), text('T2', { art: 'HNR', ziel: 'H2', pos: '55 5' }));
    expect(inhalte(plan)).toHaveLength(4);
    expect(inhalte(schneideZu(plan, rechteck(-5, -5, 1, 1))).sort()).toEqual(['7', 'II']);
  });

  it('nimmt die Geschosszahl nicht ohne Gebäude mit', () => {
    const plan = plane(gebaeudeMitGeschossen('G', '2', quadrat(0, 0, 10)));
    expect(inhalte(schneideZu(plan, rechteck(20, 20, 30, 30)))).toEqual([]);
  });

  it('zerlegt Symbole nicht', () => {
    const plan = plane(mitFlaeche('AX_Gebaeude', 'G', flaeche(quadrat(100, 100, 10)), '<gebaeudefunktion>2461</gebaeudefunktion>'),
      objekt('AP_PPO', 'S', '<position><gml:Point><gml:pos>0 0</gml:pos></gml:Point></position><art>GFK</art><dientZurDarstellungVon xlink:href="urn:adv:oid:G"/>'));
    const symbol = linien(plan, 'SYMBOL');
    expect(symbol).toHaveLength(1);
    // Erfasst nur eine Ecke des Hauses, nicht die Position des Buchstabens.
    const neu = schneideZu(plan, rechteck(-5, -5, -1, -1));
    expect(neu.linien).toEqual(symbol);
    expect(inhalte(neu)).toEqual(['P']);
  });

  it('behält die Zeichen eines Knicks entlang des ganzen Walls', () => {
    const plan = plane(objekt('AX_DammWallDeich', 'W', `${kurve('0 0 100 0')}<art>2000</art>`));
    expect(plan.linien.length).toBeGreaterThan(10);
    expect(schneideZu(plan, rechteck(-1, -1, 1, 1)).linien).toEqual(plan.linien);
  });
});

describe('schneideZu', () => {
  const plan = plane(grundstueck('F', flaeche(quadrat(0, 0, 10))));

  it('liefert für einen Ausschnitt neben dem Plan nichts', () => {
    const { linien: l, fuellungen, kreise, texte } = schneideZu(plan, rechteck(100, 100, 200, 200));
    expect([l, fuellungen, kreise, texte]).toEqual([[], [], [], []]);
  });

  it('behält Notiz und Hinweise und verändert den ursprünglichen Plan nicht', () => {
    const notiz = { ebene: 'NULLPUNKT', inhalt: 'x', x: 0, y: -9, hoehe: 1, drehung: 0, horizontal: 'links', vertikal: 'basis' } as const;
    const mitNotiz: Plan = { ...plan, texte: [notiz] };
    const vorher = structuredClone(mitNotiz);
    const neu = schneideZu(mitNotiz, rechteck(100, 100, 200, 200));
    expect(neu.texte).toEqual([notiz]);
    expect(neu.hinweise).toEqual(plan.hinweise);
    expect(mitNotiz).toEqual(vorher);
  });
});
