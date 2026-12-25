import { describe, expect, it } from 'vitest';
import { schreibeDxf } from '../src/dxf/schreiber.ts';
import { farbeVon } from '../src/plan/farben.ts';
import type { Plan } from '../src/plan/modell.ts';
import { leseAbschnitt, wert } from './hilfe/dxf.ts';

describe('Farben', () => {
  it('zeichnet Grenzen schwarz und mit Füllungen dunkelgrau', () => {
    expect(farbeVon('GRENZE', false)).toEqual({ nummer: 7, rgb: '#000000' });
    expect(farbeVon('GRENZE', true)).toEqual({ nummer: 250, rgb: '#545454' });
  });

  it('lässt bunte Ebenen von Füllungen unberührt', () => {
    expect(farbeVon('GEBAEUDE', true)).toEqual(farbeVon('GEBAEUDE', false));
  });

  it.each([false, true])('stehen genauso in der DXF, mit Füllung: %s', (gefuellt) => {
    const ecken = [{ x: 0, y: 0, bulge: 0 }, { x: 9, y: 0, bulge: 0 }, { x: 9, y: 9, bulge: 0 }];
    const plan: Plan = {
      fuellungen: gefuellt ? [{ ebene: 'FUELLUNG_VERKEHR', ringe: [ecken] }] : [],
      linien: [{ ebene: 'GRENZE', ecken, geschlossen: true }, { ebene: 'WALL', ecken, geschlossen: true }],
      kreise: [], texte: [], hinweise: [],
    };
    const ebenen = leseAbschnitt(schreibeDxf(plan), 'TABLES').filter((e) => e.typ === 'LAYER' && wert(e, 2) !== '0');
    expect(ebenen).toHaveLength(gefuellt ? 3 : 2);
    for (const e of ebenen) expect(wert(e, 62)).toBe(String(farbeVon(wert(e, 2) as 'GRENZE', gefuellt).nummer));
  });
});
