import { describe, expect, it } from 'vitest';
import { richteAdresssucheEin } from '../web/adresssuche.ts';
import { LAENDER, type Land } from '../web/laender.ts';
import type { Hole } from '../web/landesdienst.ts';
import { rechteck } from './hilfe/vereinfacht.ts';

const antwort = (objekte: string[], raum = 'x'): Response => new Response(
  `<wfs:FeatureCollection xmlns:wfs="http://www.opengis.net/wfs/2.0" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:a="${raum}" ` +
  `numberMatched="${objekte.length}" numberReturned="${objekte.length}">${objekte.map((inhalt) => `<wfs:member>${inhalt}</wfs:member>`).join('')}</wfs:FeatureCollection>`);
const objekt = (art: string, id: string, felder: Record<string, string>, lage = ''): string =>
  `<a:${art} gml:id="${id}">${Object.entries(felder).map(([name, wert]) => `<a:${name}>${wert}</a:${name}>`).join('')}${lage}</a:${art}>`;
const gebaeude = (id: string, lagebeztxt: string, x: number, groesse = 10, gmdschl = '10000001'): string =>
  objekt('GebaeudeBauwerk', id, { oid: id, lagebeztxt, gmdschl }, `<a:geometrie>${rechteck(x, 0, x + groesse, 10)}</a:geometrie>`);

const nie = async (): Promise<Response> => { throw new Error('unerwartete Anfrage'); };
/** Vergleicht wie der Dienst: `*` steht für beliebigen Text, `?` für ein Zeichen. */
const passt = (body: string, text: string, art = 'i'): boolean => [...body.matchAll(/<fes:Literal>(.*?)<\/fes:Literal>/g)]
  .some(([, muster]) => new RegExp(`^${muster!.replaceAll('.', '\\.').replaceAll('*', '.*').replaceAll('?', '.')}$`, art).test(text));

function richteEin(land: Land, antworte: (art: string, body: string) => Response | Promise<Response>) {
  const anfragen: { art: string; body: string; url: string }[] = [];
  const hole: Hole = async (url, { body }) => {
    const art = /typeNames="[^":]+:(\w+)"/.exec(body)![1]!;
    anfragen.push({ art, body, url });
    return antworte(art, body);
  };
  const suche = richteAdresssucheEin(land, nie, hole);
  return { anfragen, ...suche, texte: async (eingabe: string) => (await suche.schlageVor(eingabe)).map(({ text, angabe }) => angabe ? `${text} [${angabe}]` : text) };
}

const HAEUSER = [
  gebaeude('G1', 'Lindenweg 4,5', 0), gebaeude('G2', 'Lindenweg 4', 40), gebaeude('G3', 'Lindenweg 4', 60, 20),
  gebaeude('G4', 'Ringstraße 1, Ortsteil Großdorf', 0), gebaeude('G5', 'Ringstraße 1, Ortsteil Kleindorf', 5000),
  gebaeude('G6', 'Teichweg 2', 0), gebaeude('G7', 'Teichweg 2', 5000), gebaeude('G8', 'Alter Lindenweg 9', 0), gebaeude('G9', 'Lindenweg 77', 0, 10, '10000002'),
];

describe('Adressen in Thüringen', () => {
  const thueringen = () => richteEin(LAENDER.TH, (art, body) => {
    if (art === 'AdminUnitName') return antwort([['10000001', 'Astadt, Stadt'], ['10000002', 'Bdorf'], ['10000', 'Kreis A']].map(([id, text]) => objekt(art, `AdminUnitName_${id}`, { text: text! })));
    if (art === 'ThoroughfareName') {
      return antwort([['1000000100001', 'Lindenweg'], ['1000000200001', 'Lindenweg'], ['1000000100002', 'Ringstraße'], ['1000000100003', 'Ringstraße'], ['1000000100004', 'Teichweg']]
        .filter(([, name]) => passt(body, name!)).map(([id, text]) => objekt(art, `ThoroughfareName_${id}`, { text: text! })));
    }
    return antwort(HAEUSER.filter((haus) => passt(body, /<a:lagebeztxt>(.*?)</.exec(haus)![1]!)));
  });

  it('verbindet Straßen über den Gemeindeschlüssel mit ihrem Ort', async () => {
    expect(await thueringen().texte('linden')).toEqual(['Lindenweg, Astadt', 'Lindenweg, Bdorf']);
  });

  it('nimmt für eine Nummer das Gebäude, das am wenigsten andere nennt, und davon das größte', async () => {
    const { findeHaus, holeLage } = thueringen();
    const { genau } = await findeHaus('Lindenweg 4, Astadt');
    expect(await holeLage(genau!)).toMatchObject({ strasse: 'Lindenweg', hausnummer: '4', gemeinde: 'Astadt', ort: { minX: 70, minY: 5 } });
  });

  it('verwechselt weder Orte noch ähnliche Straßen', async () => {
    const { findeHaus } = thueringen();
    await expect(findeHaus('Lindenweg 77, Astadt')).rejects.toThrow('Hausnummer 77 nicht zu finden');
    await expect(findeHaus('Lindenweg 9, Astadt')).rejects.toThrow('Hausnummer 9 nicht zu finden');
  });

  it('trennt gleiche Adressen in verschiedenen Ortsteilen und nennt den Ortsteil', async () => {
    const { texte, findeHaus } = thueringen();
    expect(await texte('Ringstr. 1')).toEqual(['Ringstraße 1, Astadt [Großdorf]', 'Ringstraße 1, Astadt [Kleindorf]']);
    expect(await texte('Teichweg 2')).toEqual(['Teichweg 2, Astadt [(1. von 2)]', 'Teichweg 2, Astadt [(2. von 2)]']);
    expect(await findeHaus('Teichweg 2, Astadt')).toMatchObject({ genau: undefined, vorschlaege: [{ lage: { x: 5 } }, { lage: { x: 5005 } }] });
  });

  it('holt die Ortsnamen nur einmal', async () => {
    const { anfragen, bereiteVor, texte } = thueringen();
    bereiteVor();
    await texte('Linden');
    await texte('Ring');
    expect(anfragen.filter(({ art }) => art === 'AdminUnitName')).toHaveLength(1);
  });
});

describe('Adressen in Rheinland-Pfalz', () => {
  const pfalz = () => richteEin(LAENDER.RP, (art, body) => art === 'Flurstueck'
    ? antwort([['Neuer Platz 3; Neue Straße 3', 'Astadt', '10000001'], ['Lindenweg 4, 5', 'Astadt', '10000001'], ['Lindenweg', 'Bad Übel', '10000002']]
      .filter(([lage, ort]) => passt(body, lage!) && (!body.includes('gemeinde</fes:ValueReference>') || passt(body.slice(body.indexOf(':gemeinde</fes:ValueReference>')), ort!)))
      .map(([lagebeztxt, gemeinde, gmdschl], i) => objekt(art, `F${i}`, { lagebeztxt: lagebeztxt!, gemeinde: gemeinde!, gmdschl: gmdschl! })))
    : antwort(HAEUSER.filter((haus) => passt(body, /<a:lagebeztxt>(.*?)</.exec(haus)![1]!))));

  it('findet Straßen an den Flurstücken, auch wenn sie dort als zweite stehen', async () => {
    expect(await pfalz().texte('neue str')).toEqual(['Neue Straße, Astadt']);
    expect(await pfalz().texte('lindenweg')).toEqual(['Lindenweg, Astadt', 'Lindenweg, Bad Übel']);
  });

  it('sucht mit dem Ort zusammen, denn sonst kommt bei häufigen Straßen nur ein Teil an', async () => {
    const { texte, anfragen } = pfalz();
    expect(await texte('Lindenweg, bad uebel')).toEqual(['Lindenweg, Bad Übel']);
    expect(anfragen[0]!.body).toContain('bad*');
  });

  it('kennt die Lage ohne weitere Anfrage', async () => {
    const { findeHaus, holeLage, anfragen } = pfalz();
    const { genau } = await findeHaus('Lindenweg 5, Astadt');
    const bisher = anfragen.length;
    expect(await holeLage(genau!)).toMatchObject({ hausnummer: '5', ort: { minX: 5, minY: 5 } });
    expect(anfragen).toHaveLength(bisher);
  });
});

describe('Adressen in Hamburg', () => {
  /** Hamburg zählt nicht mit und meldet immer „0 geliefert“. */
  const ungezaehlt = async (antwortet: Response, body: string): Promise<Response> => {
    const xml = await antwortet.text();
    const anzahl = xml.split('<wfs:member>').length - 1;
    return new Response(body.includes('resultType="hits"') ? xml.replace(/<wfs:member>.*<\/wfs:member>/s, '').replace(/numberReturned="\d+"/, 'numberReturned="0"')
      : xml.replace(`numberMatched="${anzahl}" numberReturned="${anzahl}"`, 'numberMatched="unknown" numberReturned="0"'));
  };
  const hamburg = () => richteEin(LAENDER.HH, (art, body) => ungezaehlt(art === 'Flurstueck'
    ? antwort([objekt(art, 'F1', { lagebeztxt: 'Lindenweg 4, 5', gemeinde: 'Freie und Hansestadt Hamburg', gmdschl: '10000001' })])
    : antwort(HAEUSER.slice(0, 3)), body));

  it('nennt den Ort kurz und findet das Haus, obwohl der Dienst nicht mitzählt', async () => {
    const { texte, findeHaus, holeLage, anfragen } = hamburg();
    expect(await texte('Lindenweg, Hamburg')).toEqual(['Lindenweg, Hamburg']);
    // Alles liegt in einer Gemeinde, der Ort hilft dem Dienst nicht weiter.
    expect(anfragen[0]!.body).not.toContain(':gemeinde</fes:ValueReference>');
    expect(await holeLage((await findeHaus('Lindenweg 5, Hamburg')).genau!)).toMatchObject({ gemeinde: 'Hamburg', hausnummer: '5', ort: { minX: 5, minY: 5 } });
  });
});

describe('Adressen in Sachsen-Anhalt', () => {
  const ORTE = [['10000001', 'Astadt, Stadt'], ['10000002', 'Bdorf']];
  const werte = (feld: string, orte = ORTE): Response => new Response(`<wfs:ValueCollection xmlns:wfs="http://www.opengis.net/wfs/2.0" xmlns:a="x" numberReturned="${orte.length}">` +
    `${orte.map(([schluessel, name]) => `<wfs:member><a:${feld}>${feld === 'ags' ? schluessel : name}</a:${feld}></wfs:member>`).join('')}</wfs:ValueCollection>`);
  const anhalt = (orte = ORTE) => richteEin(LAENDER.ST, (art, body) => art === 'VerwaltungsEinheit'
    ? body.includes('valueReference="ave:ags"') ? werte('ags') : werte('name', orte)
    : antwort([...HAEUSER, gebaeude('G10', 'Ringstraße 7; Lindenallee 2', 200)]
      .filter((haus) => passt(body, /<a:lagebeztxt>(.*?)</.exec(haus)![1]!))
      .filter((haus) => !body.includes('gmdschl</fes:ValueReference>') || body.includes(`<fes:Literal>${/<a:gmdschl>(.*?)</.exec(haus)![1]}<`))));

  it('findet Straßen an den Gebäuden, auch an zweiter Stelle, denn über die Flurstücke dauert es zu lange', async () => {
    const { texte, anfragen } = anhalt();
    expect(await texte('linden')).toEqual(['Lindenallee, Astadt', 'Lindenweg, Astadt', 'Lindenweg, Bdorf']);
    expect(anfragen.map(({ art }) => art)).not.toContain('Flurstueck');
  });

  it('sucht mit dem Ort zusammen und findet die Lage', async () => {
    const { texte, findeHaus, anfragen } = anhalt();
    expect(await texte('Lindenweg, bdorf')).toEqual(['Lindenweg, Bdorf']);
    expect(anfragen.at(-1)!.body).toContain('<fes:Literal>10000002<');
    expect((await findeHaus('Lindenweg 77, Bdorf')).genau).toMatchObject({ hausnummer: '77', lage: { x: 5, y: 5 } });
  });

  it('holt die Ortsnamen einmal, ohne die großen Umrisse der Gemeinden', async () => {
    const { texte, bereiteVor, anfragen } = anhalt();
    bereiteVor();
    await texte('Linden');
    await texte('Ringstr');
    const namen = anfragen.filter(({ art }) => art === 'VerwaltungsEinheit');
    expect(namen).toHaveLength(2);
    for (const { body } of namen) expect(body).toMatch(/<wfs:GetPropertyValue .*<fes:SortBy>/);
  });

  it('ordnet Namen nie falsch zu, wenn die Listen verschieden lang sind', async () => {
    await expect(anhalt(ORTE.slice(1)).findeHaus('Lindenweg 4, Astadt')).rejects.toThrow('nicht vollständig');
  });
});

describe('Adressen im Saarland', () => {
  const ZEILEN = [
    ['Am Alten Markt', '3', '', 'Astadt', '10001'], ['Am Alten Markt', '3', 'a', 'Astadt', '10001'],
    ['Lindenweg', '7', '', 'Astadt', '10001'], ['Lindenweg', '7', '', 'Astadt', '10002'], ['Lindenweg', '8', '', 'Bdorf', '10003'],
  ];
  const zeilen = (body: string): string[] => ZEILEN.filter(([strasse]) => passt(body, strasse!, '')).map(([STN, HNR, ADZ, ONM, PLZ], i) =>
    objekt('Hauskoordinaten', `H${i}`, { STN: STN!, HNR: HNR!, ...(ADZ && { ADZ }), ONM: ONM!, PLZ: PLZ! }, `<a:Shape><gml:Point srsName="urn:ogc:def:crs:EPSG::25832"><gml:pos>${100 * i} 5</gml:pos></gml:Point></a:Shape>`));
  const saarland = () => richteEin(LAENDER.SL, (_art, body) => antwort(zeilen(body)));

  it.each(['am alten m', 'AM ALTEN MARKT', 'Am Alten Markt'])('findet Straßen trotz anderer Großschreibung: %s', async (eingabe) => {
    expect(await saarland().texte(eingabe)).toEqual(['Am Alten Markt, Astadt']);
  });

  it('braucht von der Straße bis zur Lage nur eine Anfrage', async () => {
    const { texte, findeHaus, holeLage, anfragen } = saarland();
    await texte('Am Al');
    expect(await texte('Am Alten Markt 3')).toEqual(['Am Alten Markt 3, Astadt', 'Am Alten Markt 3a, Astadt']);
    expect(await holeLage((await findeHaus('Am alten Markt 3a, Astadt')).genau!)).toMatchObject({ hausnummer: '3a', ort: { minX: 100, minY: 5 } });
    expect(anfragen).toHaveLength(1);
  });

  it('fragt beim Weitertippen nicht noch einmal, solange die erste Antwort unterwegs ist', async () => {
    const { texte, anfragen } = saarland();
    const [, zweite] = await Promise.all([texte('Lind'), texte('Lindenw')]);
    expect(zweite).toEqual(['Lindenweg, Astadt', 'Lindenweg, Bdorf']);
    expect(anfragen).toHaveLength(1);
  });

  it('fragt nach einer Störung neu', async () => {
    let gestoert = true;
    const { texte } = richteEin(LAENDER.SL, (_art, body) => gestoert ? new Response('', { status: 503 }) : antwort(zeilen(body)));
    expect(await texte('Lind')).toEqual([]);
    gestoert = false;
    expect(await texte('Linde')).toEqual(['Lindenweg, Astadt', 'Lindenweg, Bdorf']);
  });

  it('unterscheidet gleiche Adressen an der Postleitzahl', async () => {
    expect(await saarland().texte('Lindenweg 7')).toEqual(['Lindenweg 7, Astadt [10001]', 'Lindenweg 7, Astadt [10002]']);
  });
});

it.each([LAENDER.TH, LAENDER.RP, LAENDER.SL, LAENDER.SH, LAENDER.HH, LAENDER.ST] as Land[])('$name: fragt bei der Suche nie nach Eigentümern und nur die eigenen Server', async (land) => {
  const { schlageVor, anfragen } = richteEin(land, () => antwort([]));
  await schlageVor('Lindenweg');
  await schlageVor('Lindenweg 7, Astadt');
  expect(anfragen.length).toBeGreaterThan(0);
  for (const { body, url } of anfragen) {
    expect(body).not.toMatch(/Person|Anschrift|Namensnummer|Buchung|Eigent/i);
    expect(url).toMatch(/geoportal-th\.de|service24\.rlp\.de|geoportal\.saarland\.de|gdi-sh\.de|geodienste\.hamburg\.de|geodatenportal\.sachsen-anhalt\.de/);
  }
});
