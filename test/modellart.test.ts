import { describe, expect, it } from 'vitest';
import { NasLeser } from '../src/nas/leser.ts';
import { auszug, flurstueck, objekt } from './hilfe/nas.ts';

const modell = (...namen: string[]) => namen.map((name) =>
  `<modellart><AA_Modellart><advStandardModell>${name}</advStandardModell></AA_Modellart></modellart>`).join('');
const mast = (inhalt: string) => objekt('AX_Turm', 'M1', inhalt + '<position><gml:Point><gml:pos>5 5</gml:pos></gml:Point></position>');
const lies = (...objekte: string[]) => {
  const leser = new NasLeser();
  leser.schreibe(auszug(...objekte));
  const { objekte: gelesen, hinweise } = leser.beende();
  return { typen: gelesen.map((o) => o.typ), hinweise: hinweise.filter((h) => h.includes('Landschaftsmodell')) };
};

describe('Modellart', () => {
  it('lässt Objekte weg, die nur zum Landschaftsmodell gehören, und meldet sie', () => {
    expect(lies(flurstueck('F1', '1'), mast(modell('Basis-DLM')))).toEqual({
      typen: ['AX_Flurstueck'],
      hinweise: ['1 Objekt aus dem gröberen Landschaftsmodell (Basis-DLM) weggelassen'],
    });
    expect(lies(mast(modell('Basis-DLM', 'DLM50')), mast(modell('Basis-DLM'))).hinweise)
      .toEqual(['2 Objekte aus dem gröberen Landschaftsmodell (Basis-DLM) weggelassen']);
  });

  it.each([
    ['nur Kataster', modell('DLKM')], ['Kataster und Landschaftsmodell', modell('DLKM', 'Basis-DLM')],
    ['Darstellung', modell('DKKM1000')], ['keine Angabe', ''],
    ['eigenes Modell', '<modellart><AA_Modellart><sonstigesModell>Eigen</sonstigesModell></AA_Modellart></modellart>'],
  ])('behält Objekte: %s', (_, angabe) => {
    expect(lies(mast(angabe))).toEqual({ typen: ['AX_Turm'], hinweise: [] });
  });
});
