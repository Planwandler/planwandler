import { describe, expect, it } from 'vitest';
import { schreibeDxf } from '../src/dxf/schreiber.ts';
import { NasLeser } from '../src/nas/leser.ts';
import { erstellePlan } from '../src/plan/aufloesen.ts';
import type { Plan } from '../src/plan/modell.ts';
import { setzeNullpunkt } from '../src/plan/nullpunkt.ts';
import { leseAbschnitt, wert, werte } from './hilfe/dxf.ts';
import { auszug, bogen, flaeche, flurstueck, linie, mehrteilig, objekt, QUADRAT } from './hilfe/nas.ts';

function plane(objekte: string[], fuellung = true): Plan {
  const leser = new NasLeser();
  leser.schreibe(auszug(...objekte));
  return erstellePlan(leser.beende().objekte, { massstab: 500, fuellung });
}
const mitFlaeche = (typ: string, geometrie = flaeche(QUADRAT)) => objekt(typ, 'O1', `<position>${geometrie}</position>`);
const LOCH = linie('2 2 4 2 4 4 2 2');
const hatches = (plan: Plan) => leseAbschnitt(schreibeDxf(plan), 'ENTITIES').filter((e) => e.typ === 'HATCH');

describe('Füllungen im Plan', () => {
  it('entstehen nur auf Wunsch', () => {
    expect(plane([mitFlaeche('AX_Gebaeude')], false).fuellungen).toEqual([]);
    expect(plane([mitFlaeche('AX_Gebaeude')]).fuellungen).toHaveLength(1);
  });

  it.each([
    ['AX_Gebaeude', 'FUELLUNG_GEBAEUDE'], ['AX_Wohnbauflaeche', 'FUELLUNG_SIEDLUNG'], ['AX_Weg', 'FUELLUNG_VERKEHR'],
    ['AX_Wald', 'FUELLUNG_VEGETATION'], ['AX_StehendesGewaesser', 'FUELLUNG_GEWAESSER'],
  ])('legt %s auf %s', (typ, ebene) => {
    expect(plane([mitFlaeche(typ)]).fuellungen.map((f) => f.ebene)).toEqual([ebene]);
  });

  it('lässt Flurstücke leer', () => {
    expect(plane([flurstueck('F1', '1')]).fuellungen).toEqual([]);
  });

  it('spart Löcher aus und füllt jeden Teil einer mehrteiligen Fläche', () => {
    expect(plane([mitFlaeche('AX_Wald', flaeche(QUADRAT, LOCH))]).fuellungen[0]!.ringe.map((r) => r.length)).toEqual([4, 3]);
    expect(plane([mitFlaeche('AX_Wald', mehrteilig(flaeche(QUADRAT), flaeche(QUADRAT)))]).fuellungen).toHaveLength(2);
  });

  it('liegen Gebäude über der Nutzung', () => {
    expect(plane([mitFlaeche('AX_Gebaeude'), mitFlaeche('AX_Wald')]).fuellungen.map((f) => f.ebene))
      .toEqual(['FUELLUNG_VEGETATION', 'FUELLUNG_GEBAEUDE']);
  });

  it('wandern beim Verschieben des Nullpunkts mit', () => {
    const fern = plane([mitFlaeche('AX_Wald', flaeche(linie('350 720 360 720 360 730 350 720')))]);
    expect(setzeNullpunkt(fern, 500, undefined).plan.fuellungen[0]!.ringe[0]![0]).toEqual({ x: 50, y: 20, bulge: 0 });
  });
});

describe('Füllungen im DXF', () => {
  it('schreibt Außenring und Loch als vollflächige Schraffur', () => {
    const [h] = hatches(plane([mitFlaeche('AX_Wald', flaeche(QUADRAT, LOCH))]));
    expect([wert(h!, 8), wert(h!, 2), wert(h!, 70), wert(h!, 91)]).toEqual(['FUELLUNG_VEGETATION', 'SOLID', '1', '2']);
    // 1 kennzeichnet den Außenring, 2 einen Linienzug.
    expect([werte(h!, 92), werte(h!, 93), werte(h!, 72)]).toEqual([['3', '2'], ['4', '3'], ['0', '0']]);
  });

  it('übernimmt Bögen', () => {
    const [h] = hatches(plane([mitFlaeche('AX_Gebaeude', flaeche(linie('-1 0 1 0') + bogen('1 0 0 1 -1 0')))]));
    expect(wert(h!, 72)).toBe('1');
    expect(werte(h!, 42).map(Number)).toEqual([0, 1]);
  });

  it('stehen vor allen Linien, damit nichts verdeckt wird', () => {
    const typen = leseAbschnitt(schreibeDxf(plane([mitFlaeche('AX_Gebaeude'), mitFlaeche('AX_Wald')])), 'ENTITIES').map((e) => e.typ);
    expect(typen.filter((typ) => typ === 'HATCH')).toHaveLength(2);
    expect(typen.lastIndexOf('HATCH')).toBeLessThan(typen.indexOf('LWPOLYLINE'));
  });

  it('nutzt mit Füllung festes Dunkelgrau, weil Schwarz auf dunklem Grund zu Weiß wird', () => {
    const farbe = (fuellung: boolean) => {
      const tabellen = leseAbschnitt(schreibeDxf(plane([flurstueck('F1', '1'), mitFlaeche('AX_Gebaeude')], fuellung)), 'TABLES');
      return wert(tabellen.find((e) => e.typ === 'LAYER' && wert(e, 2) === 'GRENZE')!, 62);
    };
    expect([farbe(false), farbe(true)]).toEqual(['7', '250']);
  });
});
