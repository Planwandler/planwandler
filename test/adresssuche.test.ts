import { describe, expect, it } from 'vitest';
import { richteAdresssucheEin } from '../web/adresssuche.ts';
import { zerlege } from '../web/adressdienst.ts';
import { LAENDER, lizenzadresse, OHNE_ABRUF, quellenvermerk, type Land } from '../web/laender.ts';

const nie = async (): Promise<Response> => { throw new Error('unerwartete Anfrage'); };

describe('Adresssuche je Land', () => {
  it('nutzt in Nordrhein-Westfalen den Adressdienst, die Lage ist dort gleich dabei', async () => {
    const holeAdressen = async (): Promise<Response> =>
      Response.json({ features: [{ geometry: { coordinates: [1, 2] }, properties: { str: 'Hohe Str.', hnr: '7', adz: '', gmd: 'Köln' } }] });
    const suche = richteAdresssucheEin(LAENDER.NW, holeAdressen, nie);
    const { genau } = await suche.findeHaus('Hohe Str. 7, Köln');
    expect(await suche.holeLage(genau!)).toMatchObject({ strasse: 'Hohe Str.', ort: { minX: 1, minY: 2 } });
  });

  it('fragt in den anderen Ländern nur das Kataster', async () => {
    const gefragt: string[] = [];
    const suche = richteAdresssucheEin(LAENDER.BB, nie, async (url) => {
      gefragt.push(url);
      return new Response('', { status: 503 });
    });
    await expect(suche.findeHaus('Hauptstr. 7, Potsdam')).rejects.toThrow(/Brandenburg.*nicht erreichbar.*VPN/);
    expect(new Set(gefragt)).toEqual(new Set([LAENDER.BB.url]));
  });

  it.each(Object.values(LAENDER))('$name: das Beispiel ist eine vollständige Adresse und steht in den Meldungen', async (land) => {
    expect(zerlege(land.beispiel)).toMatchObject({ nummer: expect.stringMatching(/\d/), ort: expect.stringMatching(/../) });
    await expect(richteAdresssucheEin(land, nie, nie).findeHaus('Hauptstraße')).rejects.toThrow(land.beispiel);
  });

  it('erklärt zu jedem Land ohne Abruf, warum es fehlt und was stattdessen geht', () => {
    expect(OHNE_ABRUF.map(({ name }) => name)).toEqual(['Bayern']);
    expect(Object.keys(LAENDER)).toHaveLength(15);
    for (const { grund } of OHNE_ABRUF) expect(grund).toMatch(/NAS-Datei/);
  });

  it('nennt im Quellenvermerk Quelle, Datum, die Bearbeitung und den Lizenztext', () => {
    const tag = new Date(2026, 11, 24);
    expect(quellenvermerk(LAENDER.BB, tag))
      .toBe('Quelle: © GeoBasis-DE/LGB, dl-de/by-2-0, abgerufen am 24.12.2026, bearbeitet\nLizenz: www.govdata.de/dl-de/by-2-0');
    expect(quellenvermerk(LAENDER.HE, tag)).toMatch(/bearbeitet$/);
  });

  it('kennt zu jedem Land den Lizenztext, nur Hessen regelt die Nutzung im Gesetz', () => {
    const mit = (adresse: string | undefined, ...kuerzel: string[]) => Object.fromEntries(kuerzel.map((k) => [k, adresse]));
    expect(Object.fromEntries(Object.entries<Land>(LAENDER).map(([kuerzel, land]) => [kuerzel, lizenzadresse(land)]))).toEqual({
      ...mit('www.govdata.de/dl-de/by-2-0', 'BB', 'BW', 'HH', 'RP', 'SL', 'SN', 'ST'),
      ...mit('www.govdata.de/dl-de/zero-2-0', 'BE', 'NW'),
      ...mit('creativecommons.org/licenses/by/4.0', 'HB', 'MV', 'NI', 'SH', 'TH'),
      ...mit(undefined, 'HE'),
    });
  });

  it('nennt Niedersachsen und Sachsen so, wie es die Länder vorgeben', () => {
    expect(LAENDER.NI.quelle).toMatch(/^LGLN \(20\d\d\), CC BY 4\.0$/);
    expect(LAENDER.SN.quelle).toBe('GeoSN, dl-de/by-2-0');
  });
});
