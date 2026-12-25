import { describe, expect, it } from 'vitest';
import { flurstueck, pfeil, text } from './hilfe/nas.ts';
import { plane } from './hilfe/plan.ts';

const linienAuf = (plan: ReturnType<typeof plane>, ebene: string) => plan.linien.filter((l) => l.ebene === ebene);

describe('Flurstücksnummern', () => {
  it('schreibt eine ganze Nummer an die angegebene Stelle', () => {
    const plan = plane(flurstueck('F1', '102'), text('T1', { art: 'ZAE_NEN', ziel: 'F1', pos: '3 4' }));
    expect(plan.texte).toMatchObject([{
      ebene: 'FLURSTUECKSNUMMER', inhalt: '102', x: 3, y: 4, hoehe: 1.25, drehung: 0, horizontal: 'mitte', vertikal: 'mitte',
    }]);
    expect(linienAuf(plan, 'FLURSTUECKSNUMMER')).toHaveLength(0);
  });

  it('setzt Zähler über und Nenner unter einen Bruchstrich', () => {
    const plan = plane(flurstueck('F1', '45', '640'), text('T1', { art: 'ZAE_NEN', ziel: 'F1', pos: '3 4' }));
    const [zaehler, nenner] = plan.texte;
    expect([zaehler!.inhalt, nenner!.inhalt]).toEqual(['45', '640']);
    expect(zaehler!.y).toBeGreaterThan(4);
    expect(nenner!.y + nenner!.hoehe).toBeLessThan(4);
    const [strich] = linienAuf(plan, 'FLURSTUECKSNUMMER');
    expect(strich!.ecken.map((e) => e.y)).toEqual([4, 4]);
    expect((strich!.ecken[0]!.x + strich!.ecken[1]!.x) / 2).toBeCloseTo(3);
  });

  it('dreht den ganzen Bruch um seine Position', () => {
    const plan = plane(flurstueck('F1', '4', '5'), text('T1', { art: 'ZAE_NEN', ziel: 'F1', pos: '0 0', drehwinkel: String(Math.PI / 2) }));
    const [zaehler, nenner] = plan.texte;
    expect(zaehler!.x).toBeLessThan(0);
    expect(nenner!.x).toBeGreaterThan(0);
    expect(zaehler!.y).toBeCloseTo(0);
    expect(zaehler!.drehung).toBeCloseTo(Math.PI / 2);
  });

  it('findet das Flurstück auch, wenn der Text davor steht', () => {
    const plan = plane(text('T1', { art: 'ZAE_NEN', ziel: 'F1' }), flurstueck('F1', '7'));
    expect(plan.texte.map((t) => t.inhalt)).toEqual(['7']);
  });

  it('wertet die Skalierung relativ zum üblichen Wert der Datei', () => {
    const plan = plane(
      ...['F1', 'F2', 'F3'].map((id) => flurstueck(id, '1')),
      text('T1', { art: 'ZAE_NEN', ziel: 'F1', pos: '1 1', skalierung: '0.5' }),
      text('T2', { art: 'ZAE_NEN', ziel: 'F2', pos: '2 2', skalierung: '0.5' }),
      text('T3', { art: 'ZAE_NEN', ziel: 'F3', pos: '3 3', skalierung: '1.0' }),
    );
    expect(plan.texte.map((t) => t.hoehe)).toEqual([1.25, 1.25, 2.5]);
  });

  it('übernimmt die Ausrichtung', () => {
    const plan = plane(flurstueck('F1', '1'), text('T1', { art: 'ZAE_NEN', ziel: 'F1', horizontal: 'linksbündig', vertikal: 'Basis' }));
    expect(plan.texte[0]).toMatchObject({ horizontal: 'links', vertikal: 'basis' });
  });

  it('verwechselt die Textart nicht mit einer verschachtelten Angabe', () => {
    const zusatz = '<zeigtAufExternes><AA_Fachdatenverbindung><art>urn:sn:fdv:3000</art></AA_Fachdatenverbindung></zeigtAufExternes>';
    expect(plane(flurstueck('F1', '9'), text('T1', { art: 'ZAE_NEN', ziel: 'F1', zusatz })).texte).toHaveLength(1);
  });

  it('meldet Flurstücke ohne Nummer im Plan und Texte ohne Flurstück', () => {
    const plan = plane(flurstueck('F1', '9'), text('T1', { art: 'ZAE_NEN', ziel: 'WEG' }));
    expect(plan.texte).toHaveLength(0);
    expect(plan.hinweise).toEqual([
      '1 Flurstücksnummer ohne zugehöriges Flurstück weggelassen',
      '1 Flurstück ohne Nummer im Plan',
    ]);
  });
});

describe('Zuordnungspfeile', () => {
  it('zeichnet Schaft und Spitze am ersten Punkt', () => {
    const plan = plane(flurstueck('F1', '9'), text('T1', { art: 'ZAE_NEN', ziel: 'F1' }), pfeil('P1', 'F1', '0 0 10 0'));
    const [schaft, spitze] = linienAuf(plan, 'ZUORDNUNGSPFEIL');
    expect(schaft!.ecken.map((e) => [e.x, e.y])).toEqual([[0, 0], [10, 0]]);
    expect(schaft!.geschlossen).toBe(false);
    const [a, s, b] = spitze!.ecken;
    expect([s!.x, s!.y]).toEqual([0, 0]);
    expect(a!.x).toBeGreaterThan(0);
    expect(a!.y).toBeCloseTo(-b!.y);
  });

  /** Schaft eines Pfeils zur Nummer an der Stelle 20 0. Bei 1:500 ist sie 1,25 m hoch. */
  const schaftZu = (nummer: [string, string?], punkte: string, drehwinkel?: string) => {
    const plan = plane(flurstueck('F1', ...nummer), text('T1', { art: 'ZAE_NEN', ziel: 'F1', pos: '20 0', drehwinkel }), pfeil('P1', 'F1', punkte));
    return linienAuf(plan, 'ZUORDNUNGSPFEIL')[0]!.ecken.map((e) => [e.x, e.y] as [number, number]);
  };

  it('lässt den Schaft neben der Nummer beginnen statt in ihrer Mitte', () => {
    const [spitze, ende] = schaftZu(['102'], '0 0 20 0');
    expect(spitze).toEqual([0, 0]);
    // Die halbe Nummer ist gut 1 m breit, dazu kommt etwas Luft.
    expect(ende![0]).toBeGreaterThan(17.5);
    expect(ende![0]).toBeLessThan(18.9);
    expect(ende![1]).toBe(0);
  });

  it('hält auch über und unter einem Bruch Abstand', () => {
    const [, ende] = schaftZu(['45', '640'], '20 20 20 0');
    // Der Zähler endet 1,35 mal so hoch wie die Schrift über der Mitte.
    expect(ende![0]).toBeCloseTo(20);
    expect(ende![1]).toBeGreaterThan(1.35 * 1.25);
    expect(ende![1]).toBeLessThan(2.5);
  });

  it('berücksichtigt gedrehte Nummern', () => {
    const quer = schaftZu(['102'], '0 0 20 0', String(Math.PI / 2))[1]!;
    expect(quer[0]).toBeGreaterThan(18.8);
    expect(quer[0]).toBeLessThan(19.4);
  });

  it('entfernt Knickpunkte, die unter der Nummer liegen', () => {
    const ecken = schaftZu(['102'], '0 0 19.5 0 20 0.1');
    expect(ecken).toHaveLength(2);
    expect(ecken[1]![0]).toBeLessThan(18.9);
  });

  it('lässt sehr kurze Pfeile unverändert, damit die Spitze nicht allein steht', () => {
    expect(schaftZu(['102'], '18 0 20 0')).toEqual([[18, 0], [20, 0]]);
  });

  it('lässt Pfeile unverändert, die schon neben der Nummer beginnen', () => {
    expect(schaftZu(['102'], '0 0 17 0')).toEqual([[0, 0], [17, 0]]);
  });
});
