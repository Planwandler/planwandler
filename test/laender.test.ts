import { describe, expect, it } from 'vitest';
import { erlaubteVerbindungen, LAENDER, type Land } from '../web/laender.ts';
import { ladeUmgebung, type Hole } from '../web/landesdienst.ts';
import { dienstantwort, flurstueck } from './hilfe/nas.ts';
import { einfach, einfacheAntwort, rechteck } from './hilfe/vereinfacht.ts';

const laender = Object.entries<Land>(LAENDER);
const mitNas = laender.filter(([, { vereinfacht }]) => !vereinfacht);
/** Berlin und Baden-Württemberg haben ein eigenes Schema und eigene Tests. */
const vereinfachte = laender.filter(([kuerzel, { vereinfacht }]) => vereinfacht && !['BE', 'BW'].includes(kuerzel));

/** Ein Dienst mit einem einzigen Flurstück, der sich merkt, was er gefragt wurde. */
function dienst() {
  const anfragen: { url: string; body: string }[] = [];
  const hole: Hole = async (url, { body }) => {
    anfragen.push({ url, body });
    return new Response(dienstantwort([[flurstueck('F1', '12')]]).replaceAll('gid/7.1', /gid\/[\d.]+/.exec(body)![0]));
  };
  return { anfragen, hole };
}

/** Ein Dienst mit vereinfachtem Schema: ein Flurstück mit Haus an einer Straße. */
function einfacherDienst(antworte: (art: string) => string | undefined = () => undefined) {
  const anfragen: { url: string; body: string; art: string }[] = [];
  const hole: Hole = async (url, { body }) => {
    const art = /typeNames="[^":]+:(\w+)"/.exec(body)![1]!;
    anfragen.push({ url, body, art });
    const objekte: Record<string, string[]> = {
      Flurstueck: [einfach(art, 'F1', rechteck(399980, 5699980, 400020, 5700020), { flstnrzae: '12', flstnrnen: '3', flurstnr: '12/3', lagebeztxt: 'Lindenweg 4' })],
      GebaeudeBauwerk: [einfach(art, 'G1', rechteck(399990, 5699990, 400005, 5700000), { gebnutzbez: 'Gebaeude', lagebeztxt: 'Lindenweg 4' })],
    };
    return new Response(antworte(art) ?? einfacheAntwort(objekte[art] ?? []));
  };
  return { anfragen, hole };
}

describe('Länder mit vereinfachtem Kataster', () => {
  it.each(vereinfachte)('%s: fragt jede Objektart einzeln und nur mit den Feldern, die gebraucht werden', async (_kuerzel, land) => {
    const { anfragen, hole } = einfacherDienst();
    await ladeUmgebung(land, { x: 400000, y: 5700000 }, 200, hole);
    expect(anfragen.map(({ art }) => art)).toEqual(expect.arrayContaining(['Flurstueck', 'GebaeudeBauwerk', 'Nutzung']));
    expect(new Set(anfragen.map(({ art }) => art)).size).toBe(anfragen.length);
    for (const { body, url } of anfragen) {
      expect(body.match(/<wfs:Query /g)).toHaveLength(1);
      expect(body).toContain('<wfs:PropertyName>');
      expect(body).not.toMatch(/Person|Anschrift|Namensnummer|Buchung|Eigent[^"]*<|name</i);
      expect(land.vereinfacht!.map((dienst) => dienst.url)).toContain(url);
      expect([...new Set([...body.matchAll(/srsName="([^"]+)"/g)].map(([, system]) => system))]).toEqual([land.system]);
    }
  });

  it.each(vereinfachte)('%s: beschriftet Flurstück und Haus und sagt, was fehlt', async (_kuerzel, land) => {
    const { objekte, hinweise } = await ladeUmgebung(land, { x: 400000, y: 5700000 }, 200, einfacherDienst().hole);
    expect(objekte.filter(({ typ }) => typ === 'AP_PTO').map(({ felder }) => felder.art)).toEqual(['ZAE_NEN', 'HNR']);
    expect(hinweise.join()).toMatch(new RegExp(`${land.name} liefert ein vereinfachtes Kataster.*berechneten Stellen`));
  });

  it.each(vereinfachte)('%s: meldet eine gekürzte Antwort, statt einen lückenhaften Plan zu zeichnen', async (_kuerzel, land) => {
    const { hole } = einfacherDienst((art) => art === 'GebaeudeBauwerk' ? einfacheAntwort([], { fehlend: 3 }) : undefined);
    await expect(ladeUmgebung(land, { x: 400000, y: 5700000 }, 200, hole)).rejects.toThrow('nicht vollständig');
  });

  it('nutzt in Schleswig-Holstein nur die offenen Dienste, nie den mit Eigentümerangaben', () => {
    const { url, strassennamen, vereinfacht } = LAENDER.SH as Land;
    expect([url, ...vereinfacht!.map((dienst) => dienst.url)].every((adresse) => adresse.endsWith('_OpenGBD'))).toBe(true);
    expect(strassennamen).toContain('INSPIRE');
  });

  it('liest die Nutzung aus den Nutzungsflächen, wenn sie wie in Schleswig-Holstein nicht am Flurstück steht', async () => {
    const lade = async (nutzart: string) => (await ladeUmgebung(LAENDER.SH, { x: 400000, y: 5700000 }, 200, einfacherDienst((art) => ({
      Flurstueck: einfacheAntwort([einfach(art, 'F1', rechteck(399980, 5699980, 400020, 5700020), { flstnrzae: '12', lagebeztxt: 'Lindenweg' })]),
      Nutzung: einfacheAntwort([einfach(art, 'N1', rechteck(399900, 5699900, 400100, 5700100), { nutzart })]),
    })[art]).hole)).objekte;
    const strasse = await lade('Straßenverkehr');
    expect(strasse.find(({ typ }) => typ === 'AX_LagebezeichnungOhneHausnummer')).toMatchObject({ felder: { art: 'Strasse', unverschluesselt: 'Lindenweg' } });
    expect(strasse.filter(({ typ }) => typ === 'AP_PTO').map(({ felder }) => felder.art)).toEqual(['Strasse', 'ZAE_NEN', 'HNR']);
    expect((await lade('Wohnbaufläche')).some(({ typ }) => typ === 'AX_LagebezeichnungOhneHausnummer')).toBe(false);
  });

  it('zählt selbst nach, wenn der Dienst wie in Hamburg „0 geliefert“ meldet', async () => {
    const lade = (treffer: number) => {
      const { hole } = einfacherDienst();
      return ladeUmgebung(LAENDER.HH, { x: 400000, y: 5700000 }, 200, async (url, anfrage) => {
        const xml = await (await hole(url, anfrage)).text();
        const anzahl = xml.split('<wfs:member>').length - 1;
        return new Response(anfrage.body.includes('resultType="hits"') ? `<wfs:FeatureCollection numberMatched="${anzahl && treffer}" numberReturned="0"/>`
          : xml.replace(/numberMatched="\d+" numberReturned="\d+"/, 'numberMatched="unknown" numberReturned="0"'));
      });
    };
    expect((await lade(1)).objekte.some(({ typ }) => typ === 'AX_Gebaeude')).toBe(true);
    await expect(lade(2)).rejects.toThrow('nicht vollständig');
  });

  it('sagt, wenn bei den meisten Gebäuden die Geschosszahl fehlt', async () => {
    const lade = async (felder: Record<string, string>): Promise<string> => (await ladeUmgebung(LAENDER.RP, { x: 400000, y: 5700000 }, 200, einfacherDienst((art) =>
      art === 'GebaeudeBauwerk' ? einfacheAntwort([einfach(art, 'G1', rechteck(399990, 5699990, 400005, 5700000), { gebnutzbez: 'Gebaeude', ...felder })]) : undefined).hole)).hinweise.join();
    expect(await lade({})).toContain('Bei 1 von 1 Gebäuden nennt das Land keine Geschosszahl');
    expect(await lade({ anzahlgs: '2' })).not.toContain('Geschosszahl');
  });

  it('fragt nur Rheinland-Pfalz nach Grenzpunkten und nennt sie sonst als fehlend', async () => {
    for (const [kuerzel, land] of vereinfachte) {
      const { anfragen, hole } = einfacherDienst();
      const { hinweise } = await ladeUmgebung(land, { x: 400000, y: 5700000 }, 200, hole);
      expect(anfragen.some(({ art }) => art === 'Grenzpunkt')).toBe(kuerzel === 'RP');
      expect(hinweise.some((hinweis) => hinweis.includes('Grenzpunkte'))).toBe(kuerzel !== 'RP');
    }
  });
});

describe('Länder', () => {
  it.each(mitNas)('%s: fragt den eigenen Dienst im eigenen Koordinatensystem', async (_kuerzel, land) => {
    const { anfragen, hole } = dienst();
    await ladeUmgebung(land, { x: 400000, y: 5700000 }, 200, hole);
    expect(anfragen.map(({ url }) => url)).toEqual([land.url]);
    const systeme = new Set([...anfragen[0]!.body.matchAll(/srsName="([^"]+)"/g)].map(([, system]) => system));
    expect([...systeme]).toEqual([land.system]);
  });

  it.each(mitNas)('%s: fragt niemals nach Eigentümer- oder Buchungsdaten', async (_kuerzel, land) => {
    const { anfragen, hole } = dienst();
    await ladeUmgebung(land, { x: 400000, y: 5700000 }, 200, hole);
    expect(anfragen[0]!.body).not.toMatch(/Person|Anschrift|Namensnummer|Buchung/);
  });

  it('lässt Objektarten weg, die der Dienst nicht anbietet, denn er lehnt sonst die ganze Anfrage ab', async () => {
    const { anfragen, hole } = dienst();
    await ladeUmgebung(LAENDER.HE, { x: 400000, y: 5700000 }, 200, hole);
    await ladeUmgebung(LAENDER.NW, { x: 400000, y: 5700000 }, 200, hole);
    expect(anfragen.map(({ body }) => body.includes('adv:AX_Bewertung"'))).toEqual([false, true]);
  });

  it('fragt Sachsen im Format 6.0, alle anderen im Format 7.1', async () => {
    for (const [kuerzel, land] of mitNas) {
      const { anfragen, hole } = dienst();
      await ladeUmgebung(land, { x: 400000, y: 5700000 }, 200, hole);
      expect(anfragen[0]!.body).toContain(`adv/gid/${kuerzel === 'SN' ? '6.0' : '7.1'}"`);
    }
  });

  it('erlaubt der Seite genau die Server der Länder', () => {
    const erlaubt = erlaubteVerbindungen();
    for (const [, { url }] of laender) expect(erlaubt).toContain(new URL(url).origin);
    expect(erlaubt).toContain('https://ogc-api.nrw.de');
    expect(erlaubt.every((adresse) => /^https:\/\/[a-z\d.-]+$/.test(adresse))).toBe(true);
    expect(new Set(erlaubt).size).toBe(erlaubt.length);
  });

  it.each(laender)('%s: nennt die Quelle der Daten', (_kuerzel, { quelle }) => {
    expect(quelle.length).toBeGreaterThan(5);
  });
});
