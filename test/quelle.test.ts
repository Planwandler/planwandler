import { describe, expect, it } from 'vitest';
import { umwandler } from '../src/umwandeln.ts';
import { ebenenVon } from '../src/plan/auswahl.ts';
import { NasLeser } from '../src/nas/leser.ts';
import { leseAbschnitt, wert } from './hilfe/dxf.ts';
import { auszug, flurstueck } from './hilfe/nas.ts';

const leser = new NasLeser();
leser.schreibe(auszug(flurstueck('F1', '12')));
const nas = leser.beende();
const QUELLE = 'Quelle: © Musteramt, abgerufen am 24.12.2026, bearbeitet';
const EINSTELLUNGEN = { massstab: 500 };
/** Sonderzeichen stehen in der DXF als \U+ mit ihrer Nummer. */
const texteIn = (dxf: string, ebene: string): string[] =>
  leseAbschnitt(dxf, 'ENTITIES').filter((e) => wert(e, 8) === ebene).map((e) => wert(e, 1)!.replace('\\U+00A9', '©'));

describe('Quellenvermerk', () => {
  const wandle = umwandler(nas, QUELLE);

  it('steht unter dem Plan in der Zeichnung', () => {
    const { dxf, plan, ausdehnung } = wandle(EINSTELLUNGEN);
    expect(texteIn(dxf, 'QUELLE')).toEqual([QUELLE]);
    expect(plan.texte.find(({ ebene }) => ebene === 'QUELLE')!.y).toBeLessThan(ausdehnung.minY);
  });

  it('steht klein und rechtsbündig in der Ecke, auch unter einem Ausschnitt', () => {
    const ausschnitt = { minX: 1, minY: 4, maxX: 2, maxY: 5 };
    for (const [auswahl, rechts, unten] of [[{}, 10, 0], [{ ausschnitt }, ausschnitt.maxX, ausschnitt.minY]] as const) {
      const notiz = wandle({ ...EINSTELLUNGEN, ...auswahl }).plan.texte.find(({ ebene }) => ebene === 'QUELLE')!;
      expect(notiz).toMatchObject({ x: rechts, horizontal: 'rechts' });
      expect(notiz.y + notiz.hoehe).toBeLessThan(unten);
      // Kleiner als eine Hausnummer.
      expect(notiz.hoehe).toBeLessThan(0.875);
    }
  });

  it('bleibt bei ausgeblendeten Ebenen und jedem Ausschnitt', () => {
    const { ebenen } = wandle(EINSTELLUNGEN);
    const ausgeblendet = ebenen.filter((ebene) => ebene !== 'QUELLE' && ebene !== 'NULLPUNKT');
    expect(ebenenVon(wandle({ ...EINSTELLUNGEN, ausgeblendet }).plan)).toEqual(['QUELLE']);
    for (const ausschnitt of [{ minX: 1, minY: 4, maxX: 2, maxY: 5 }, { flurstueck: 'F1' }]) {
      expect(texteIn(wandle({ ...EINSTELLUNGEN, ausschnitt }).dxf, 'QUELLE')).toEqual([QUELLE]);
    }
  });

  it('überdeckt die Notiz zum Nullpunkt nicht, auch nicht im Ausschnitt', () => {
    for (const ausschnitt of [undefined, { minX: 1, minY: 4, maxX: 2, maxY: 5 }]) {
      const { plan } = wandle({ ...EINSTELLUNGEN, nullpunkt: true, ausschnitt });
      const [a, b] = ['QUELLE', 'NULLPUNKT'].map((ebene) => plan.texte.find((text) => text.ebene === ebene)!);
      expect(a!.y - b!.y - b!.hoehe).toBeGreaterThan(0.2);
    }
  });

  it('schreibt den Lizenztext in eine eigene Zeile darunter', () => {
    for (const nullpunkt of [false, true]) {
      const { plan, dxf } = umwandler(nas, `${QUELLE}\nLizenz: www.example.org`)({ ...EINSTELLUNGEN, nullpunkt });
      expect(texteIn(dxf, 'QUELLE')).toEqual([QUELLE, 'Lizenz: www.example.org']);
      const hoehen = plan.texte.filter(({ ebene }) => ebene === 'QUELLE' || ebene === 'NULLPUNKT').map(({ y }) => y).sort((a, b) => a - b);
      for (const [i, y] of hoehen.slice(1).entries()) expect(y - hoehen[i]!).toBeGreaterThan(0.8);
    }
  });

  it('fehlt bei eigenen Dateien, denn deren Quelle ist nicht bekannt', () => {
    expect(ebenenVon(umwandler(nas)(EINSTELLUNGEN).plan)).not.toContain('QUELLE');
  });
});
