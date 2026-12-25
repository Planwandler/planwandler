import { describe, expect, it } from 'vitest';
import { flurstueck, lage, linientext, strasse, text } from './hilfe/nas.ts';
import { plane } from './hilfe/plan.ts';

describe('Straßen-, Gewässer- und Lagenamen', () => {
  it('holt den Straßennamen aus dem Katalog', () => {
    const plan = plane(text('T1', { art: 'Strasse', ziel: 'L1', pos: '3 4', drehwinkel: '0.5' }), lage('L1', { schluessel: '00001' }), strasse('S1', 'Größerer Weg'));
    expect(plan.texte).toEqual([{
      ebene: 'STRASSENNAME', inhalt: 'Größerer Weg', x: 3, y: 4, hoehe: 1.25, drehung: 0.5, horizontal: 'mitte', vertikal: 'mitte',
    }]);
  });

  it.each([
    ['Weg', 'STRASSENNAME'], ['Platz', 'STRASSENNAME'], ['Fliessgewaesser', 'GEWAESSERNAME'],
    ['StehendesGewaesser', 'GEWAESSERNAME'], ['Bahnverkehr', 'LAGENAME'], ['Gewanne', 'LAGENAME'],
  ])('ordnet %s der Ebene %s zu', (art, ebene) => {
    const plan = plane(text('T1', { art, ziel: 'L1' }), lage('L1', { klartext: 'Name' }));
    expect(plan.texte.map((t) => [t.ebene, t.inhalt])).toEqual([[ebene, 'Name']]);
  });

  it('setzt Text entlang einer Linie als einen zusammenhängenden Text', () => {
    const plan = plane(linientext('T1', 'Strasse', 'L1', '1 1 2 2 5 5'), lage('L1', { klartext: 'Kurvenweg' }));
    expect(plan.texte).toHaveLength(1);
    expect(plan.texte[0]).toMatchObject({ inhalt: 'Kurvenweg', x: 1, y: 1, horizontal: 'links', vertikal: 'basis' });
    expect(plan.texte[0]!.drehung).toBeCloseTo(Math.PI / 4);
  });

  it('bevorzugt den eigenen Text des Textobjekts', () => {
    const plan = plane(text('T1', { art: 'Strasse', ziel: 'L1', schriftinhalt: 'Kurzname' }), lage('L1', { klartext: 'Langer Name' }));
    expect(plan.texte.map((t) => t.inhalt)).toEqual(['Kurzname']);
  });

  it('lässt „ohne Lage“ weg, denn das ist kein Name', () => {
    const plan = plane(text('T1', { art: 'Fliessgewaesser', ziel: 'L1' }), lage('L1', { klartext: 'ohne Lage' }));
    expect(plan.texte).toEqual([]);
    expect(plan.hinweise).toEqual(['1 Beschriftung ohne Namen in der Datei weggelassen']);
  });

  it('meldet Namen, die im Katalog fehlen', () => {
    const plan = plane(text('T1', { art: 'Strasse', ziel: 'L1' }), lage('L1', { schluessel: '99999' }));
    expect(plan.texte).toEqual([]);
    expect(plan.hinweise).toEqual(['1 Beschriftung ohne Namen in der Datei weggelassen']);
  });

  it('bezieht die Skalierung auf die ganze Datei, nicht auf die Textart', () => {
    const nummern = ['F1', 'F2'].flatMap((id, i) => [flurstueck(id, '1'), text(`T${id}`, { art: 'ZAE_NEN', ziel: id, pos: `${i} 0`, skalierung: '0.5' })]);
    const plan = plane(...nummern, text('T1', { art: 'Strasse', ziel: 'L1', skalierung: '1' }), lage('L1', { klartext: 'Groß' }));
    expect(plan.texte.find((t) => t.ebene === 'STRASSENNAME')!.hoehe).toBe(2.5);
  });
});
