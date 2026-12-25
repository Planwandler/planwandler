import { describe, expect, it } from 'vitest';
import { gruppiere } from '../web/ebenen.ts';

describe('gruppiere', () => {
  it('nennt vorhandene Ebenen mit verständlichen Namen, in fester Reihenfolge', () => {
    expect(gruppiere(['HAUSNUMMER', 'GRENZE', 'GEBAEUDE'])).toEqual([
      { titel: 'Flurstücke', ebenen: [{ ebene: 'GRENZE', name: 'Flurstücksgrenzen' }] },
      { titel: 'Gebäude', ebenen: [{ ebene: 'GEBAEUDE', name: 'Gebäude' }, { ebene: 'HAUSNUMMER', name: 'Hausnummern' }] },
    ]);
  });

  it('bietet die Notiz zum Nullpunkt nicht an, denn ohne sie ginge die amtliche Lage verloren', () => {
    expect(gruppiere(['NULLPUNKT'])).toEqual([]);
  });

  it('vergibt keinen Namen doppelt', () => {
    const namen = gruppiere(['GEBAEUDE', 'FUELLUNG_GEBAEUDE', 'NUTZUNG_UMRISS', 'FUELLUNG_SIEDLUNG', 'BEWERTUNG', 'WEG', 'FUELLUNG_VERKEHR'])
      .flatMap(({ ebenen }) => ebenen.map(({ name }) => name));
    expect(namen).toHaveLength(7);
    expect(new Set(namen).size).toBe(7);
  });
});
