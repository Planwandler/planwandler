import { describe, expect, it } from 'vitest';
import type { Bereich } from '../src/nas/geometrie.ts';
import type { NasObjekt } from '../src/nas/leser.ts';
import { VereinfachtLeser } from '../src/nas/vereinfacht.ts';
import { erstellePlan } from '../src/plan/aufloesen.ts';
import type { PlanText } from '../src/plan/modell.ts';
import { setzeTexte } from '../src/plan/textstellen.ts';
import { einfach, einfacheAntwort, rechteck } from './hilfe/vereinfacht.ts';

const UEBERALL: Bereich = { minX: -1000, minY: -1000, maxX: 1000, maxY: 1000 };
type Kasten = [number, number, number, number];
const flurstueck = (id: string, ort: Kasten, felder: Record<string, string> = {}): string => einfach('Flurstueck', id, rechteck(...ort), { flurstnr: id, ...felder });
const haus = (id: string, ort: Kasten, lagebeztxt = ''): string => einfach('GebaeudeBauwerk', id, rechteck(...ort), { gebnutzbez: 'Gebäude', lagebeztxt });

function lies(...objekte: string[]): NasObjekt[] {
  const leser = new VereinfachtLeser();
  leser.schreibe(einfacheAntwort(objekte));
  return leser.beende().objekte;
}
function beschrifte(bereich: Bereich, ...xml: string[]): PlanText[] {
  const objekte = lies(...xml);
  return erstellePlan([...objekte, ...setzeTexte(objekte, bereich)], { massstab: 500 }).texte;
}
const nurEiner = (texte: PlanText[], inhalt: string): PlanText => {
  const treffer = texte.filter((text) => text.inhalt === inhalt);
  expect(treffer).toHaveLength(1);
  return treffer[0]!;
};
const liegtIn = ({ x, y }: PlanText, [x1, y1, x2, y2]: Kasten): boolean => x > x1 && x < x2 && y > y1 && y < y2;

describe('setzeTexte', () => {
  it('schreibt die Flurstücksnummer neben das Gebäude, wenn dort Platz ist', () => {
    const nummer = nurEiner(beschrifte(UEBERALL, flurstueck('12', [0, 0, 40, 30]), haus('G1', [0, 0, 25, 30])), '12');
    expect(liegtIn(nummer, [25, 0, 40, 30])).toBe(true);
  });

  it('schreibt sie sonst ins Gebäude, aber nicht auf die Hausnummer', () => {
    const texte = beschrifte(UEBERALL, flurstueck('12', [0, 0, 20, 20]), haus('G1', [0, 0, 20, 20], 'Lindenweg 7'));
    const [flur, nummer] = [nurEiner(texte, '12'), nurEiner(texte, '7')];
    expect(Math.hypot(flur.x - nummer.x, flur.y - nummer.y)).toBeGreaterThan(2);
  });

  it('bleibt im geladenen Bereich, solange das Flurstück ihn berührt', () => {
    const nummer = nurEiner(beschrifte({ minX: 0, minY: 0, maxX: 100, maxY: 100 }, flurstueck('12', [90, 10, 900, 60])), '12');
    expect(liegtIn(nummer, [90, 10, 100, 60])).toBe(true);
  });

  it('nennt eine Hausnummer nur einmal, am größten Gebäude', () => {
    const nummer = nurEiner(beschrifte(UEBERALL, haus('G1', [0, 0, 5, 5], 'Lindenweg 7'), haus('G2', [10, 0, 30, 20], 'Lindenweg 7')), '7');
    expect(liegtIn(nummer, [10, 0, 30, 20])).toBe(true);
  });

  it('fasst Nummern eines Gebäudes geordnet zusammen, je Straße', () => {
    const texte = beschrifte(UEBERALL, haus('G1', [0, 0, 30, 30], 'Lindenweg 10, 8, 9a; Am Teich 1')).map(({ inhalt }) => inhalt);
    expect(texte.sort()).toEqual(['1', '8, 9a, 10']);
  });

  it('legt Straßennamen in Richtung der Straße und nennt jeden einmal', () => {
    const strasse = { lagebeztxt: 'Lindenweg', tntxt: 'Straßenverkehr;100' };
    const quer = nurEiner(beschrifte(UEBERALL, flurstueck('1', [0, 0, 100, 6], strasse), flurstueck('2', [100, 0, 120, 6], strasse)), 'Lindenweg');
    expect([quer.ebene, liegtIn(quer, [0, 0, 100, 6])]).toEqual(['STRASSENNAME', true]);
    expect(Math.abs(quer.drehung)).toBeLessThan(0.1);
    const hoch = nurEiner(beschrifte(UEBERALL, flurstueck('1', [0, 0, 6, 100], strasse)), 'Lindenweg');
    expect(hoch.drehung).toBeCloseTo(Math.PI / 2, 1);
  });

  it('lässt Namen weg, deren Flurstück den Bereich nicht berührt', () => {
    const fern = flurstueck('1', [500, 500, 600, 506], { lagebeztxt: 'Lindenweg', tntxt: 'Weg;100' });
    expect(beschrifte({ minX: 0, minY: 0, maxX: 100, maxY: 100 }, fern).map(({ inhalt }) => inhalt)).not.toContain('Lindenweg');
  });
});
