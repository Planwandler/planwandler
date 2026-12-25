import { describe, expect, it } from 'vitest';
import { richteHaussucheEin } from '../web/hauslage.ts';
import { LAENDER, type Land } from '../web/laender.ts';
import type { Hole } from '../web/landesdienst.ts';
import { dienstantwort, flaeche, linie, objekt } from './hilfe/nas.ts';

const ORTE = ['Astadt', 'Bdorf', 'Berg', 'Bergfelde', ...Array.from({ length: 30 }, (_, i) => `Ort ${i}`), 'Hafen, Hansestadt', 'Stadt Elbstadt', 'Stadt Stadt Weiler', 'Stadtgemeinde Hafenort'];
/** Straße, Ort und Hausnummern in der Schreibweise des Dienstes. Die Stelle in der Liste ist zugleich der Straßenschlüssel. */
const STRASSEN: [name: string, ort: string, nummern: string[]][] = [
  ['Lindenweg', 'Astadt', ['1', '7', '7 a', '7B', '70', '12']],
  ['Lindenweg', 'Bdorf', ['7']],
  ['Lindenwegstiege', 'Astadt', ['7']],
  ['Ringstraße', 'Berg', ['3']],
  ['Ringstr.', 'Bergfelde', ['3']],
  ['Straße des 17. Juni', 'Astadt', ['5']],
  ['Teichweg', 'Astadt', ['2']],
  ['Teichweg', 'Astadt', ['2']],
  ...ORTE.slice(4, 34).map((ort): [string, string, string[]] => ['Hauptstraße', ort, ['7']]),
  ['Schloßstraße', 'Hafen, Hansestadt', ['4']], ['Schlossstraße', 'Astadt', ['4']], ['Große Gasse', 'Astadt', ['4']],
  ['Elbweg', 'Stadt Elbstadt', ['4']], ['Weilerweg', 'Stadt Stadt Weiler', ['4']], ['Kaiweg', 'Stadtgemeinde Hafenort', ['4']],
];
const kennzeichen = (ort: string): string => `<land>12</land><regierungsbezirk>0</regierungsbezirk><kreis>11</kreis><gemeinde>${100 + ORTE.indexOf(ort)}</gemeinde>`;
const GEORT = 'AX_GeoreferenzierteGebaeudeadresse';

/** Ein Dienst wie in Brandenburg oder, ohne `mitLage`, wie in Mecklenburg-Vorpommern. */
function dienst({ mitLage = true, mitGebaeude = true, umring = '500 600 510 600 510 620 500 620 500 600', ohneGesamtzahl = false, land = mitLage ? LAENDER.BB : LAENDER.MV, verweise = '' }: {
  mitLage?: boolean; mitGebaeude?: boolean; umring?: string; ohneGesamtzahl?: boolean; land?: Land; verweise?: string;
} = {}) {
  const urls: string[] = [];
  const anfragen: string[] = [];
  const bodies: string[] = [];
  const hole: Hole = async (url, { body }) => {
    urls.push(url);
    const art = /typeNames="adv:(\w+)"/.exec(body)![1]!;
    anfragen.push(art.replace('AX_', ''));
    bodies.push(body);
    const literale = [...body.matchAll(/<fes:Literal>(.*?)<\/fes:Literal>/g)].map(([, wert]) => wert!);
    let treffer: string[] = [];
    if (art === 'AX_Gemeinde') {
      treffer = ORTE.map((ort, i) => objekt(art, `G${i}`,
        `<bezeichnung>${ort}</bezeichnung><gemeindekennzeichen><AX_Gemeindekennzeichen>${kennzeichen(ort)}</AX_Gemeindekennzeichen></gemeindekennzeichen>`));
    } else if (art === 'AX_LagebezeichnungKatalogeintrag') {
      const muster = new RegExp(`^${literale[0]!.replaceAll('.', '\\.').replaceAll('*', '.*').replaceAll('?', '.')}$`, 'i');
      treffer = STRASSEN.flatMap(([name, ort], i) => muster.test(name) ? [objekt(art, `S${i}`,
        `<bezeichnung>${name}</bezeichnung><schluessel><AX_VerschluesselteLagebezeichnung>${kennzeichen(ort)}<lage>s${i}</lage></AX_VerschluesselteLagebezeichnung></schluessel>`)] : []);
    } else if (art === 'AX_LagebezeichnungMitHausnummer') {
      treffer = STRASSEN.flatMap(([, ort, nummern], i) => literale.includes(`s${i}`) ? nummern.map((nummer, j) => objekt(art, `H${i}x${j}`,
        `<lagebezeichnung><AX_Lagebezeichnung><verschluesselt><AX_VerschluesselteLagebezeichnung>${kennzeichen(ort)}<lage>s${i}</lage></AX_VerschluesselteLagebezeichnung></verschluesselt></AX_Lagebezeichnung></lagebezeichnung><hausnummer>${nummer}</hausnummer>${verweise}`)) : []);
    } else if (art === GEORT && mitLage) {
      const strasse = STRASSEN.findIndex((_, i) => literale.includes(`s${i}`));
      treffer = [['7', '', '100 200'], ['7', 'A', '110 200'], ['2', '', '300 400']].map(([nummer, zusatz, pos], i) => objekt(art, `A${strasse}x${i}`,
        `<position><gml:Point><gml:pos>${pos}</gml:pos></gml:Point></position><hausnummer>${nummer}</hausnummer>${zusatz && `<adressierungszusatz>${zusatz}</adressierungszusatz>`}`));
    } else if ((art === 'AX_Gebaeude' && mitGebaeude) || art === 'AX_Flurstueck') {
      const ecken = art === 'AX_Gebaeude' ? umring : '500 600 550 600 550 620 500 620 500 600';
      treffer = [objekt(art, 'X1', `<position>${flaeche(linie(ecken))}</position>`)];
    }
    const antwort = dienstantwort([treffer]).replaceAll('gid/7.1', /gid\/[\d.]+/.exec(body)![0]);
    return new Response(ohneGesamtzahl ? antwort.replace(/numberMatched="\d+"/, 'numberMatched="unknown"') : antwort);
  };
  return { anfragen, bodies, urls, ...richteHaussucheEin(land, hole) };
}
const texte = async (eingabe: string): Promise<string[]> => (await dienst().schlageVor(eingabe)).map(({ text }) => text);

describe('Häuser aus dem Kataster', () => {
  it('schlägt zur Hausnummer die Häuser mit und ohne Zusatz vor, das genaue zuerst', async () => {
    expect(await texte('Lindenweg 7')).toEqual(['Lindenweg 7, Astadt', 'Lindenweg 7, Bdorf', 'Lindenweg 7 a, Astadt', 'Lindenweg 7B, Astadt']);
  });

  it.each(['Lindenweg 7b', 'lindenweg 7 B, Astadt', 'Astadt, Lindenweg 7 b'])('versteht Zusätze in jeder Schreibweise: %s', async (eingabe) => {
    expect(await texte(eingabe)).toEqual(['Lindenweg 7B, Astadt']);
  });

  it('versteht den Buchstaben nach der Nummer auch als Anfang des Ortes', async () => {
    expect(await texte('Ringstr. 3 b')).toEqual(['Ringstraße 3, Berg', 'Ringstr. 3, Bergfelde']);
  });

  it('nennt bei einer Straße in vielen Orten erst die Orte und behält die Nummer', async () => {
    const { anfragen, schlageVor } = dienst();
    const vorschlaege = await schlageVor('Hauptstr. 7');
    expect(vorschlaege).toHaveLength(30);
    expect(vorschlaege[0]).toEqual({ text: 'Hauptstraße, Ort 0', eingabe: { text: 'Hauptstraße 7, Ort 0', schreibmarke: 20, weiter: true } });
    expect(anfragen).not.toContain('LagebezeichnungMitHausnummer');
    expect(await schlageVor('Hauptstr. 7, Ort 29')).toMatchObject([{ text: 'Hauptstraße 7, Ort 29', adresse: { kennung: 'H37x0' } }]);
  });

  it.each(['Schlossstr. 4', 'Schloßstraße 4'])('findet alte und neue Rechtschreibung und kürzt Ortsnamen: %s', async (eingabe) => {
    expect(await texte(eingabe)).toEqual(['Schlossstraße 4, Astadt', 'Schloßstraße 4, Hafen']);
  });

  it.each([['strasse des 17. juni 5', 'Straße des 17. Juni 5, Astadt'], ['grosse gasse 4', 'Große Gasse 4, Astadt']])('versteht ss statt ß: %s', async (eingabe, haus) => {
    expect(await texte(eingabe)).toEqual([haus]);
  });

  it('verwechselt Zahlen im Straßennamen nicht mit der Hausnummer', async () => {
    expect(await texte('Straße des 17')).toEqual(['Straße des 17. Juni, Astadt']);
    expect(await texte('Straße des 17. Juni 5')).toEqual(['Straße des 17. Juni 5, Astadt']);
  });

  it('schlägt ohne Hausnummer weiter Straßen vor', async () => {
    expect(await texte('Lindenw')).toEqual(['Lindenweg, Astadt', 'Lindenwegstiege, Astadt', 'Lindenweg, Bdorf']);
  });

  it.each([false, true])('fragt beim Weitertippen nicht noch einmal nach (Dienst ohne Gesamtzahl: %s)', async (ohneGesamtzahl) => {
    const { anfragen, schlageVor } = dienst({ ohneGesamtzahl });
    for (const eingabe of ['Lindenweg 7', 'Lindenweg 7 ', 'Lindenweg 7a', 'Lindenweg 1', 'Lindenweg 12']) await schlageVor(eingabe);
    expect(anfragen.sort()).toEqual(['Gemeinde', 'LagebezeichnungKatalogeintrag', 'LagebezeichnungMitHausnummer']);
  });

  it('findet zu einer genauen Adresse genau ein Haus', async () => {
    expect((await dienst().findeHaus('Lindenweg 7, Astadt')).genau).toMatchObject({ strasse: 'Lindenweg', hausnummer: '7', gemeinde: 'Astadt' });
    expect((await dienst().findeHaus('Ringstraße 3, Berg')).genau).toMatchObject({ gemeinde: 'Berg' });
  });

  it('lässt wählen, wenn mehrere Häuser gemeint sein können', async () => {
    expect(await dienst().findeHaus('Lindenweg 7')).toMatchObject({ genau: undefined, vorschlaege: [{ gemeinde: 'Astadt' }, { gemeinde: 'Bdorf' }] });
    expect((await dienst().findeHaus('Teichweg 2, Astadt')).vorschlaege).toHaveLength(2);
    expect((await dienst().findeHaus('Lindenweg 7c, Astadt')).vorschlaege.map(({ hausnummer }) => hausnummer)).toEqual(['7', '7 a', '7B']);
  });

  it.each([['Lindenweg 99, Astadt', /Hausnummer 99/], ['Gibtsnicht 1, Astadt', /Gibtsnicht.*Astadt/], ['Hauptstraße 7', /30 Orten.*Ort/], ['Lindenweg', /Hausnummer/]])(
    'erklärt, was bei „%s“ fehlt', async (eingabe, meldung) => {
      await expect(dienst().findeHaus(eingabe)).rejects.toThrow(meldung);
    });

  it('schlägt bei einer Störung nichts vor, die richtige Suche meldet sie', async () => {
    const { schlageVor, findeHaus } = richteHaussucheEin(LAENDER.BB, async () => new Response('', { status: 503 }));
    expect(await schlageVor('Lindenweg 7')).toEqual([]);
    await expect(findeHaus('Lindenweg 7')).rejects.toThrow(/nicht erreichbar/);
  });
});

describe('Orte mit „Stadt“ im Namen', () => {
  it('stehen in Sachsen ohne den Zusatz da', async () => {
    expect(await texte('Elbweg 4, Elbstadt')).toEqual(['Elbweg 4, Elbstadt']);
    expect(await texte('Weilerweg 4, Stadt Weiler')).toEqual(['Weilerweg 4, Stadt Weiler']);
    expect(await texte('Kaiweg 4, Hafenort')).toEqual(['Kaiweg 4, Hafenort']);
  });
});

describe('Lage eines Hauses', () => {
  const lage = async (suche: ReturnType<typeof dienst>, eingabe: string) => suche.holeLage((await suche.findeHaus(eingabe)).genau!);

  it('kommt aus den Gebäudeadressen, wenn das Land sie führt', async () => {
    expect(await lage(dienst(), 'Lindenweg 7, Astadt')).toEqual(
      { strasse: 'Lindenweg', hausnummer: '7', gemeinde: 'Astadt', ort: { minX: 100, minY: 200, maxX: 100, maxY: 200 }, umrisse: [] });
    expect((await lage(dienst(), 'Lindenweg 7a, Astadt')).ort.minX).toBe(110);
  });

  it('kommt sonst vom Gebäude', async () => {
    const suche = dienst({ mitLage: false });
    expect((await lage(suche, 'Lindenweg 7, Astadt')).ort).toEqual({ minX: 505, minY: 610, maxX: 505, maxY: 610 });
    expect(suche.anfragen).not.toContain('GeoreferenzierteGebaeudeadresse');
    expect(suche.bodies.at(-1)).toContain('urn:adv:oid:H0x1<');
  });

  it('liegt auch bei einem Haus in L-Form im Haus', async () => {
    const umring = '0 0 40 0 40 10 10 10 10 40 0 40 0 0';
    expect((await lage(dienst({ mitLage: false, umring }), 'Lindenweg 7, Astadt')).ort).toMatchObject({ minX: 5, minY: 20 });
  });

  it('kommt vom Gebäude, wenn die Gebäudeadresse fehlt', async () => {
    expect((await lage(dienst(), 'Lindenweg 12, Astadt')).ort.minX).toBe(505);
  });

  describe.each([LAENDER.NI, LAENDER.SN])('in $name', (land) => {
    const zumGebaeude = '<beziehtSichAuf xlink:href="urn:adv:oid:G7"/>';
    const zumFlurstueck = '<gehoertZu xlink:href="urn:adv:oid:F7"/>';

    it('kommt schnell über die Verweise an der Hausnummer', async () => {
      const suche = dienst({ land, mitLage: false, verweise: zumGebaeude + zumFlurstueck });
      expect((await lage(suche, 'Lindenweg 7, Astadt')).ort.minX).toBe(505);
      expect(suche.bodies.at(-1)).toContain('<fes:ResourceId rid="G7"/>');
      expect(suche.bodies.join()).not.toContain('zeigtAuf');
      // Nur der zweite Dienst kennt die Verweise, nur der erste genaue Umrisse.
      expect(suche.anfragen.map((art, i) => [art, suche.urls[i]])).toEqual(expect.arrayContaining(
        [['LagebezeichnungMitHausnummer', land.verweisdienst], ['Gebaeude', land.url]]));
    });

    it('kommt ohne Gebäude vom Flurstück', async () => {
      const suche = dienst({ land, mitLage: false, mitGebaeude: false, verweise: zumFlurstueck });
      expect((await lage(suche, 'Lindenweg 7, Astadt')).ort.minX).toBe(525);
      expect(suche.anfragen).not.toContain('Gebaeude');
    });

    it('fehlt, wenn die Hausnummer auf nichts verweist', async () => {
      await expect(lage(dienst({ land, mitLage: false }), 'Lindenweg 7, Astadt')).rejects.toThrow(/keine Lage/);
    });
  });

  it('kommt ohne Gebäude vom Flurstück', async () => {
    expect((await lage(dienst({ mitLage: false, mitGebaeude: false }), 'Lindenweg 7, Astadt')).ort.minX).toBe(525);
  });
});
