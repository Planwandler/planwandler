import { describe, expect, it } from 'vitest';
import { NasLeser } from '../src/nas/leser.ts';
import { erstellePlan } from '../src/plan/aufloesen.ts';
import { auszug, flurstueck, gebaeude, hausnummer, pfeil, strasse, text } from './hilfe/nas.ts';
import { plane } from './hilfe/plan.ts';

/** NRW nennt die Basiskarte nur in einem Verweis, die Katasterkarten stehen als Text da. */
const angabe = (modell: string): string => (modell.startsWith('DKKM')
  ? `<advStandardModell>${modell}</advStandardModell>`
  : `<sonstigesModell xlink:href="https://example.org/AA_WeitereModellart/${modell}" xlink:title="${modell}"/>`);
const fuer = (xml: string, ...modelle: string[]): string =>
  xml.replace('>', `>${modelle.map((m) => `<modellart><AA_Modellart>${angabe(m)}</AA_Modellart></modellart>`).join('')}`);
const nummer = (id: string, x: number): string => text(id, { art: 'ZAE_NEN', ziel: 'F1', pos: `${x} 0` });
const stellen = (plan: ReturnType<typeof plane>): number[] => plan.texte.map(({ x }) => x);

describe('Texte für verschiedene Karten', () => {
  it('stehen nur einmal im Plan, wenn es sie auch für die Basiskarte 1:5000 gibt', () => {
    const plan = plane(flurstueck('F1', '7'), fuer(nummer('T1', 1), 'NWABKK5'), fuer(nummer('T2', 2), 'DKKM500', 'DKKM1000'));
    expect(stellen(plan)).toEqual([2]);
  });

  it('kommen notfalls aus der Basiskarte, damit nichts fehlt', () => {
    expect(stellen(plane(flurstueck('F1', '7'), fuer(nummer('T1', 1), 'NWABKK5')))).toEqual([1]);
  });

  it('richten sich nach dem Maßstab', () => {
    const objekte = [flurstueck('F1', '7'), fuer(nummer('T1', 1), 'DKKM500'), fuer(nummer('T2', 2), 'DKKM1000')];
    expect(stellen(plane(...objekte))).toEqual([1]);
    const leser = new NasLeser();
    leser.schreibe(auszug(...objekte));
    expect(stellen(erstellePlan(leser.beende().objekte, { massstab: 1000 }))).toEqual([2]);
  });

  it('bleiben alle, wenn sie zur selben Karte gehören oder keine nennen', () => {
    expect(stellen(plane(flurstueck('F1', '7'), nummer('T1', 1), nummer('T2', 2)))).toEqual([1, 2]);
    expect(stellen(plane(flurstueck('F1', '7'), fuer(nummer('T1', 1), 'DKKM500'), fuer(nummer('T2', 2), 'DKKM500')))).toEqual([1, 2]);
  });

  it('verlieren ihren Pfeil nur zusammen mit der Nummer', () => {
    const pfeile = (...objekte: string[]): number => plane(flurstueck('F1', '7'), ...objekte).linien.filter(({ ebene }) => ebene === 'ZUORDNUNGSPFEIL').length;
    expect(pfeile(fuer(nummer('T1', 1), 'DKKM500'), fuer(nummer('T2', 2), 'DKKM1000'), fuer(pfeil('P1', 'F1', '9 9 20 20'), 'DKKM1000'))).toBe(0);
    expect(pfeile(fuer(nummer('T1', 1), 'DKKM1000'), fuer(pfeil('P1', 'F1', '9 9 20 20'), 'DKKM500', 'DKKM1000'))).toBe(2);
    // Die Nummer gilt für beide Karten, der Pfeil steht nur in einer. Ohne ihn wüsste niemand, wohin sie gehört.
    const beide = fuer(nummer('T1', 1), 'DKKM500', 'DKKM1000');
    const [fein, grob] = ['DKKM500', 'DKKM1000'].map((modell, i) => fuer(pfeil(`P${i}`, 'F1', '9 9 20 20'), modell)) as [string, string];
    expect(pfeile(beide, grob)).toBe(2);
    expect(pfeile(beide, fein, grob)).toBe(2);
  });

  it('gelten auch für Straßen und Häuser einzeln', () => {
    const plan = plane(strasse('S1', 'Musterweg'), gebaeude('G1', 'H1'), hausnummer('H1', '5'), hausnummer('H2', '6'),
      fuer(text('T1', { art: 'HNR', ziel: 'H1', pos: '1 0' }), 'DKKM500'), fuer(text('T2', { art: 'HNR', ziel: 'H2', pos: '2 0' }), 'NWABKK5'));
    expect(stellen(plan)).toEqual([1, 2]);
  });
});
