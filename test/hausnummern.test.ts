import { describe, expect, it } from 'vitest';
import { gebaeude, hausnummer, objekt, strasse, text } from './hilfe/nas.ts';
import { plane } from './hilfe/plan.ts';

const inhalte = (plan: ReturnType<typeof plane>) => plan.texte.map((t) => t.inhalt);
const STRASSE = strasse('S1', 'Musterweg');
const GEBAEUDE = gebaeude('G1', 'H1');

describe('Hausnummern', () => {
  it.each(['12', '12a', '12 a', '12-14', '12 bis 14', '7 1/2'])('übernimmt „%s“ unverändert', (nummer) => {
    const plan = plane(STRASSE, GEBAEUDE, hausnummer('H1', nummer), text('T1', { art: 'HNR', ziel: 'H1', pos: '3 4' }));
    expect(plan.texte).toMatchObject([{
      ebene: 'HAUSNUMMER', inhalt: nummer, x: 3, y: 4, hoehe: 0.875, drehung: 0, horizontal: 'mitte', vertikal: 'mitte',
    }]);
    expect(plan.hinweise).toEqual([]);
  });

  it('bevorzugt den eigenen Text des Textobjekts', () => {
    const t = text('T1', { art: 'HNR', ziel: 'H1', schriftinhalt: '1A' });
    expect(inhalte(plane(STRASSE, GEBAEUDE, hausnummer('H1', '1 a'), t))).toEqual(['1A']);
    expect(inhalte(plane(STRASSE, hausnummer('H1', '1 a'), t))).toEqual(['1A']);
  });

  it('kennzeichnet Nummern ohne Gebäude mit „HsNr.“', () => {
    const plan = plane(STRASSE, hausnummer('H1', '24'), text('T1', { art: 'HNR', ziel: 'H1' }));
    expect(inhalte(plan)).toEqual(['HsNr. 24']);
  });

  it('erkennt das Gebäude unabhängig von der Reihenfolge', () => {
    const plan = plane(text('T1', { art: 'HNR', ziel: 'H1' }), hausnummer('H1', '24'), STRASSE, GEBAEUDE);
    expect(inhalte(plan)).toEqual(['24']);
  });

  it('zeigt die Nummer auch ohne Straßennamen und meldet das', () => {
    const plan = plane(strasse('S1', 'Andere Straße', '00002'), GEBAEUDE, hausnummer('H1', '5'), text('T1', { art: 'HNR', ziel: 'H1' }));
    expect(inhalte(plan)).toEqual(['5']);
    expect(plan.hinweise).toEqual(['1 Hausnummer ohne Straßennamen in der Datei']);
  });

  it('kommt mit einer Straße im Klartext zurecht', () => {
    const klartext = objekt('AX_LagebezeichnungMitHausnummer', 'H1',
      '<lagebezeichnung><AX_Lagebezeichnung><unverschluesselt>Am Hof</unverschluesselt></AX_Lagebezeichnung></lagebezeichnung><hausnummer>5</hausnummer>');
    expect(plane(GEBAEUDE, klartext, text('T1', { art: 'HNR', ziel: 'H1' })).hinweise).toEqual([]);
  });

  it('lässt Nummern ohne Position weg und meldet das', () => {
    const plan = plane(STRASSE, GEBAEUDE, hausnummer('H1', '5'), hausnummer('H2', '6'));
    expect(plan.texte).toEqual([]);
    expect(plan.hinweise).toEqual(['2 Hausnummern ohne Position im Plan weggelassen']);
  });

  it('meldet Häuser nicht als fehlend, die gemeinsam als „8-10“ beschriftet sind', () => {
    const gemeinsam = (schriftinhalt?: string): string => text('T1', { art: 'HNR', ziel: 'H1', schriftinhalt })
      .replace('</AP_PTO>', '<dientZurDarstellungVon xlink:href="urn:adv:oid:H2"/></AP_PTO>');
    const haeuser = [STRASSE, gebaeude('G1', 'H1'), gebaeude('G2', 'H2'), hausnummer('H1', '8'), hausnummer('H2', '10')];
    const plan = plane(...haeuser, gemeinsam('8-10'));
    expect(plan.texte).toMatchObject([{ inhalt: '8-10', traeger: ['G1', 'G2'] }]);
    expect(plan.hinweise).toEqual([]);
    // Ohne eigenen Text steht nur die erste Nummer da.
    expect(plane(...haeuser, gemeinsam()).hinweise).toEqual(['1 Hausnummer ohne Position im Plan weggelassen']);
  });

  it('lässt Texte ohne zugehörige Hausnummer weg und meldet das', () => {
    const plan = plane(text('T1', { art: 'HNR', ziel: 'WEG', schriftinhalt: '9' }));
    expect(plan.texte).toEqual([]);
    expect(plan.hinweise).toEqual(['1 Hausnummerntext ohne zugehörige Hausnummer weggelassen']);
  });

  it('zeichnet deckungsgleiche Texte nur einmal, gleiche Nummern an anderer Stelle aber beide', () => {
    const plan = plane(STRASSE, GEBAEUDE, hausnummer('H1', '54 a'),
      text('T1', { art: 'HNR', ziel: 'H1', pos: '1 1' }),
      text('T2', { art: 'HNR', ziel: 'H1', pos: '1 1' }),
      text('T3', { art: 'HNR', ziel: 'H1', pos: '9 9' }));
    expect(plan.texte.map((t) => [t.inhalt, t.x])).toEqual([['54 a', 1], ['54 a', 9]]);
  });
});
