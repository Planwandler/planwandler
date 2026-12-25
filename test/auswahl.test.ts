import { describe, expect, it } from 'vitest';
import { blendeAus, ebenenVon } from '../src/plan/auswahl.ts';
import type { Plan } from '../src/plan/modell.ts';

const ecken = [{ x: 0, y: 0, bulge: 0 }, { x: 9, y: 9, bulge: 0 }];
const beschriftung = { inhalt: '1', x: 1, y: 2, hoehe: 1, drehung: 0, horizontal: 'mitte', vertikal: 'mitte' } as const;
const plan: Plan = {
  fuellungen: [{ ebene: 'FUELLUNG_GEBAEUDE', ringe: [ecken] }],
  linien: [
    { ebene: 'GRENZE', ecken, geschlossen: true },
    { ebene: 'FLURSTUECKSNUMMER', ecken, geschlossen: false },
    { ebene: 'GRENZE', ecken, geschlossen: true },
  ],
  kreise: [{ ebene: 'GRENZPUNKT', x: 0, y: 0, radius: 1 }],
  texte: [{ ebene: 'FLURSTUECKSNUMMER', ...beschriftung }, { ebene: 'NULLPUNKT', ...beschriftung }],
  hinweise: ['Hinweis'],
};

describe('ebenenVon', () => {
  it('nennt jede vorkommende Ebene einmal, von unten nach oben', () => {
    expect(ebenenVon(plan)).toEqual(['FUELLUNG_GEBAEUDE', 'GRENZE', 'FLURSTUECKSNUMMER', 'GRENZPUNKT', 'NULLPUNKT']);
  });
});

describe('blendeAus', () => {
  it('entfernt alles auf den genannten Ebenen, auch die Bruchstriche der Nummern', () => {
    const neu = blendeAus(plan, ['FLURSTUECKSNUMMER']);
    expect(ebenenVon(neu)).toEqual(['FUELLUNG_GEBAEUDE', 'GRENZE', 'GRENZPUNKT', 'NULLPUNKT']);
    expect(neu.linien).toEqual([plan.linien[0], plan.linien[2]]);
  });

  it.each(['FUELLUNG_GEBAEUDE', 'GRENZE', 'GRENZPUNKT'] as const)('wirkt auf jede Art von Element: %s', (ebene) => {
    expect(ebenenVon(blendeAus(plan, [ebene]))).toEqual(ebenenVon(plan).filter((e) => e !== ebene));
  });

  it('behält die Hinweise und verändert den ursprünglichen Plan nicht', () => {
    const vorher = structuredClone(plan);
    expect(blendeAus(plan, ['GRENZE']).hinweise).toEqual(['Hinweis']);
    expect(plan).toEqual(vorher);
  });

  it('lässt ohne Angabe und bei nicht vorhandenen Ebenen alles stehen', () => {
    expect(blendeAus(plan, [])).toEqual(plan);
    expect(blendeAus(plan, ['WALL'])).toEqual(plan);
  });
});
