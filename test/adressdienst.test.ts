import { describe, expect, it } from 'vitest';
import { findeHaus, richteHaeuserEin, zerlege } from '../web/adressdienst.ts';
import { bezeichne } from '../web/suche.ts';

const HAEUSER = [
  ['Hauptstraße', '7', '', 'Astadt'], ['Hauptstraße', '7', 'a', 'Astadt'], ['Hauptweg', '7', '', 'Astadt'], ['Hauptstr.', '7', '', 'Astadtfeld'],
  ['Hauptstr.', '7', '', 'Cestadt'], ['Hauptstraße', '7', '', 'Bdorf'], ['Nebenstraße', '9', '', 'Bdorf'],
  ['Straße des 17. Juni', '4', '', 'Astadt'], ['Am Teich', '3', '', 'Bad Mühlen'], ['Gartenstraße', '12', '', 'Astadt'], ['Alte Gartenstraße', '12', '', 'Astadt'],
] as const;

/** Antwortet wie der Dienst: achtet auf Groß- und Kleinschreibung, `*` steht für beliebigen Text. */
function dienst(stoerung?: () => Response) {
  const anfragen: URLSearchParams[] = [];
  const hole = async (adresse: string): Promise<Response> => {
    const { searchParams } = new URL(adresse);
    anfragen.push(searchParams);
    if (stoerung) return stoerung();
    const passt = (text: string, feld: string): boolean =>
      new RegExp(`^${(searchParams.get(feld) ?? '*').replaceAll('.', '\\.').replaceAll('*', '.*')}$`).test(text);
    const features = HAEUSER.filter(([str, nummer, , gemeinde]) => passt(gemeinde, 'gmd') && passt(str, 'str') && passt(nummer, 'hnr'))
      .map(([str, hnr, adz, gmd], i) => ({ geometry: { coordinates: [400000 + i, 5700000] }, properties: { str, hnr, adz, gmd } }));
    return Response.json({ features });
  };
  return { anfragen, hole };
}
const finde = async (eingabe: string) => {
  const { genau, vorschlaege } = await findeHaus(eingabe, dienst().hole);
  return { genau: genau && bezeichne(genau), vorschlaege: vorschlaege.map(bezeichne) };
};

describe('zerlege', () => {
  const erwartet = { strasse: 'Hauptstr.', nummer: '7', zusatz: 'a', ort: 'Astadt' };

  it.each([
    'Hauptstr. 7a, Astadt', 'Hauptstr. 7 A Astadt', 'Hauptstr. 7a 12345 Astadt', 'Astadt, Hauptstr. 7a', '12345 Astadt, Hauptstr. 7a',
    'Hauptstr. 7a, 12345 Astadt, Deutschland', '  Hauptstr.  7a ,Astadt ', 'Hauptstr.7a, Astadt',
  ])('versteht „%s“', (eingabe) => expect(zerlege(eingabe)).toEqual(erwartet));

  it('hält den Anfang des Ortes nicht für einen Zusatz und kommt mit Zahlen im Straßennamen zurecht', () => {
    expect(zerlege('Am Teich 3 Bad Mühlen')).toEqual({ strasse: 'Am Teich', nummer: '3', zusatz: '', ort: 'Bad Mühlen' });
    expect(zerlege('Straße des 17. Juni 4, Astadt')).toMatchObject({ strasse: 'Straße des 17. Juni', nummer: '4', ort: 'Astadt' });
    expect(zerlege('Hafenweg 7-9, Astadt')).toMatchObject({ strasse: 'Hafenweg', nummer: '7', ort: 'Astadt' });
  });

  it('kommt ohne Ort aus', () => {
    expect(zerlege('Hauptstraße 7')).toEqual({ strasse: 'Hauptstraße', nummer: '7', zusatz: '', ort: '' });
  });

  it('sagt, was fehlt', () => {
    expect(() => zerlege('Hauptstraße, Astadt')).toThrow(/Hausnummer/);
    expect(() => zerlege('7, Astadt')).toThrow(/Straße/);
  });
});

describe('findeHaus', () => {
  it.each(['Hauptstr. 7a, Astadt', 'hauptstrasse 7 a, astadt', 'Astadt, Hauptstraße 7A'])('findet das genaue Haus: %s', async (eingabe) => {
    expect(await finde(eingabe)).toMatchObject({ genau: 'Hauptstraße 7a, Astadt' });
  });

  it('nimmt bei ähnlichen Ortsnamen den genau genannten', async () => {
    expect(await finde('Hauptstraße 7, Astadt')).toMatchObject({ genau: 'Hauptstraße 7, Astadt' });
  });

  it('schlägt bei unvollständigem Straßennamen passende Häuser vor', async () => {
    const { genau, vorschlaege } = await finde('Haupt 7, Astadt');
    expect(genau).toBeUndefined();
    expect(vorschlaege).toEqual(expect.arrayContaining(['Hauptstraße 7, Astadt', 'Hauptweg 7, Astadt']));
  });

  it('schlägt bei Tippfehlern ähnliche Straßen vor', async () => {
    expect(await finde('Gartnestraße 12, Astadt')).toEqual({ genau: undefined, vorschlaege: ['Gartenstraße 12, Astadt'] });
  });

  it('schlägt das Haus ohne Zusatz vor, wenn es den Zusatz nicht gibt', async () => {
    const { genau, vorschlaege } = await finde('Hauptstraße 7c, Astadt');
    expect(genau).toBeUndefined();
    expect(vorschlaege[0]).toBe('Hauptstraße 7, Astadt');
  });

  it.each(['Am Teich 3, bad mühlen', 'Am Teich 3, Bad Muehlen'])('versteht andere Schreibweisen des Ortes: %s', async (eingabe) => {
    expect(await finde(eingabe)).toMatchObject({ genau: 'Am Teich 3, Bad Mühlen' });
  });

  it('erklärt unbekannte Orte und Straßen', async () => {
    await expect(finde('Hauptstraße 7, Berlin')).rejects.toThrow(/Berlin.*Nordrhein-Westfalen.*Datei/);
    await expect(finde('Nirgendgasse 7, Astadt')).rejects.toThrow(/Nirgendgasse 7.*Astadt/);
  });

  it('bietet ohne Ort alle Orte mit dieser Straße an', async () => {
    expect(await finde('Hauptstr 7')).toEqual({ genau: undefined, vorschlaege: ['Hauptstraße 7, Astadt', 'Hauptstr. 7, Astadtfeld', 'Hauptstraße 7, Bdorf', 'Hauptstr. 7, Cestadt'] });
  });

  it('braucht keinen Ort, wenn es das Haus nur einmal gibt', async () => {
    expect(await finde('Nebenstr. 9')).toMatchObject({ genau: 'Nebenstraße 9, Bdorf' });
  });

  it('bittet um den Ort hinter der Hausnummer, wenn es ohne nichts findet', async () => {
    await expect(finde('Astadt Hauptstraße 7')).rejects.toThrow(/Ort hinter die Hausnummer/);
  });

  it('liefert die Lage in Metern für die Abfrage der Umgebung', async () => {
    const { genau } = await findeHaus('Hauptstraße 7, Astadt', dienst().hole);
    expect(genau!.ort).toEqual({ minX: 400000, minY: 5700000, maxX: 400000, maxY: 5700000 });
  });

  it('nennt den Browser als möglichen Grund, denn der Dienst weist manche ab', async () => {
    const abgewiesen = async (): Promise<Response> => { throw new TypeError('Failed to fetch'); };
    await expect(findeHaus('Hauptstraße 7, Astadt', abgewiesen)).rejects.toThrow(/nicht erreichbar.*anderen Browser.*eigene/);
  });

  it('meldet Störungen verständlich', async () => {
    await expect(findeHaus('Hauptstraße 7, Astadt', dienst(() => new Response('', { status: 503 })).hole)).rejects.toThrow(/nicht erreichbar/);
    await expect(findeHaus('Hauptstraße 7, Astadt', dienst(() => new Response('<html>')).hole)).rejects.toThrow(/nicht erreichbar/);
  });
});

describe('richteHaeuserEin', () => {
  const schlage = async (eingabe: string) => (await richteHaeuserEin(dienst().hole)(eingabe)).map(bezeichne);

  it.each(['Hauptstraße 7', 'hauptstr. 7', 'Hauptstrasse 7', 'HAUPTSTR 7'])('nennt die Orte zu „%s“, das genaue Haus vor seinen Nachbarn', async (eingabe) => {
    expect(await schlage(eingabe)).toEqual([
      'Hauptstraße 7, Astadt', 'Hauptstr. 7, Astadtfeld', 'Hauptstraße 7, Bdorf', 'Hauptstr. 7, Cestadt', 'Hauptstraße 7a, Astadt',
    ]);
  });

  it('grenzt mit jedem Buchstaben des Ortes ein, auch mit dem ersten', async () => {
    expect(await schlage('Hauptstr. 7, b')).toEqual(['Hauptstraße 7, Bdorf']);
    expect(await schlage('Hauptstr. 7 b')).toEqual(['Hauptstraße 7, Bdorf']);
    expect(await schlage('Cestadt, Hauptstr. 7')).toEqual(['Hauptstr. 7, Cestadt']);
    expect(await schlage('Am Teich 3 bad mue')).toEqual(['Am Teich 3, Bad Mühlen']);
  });

  it('hält einen Buchstaben hinter der Nummer für den Zusatz, wenn es das Haus gibt', async () => {
    expect(await schlage('Hauptstr. 7 a')).toEqual(['Hauptstraße 7a, Astadt']);
  });

  it('kennt Straßen ohne „straße“ im Namen', async () => {
    expect(await schlage('hauptweg 7')).toEqual(['Hauptweg 7, Astadt']);
    expect(await schlage('Straße des 17. Juni 4')).toEqual(['Straße des 17. Juni 4, Astadt']);
  });

  it('fragt erst, wenn Straße und Hausnummer da sind', async () => {
    const { anfragen, hole } = dienst();
    const schlageVor = richteHaeuserEin(hole);
    for (const eingabe of ['', 'Hauptstr', 'Hauptstraße, Astadt', '7', 'Str. 7', 'H 7']) expect(await schlageVor(eingabe)).toEqual([]);
    expect(anfragen).toHaveLength(0);
  });

  it('fragt beim Eintippen des Ortes nicht noch einmal', async () => {
    const { anfragen, hole } = dienst();
    const schlageVor = richteHaeuserEin(hole);
    for (const eingabe of ['Hauptstr. 7', 'Hauptstr. 7, A', 'Hauptstr. 7, As', 'Hauptstr. 7, Bdorf']) await schlageVor(eingabe);
    expect(anfragen).toHaveLength(1);
  });

  it('schlägt bei einer Störung nichts vor und fragt beim nächsten Mal wieder', async () => {
    let gestoert = true;
    const { hole } = dienst();
    const schlageVor = richteHaeuserEin(async (adresse) => gestoert ? new Response('', { status: 503 }) : hole(adresse));
    expect(await schlageVor('Hauptstr. 7')).toEqual([]);
    gestoert = false;
    expect(await schlageVor('Hauptstr. 7')).not.toEqual([]);
  });
});
