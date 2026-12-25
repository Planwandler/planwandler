import { describe, expect, it } from 'vitest';
import { erstellePlan } from '../src/plan/aufloesen.ts';
import { LAENDER } from '../web/laender.ts';
import { ladeUmgebung, type Hole } from '../web/landesdienst.ts';
import {
  DIENSTFEHLER, dienstantwort, flaeche, flurstueck, gebaeude, grenzpunkt, hausnummer, lage, linie, objekt, punktort, strasse, text,
} from './hilfe/nas.ts';

const ORT = { x: 400000, y: 5700000 };
const BESTAND = [
  flurstueck('F1', '12'), gebaeude('G1', 'H1'), text('T1', { art: 'HNR', ziel: 'H1' }), text('T2', { art: 'HNR', ziel: 'H2', pos: '8 8' }),
  text('T3', { art: 'Strasse', ziel: 'L1' }), punktort('P1', 'GP1', '0 0'),
  hausnummer('H1', '7'), hausnummer('H2', '9', '00002'), hausnummer('H9', '99'), lage('L1', { schluessel: '00003' }), grenzpunkt('GP1', '1000'),
  strasse('S1', 'Lindenweg'), strasse('S2', 'Ahornweg', '00002'), strasse('S3', 'Am Teich', '00003'), strasse('S9', 'Fernweg', '00009'),
];
const typVon = (xml: string): string => /^<(\w+)/.exec(xml)![1]!;

/** Beantwortet Abfragen aus dem Bestand: nach Lage alles der Objektart, sonst nach Kennung oder Schlüssel. */
function dienst(bestand = BESTAND, stoere: (nummer: number) => Response | Error | undefined = () => undefined) {
  const anfragen: string[] = [];
  const hole: Hole = async (_url, { body }) => {
    anfragen.push(body);
    const stoerung = stoere(anfragen.length);
    if (stoerung instanceof Error) throw stoerung;
    if (stoerung) return stoerung;
    return new Response(dienstantwort([...body.matchAll(/<wfs:Query typeNames="adv:(\w+)"[^>]*>(.*?)<\/wfs:Query>/gs)].map(([, typ, filter]) => {
      const kennungen = [...filter!.matchAll(/ResourceId rid="(\w+)"/g)].map(([, id]) => id);
      const strassen = [...filter!.matchAll(/adv:lage<\/fes:ValueReference><fes:Literal>(\d+)</g)].map(([, nummer]) => nummer);
      return bestand.filter((xml) => typVon(xml) === typ && (filter!.includes('fes:BBOX')
        || kennungen.some((id) => xml.includes(`gml:id="${id}"`)) || strassen.some((nummer) => xml.includes(`<lage>${nummer}</lage>`))));
    })));
  };
  return { anfragen, hole };
}

describe('ladeUmgebung', () => {
  it('holt die Umgebung und alles, worauf sie verweist', async () => {
    const { anfragen, hole } = dienst();
    const nas = await ladeUmgebung(LAENDER.NW, ORT, 200, hole);
    expect(nas.objekte.map(({ id }) => id).sort()).toEqual(['F1', 'G1', 'GP1', 'H1', 'H2', 'L1', 'P1', 'S1', 'S2', 'S3', 'T1', 'T2', 'T3']);
    expect(nas.koordinatensystem).toBe('ETRS89_UTM32');
    expect(anfragen).toHaveLength(3);
    const { texte } = erstellePlan(nas.objekte, { massstab: 500 });
    expect(texte.map(({ inhalt }) => inhalt)).toEqual(expect.arrayContaining(['7', 'HsNr. 9', 'Am Teich']));
  });

  it('fragt das Quadrat um den Ort ab', async () => {
    const { anfragen, hole } = dienst();
    await ladeUmgebung(LAENDER.NW, ORT, 200, hole);
    expect(anfragen[0]).toContain('<gml:lowerCorner>399900 5699900</gml:lowerCorner><gml:upperCorner>400100 5700100</gml:upperCorner>');
  });

  describe('mit Grundstücken, die über das Quadrat hinausragen', () => {
    const rechteck = (id: string, x1: number, y1: number, x2: number, y2: number): string =>
      objekt('AX_Flurstueck', id, `<position>${flaeche(linie(`${x1} ${y1} ${x2} ${y1} ${x2} ${y2} ${x1} ${y2} ${x1} ${y1}`))}</position>`);
    const { x, y } = ORT;

    it('vergrößert die Umgebung, bis das gesuchte Grundstück ganz darin liegt', async () => {
      const { anfragen, hole } = dienst([rechteck('F1', x - 10, y - 10, x + 250, y + 10)]);
      const { hinweise } = await ladeUmgebung(LAENDER.NW, ORT, 200, hole);
      expect(anfragen).toHaveLength(2);
      expect(anfragen[1]).toContain('<gml:lowerCorner>399900 5699900</gml:lowerCorner><gml:upperCorner>400251 5700100</gml:upperCorner>');
      expect(hinweise.join()).not.toMatch(/ragt|ragen/);
    });

    /** Ohne die Anfrage, die nur Nummern am Rand nachholt. */
    const umgebungen = (anfragen: string[]): string[] => anfragen.filter((body) => body.includes('adv:AX_Flurstueck'));

    it('weist auf Nachbarn hin, die nicht ganz geladen sind', async () => {
      const { anfragen, hole } = dienst([rechteck('F1', x - 10, y - 10, x + 10, y + 10), rechteck('F2', x + 10, y - 10, x + 250, y + 10)]);
      const { hinweise } = await ladeUmgebung(LAENDER.NW, ORT, 200, hole);
      expect(umgebungen(anfragen)).toHaveLength(1);
      expect(hinweise.join()).toMatch(/1 Flurstück ragt/);
    });

    it('lädt bei riesigen Grundstücken nicht beliebig viel und sagt das', async () => {
      const { anfragen, hole } = dienst([rechteck('F1', x - 10, y - 10, x + 5000, y + 10)]);
      const { hinweise } = await ladeUmgebung(LAENDER.NW, ORT, 200, hole);
      expect(umgebungen(anfragen)).toHaveLength(1);
      expect(hinweise.join()).toMatch(/gesuchte Grundstück ist zu groß/);
    });
  });

  describe('bei Nummern, die knapp außerhalb stehen', () => {
    const { x, y } = ORT;
    const rechteck = (typ: string, id: string, x1: number, x2: number, dazu = ''): string =>
      objekt(typ, id, `<position>${flaeche(linie(`${x1} ${y} ${x2} ${y} ${x2} ${y + 9} ${x1} ${y + 9} ${x1} ${y}`))}</position>${dazu}`);
    const amRand = rechteck('AX_Flurstueck', 'F1', x + 50, x + 150);
    const hausAmRand = rechteck('AX_Gebaeude', 'G1', x + 95, x + 120, '<zeigtAuf xlink:href="urn:adv:oid:H1"/>');
    const draussen = [
      text('T1', { art: 'ZAE_NEN', ziel: 'F1', pos: `${x + 140} ${y}` }), text('T2', { art: 'HNR', ziel: 'H1', pos: `${x + 110} ${y}` }),
      text('T3', { art: 'ZAE_NEN', ziel: 'FREMD', pos: `${x + 130} ${y}` }), text('T4', { art: 'Strasse', ziel: 'F1', pos: `${x + 130} ${y}` }),
      text('T5', { art: 'ZAE_NEN', ziel: 'F2', pos: `${x + 130} ${y}` }),
    ];

    /** Liefert die Texte draußen erst, wenn nur nach Texten gefragt wird. */
    async function lade(...bestand: string[]) {
      const [innen, alles] = [dienst([...bestand, hausnummer('H1', '7')]), dienst([...bestand, ...draussen])];
      const nas = await ladeUmgebung(LAENDER.NW, ORT, 200, (url, anfrage) => (/AX_/.test(anfrage.body) ? innen : alles).hole(url, anfrage));
      return { ids: nas.objekte.map(({ id }) => id).sort(), textanfragen: alles.anfragen };
    }

    it('holt sie zu den Flurstücken und Gebäuden nach, aber keine fremden Texte', async () => {
      const inDerMitte = rechteck('AX_Flurstueck', 'F2', x - 10, x + 10);
      const { ids, textanfragen } = await lade(amRand, hausAmRand, inDerMitte, text('T9', { art: 'ZAE_NEN', ziel: 'F2', pos: `${x} ${y}` }));
      expect(ids).toEqual(['F1', 'F2', 'G1', 'H1', 'T1', 'T2', 'T9']);
      expect(textanfragen).toHaveLength(1);
      expect(textanfragen[0]).toContain(`<gml:upperCorner>${x + 150} `);
    });

    it('sucht höchstens 100 Meter weit, auch bei langen Straßen', async () => {
      const { textanfragen } = await lade(rechteck('AX_Flurstueck', 'F1', x + 50, x + 5000));
      expect(textanfragen[0]).toContain(`<gml:upperCorner>${x + 200} `);
    });

    it('spart sich die Anfrage, wenn alle Nummern schon da sind', async () => {
      const { textanfragen } = await lade(amRand, text('T9', { art: 'ZAE_NEN', ziel: 'F1', pos: `${x + 60} ${y}` }));
      expect(textanfragen).toEqual([]);
    });
  });

  it('fragt niemals nach Eigentümer- oder Buchungsdaten', async () => {
    const mitBuchung = flurstueck('F1', '12').replace('</AX_Flurstueck>', '<istGebucht xlink:href="urn:adv:oid:B1"/></AX_Flurstueck>');
    const { anfragen, hole } = dienst([mitBuchung, ...BESTAND.slice(1), objekt('AX_Buchungsstelle', 'B1', ''), objekt('AX_Person', 'P9', '')]);
    await ladeUmgebung(LAENDER.NW, ORT, 200, hole);
    expect(anfragen.join()).not.toMatch(/Person|Anschrift|Namensnummer|Buchung|B1/);
  });

  it('verzichtet auf unnötige Anfragen', async () => {
    const { anfragen, hole } = dienst([flurstueck('F1', '12')]);
    await ladeUmgebung(LAENDER.NW, ORT, 200, hole);
    expect(anfragen).toHaveLength(1);
  });

  it('weist auf Böschungen hin, die der Dienst nicht nach Lage liefert', async () => {
    const { hinweise } = await ladeUmgebung(LAENDER.NW, ORT, 200, dienst().hole);
    expect(hinweise.join()).toMatch(/Böschungen/);
  });

  it('meldet den Fortschritt', async () => {
    const anteile: number[] = [];
    await ladeUmgebung(LAENDER.NW, ORT, 200, dienst().hole, (anteil) => anteile.push(anteil));
    expect(anteile).toEqual([...anteile].sort((a, b) => a - b));
    expect(anteile.at(-1)).toBe(1);
  });

  describe('gibt lieber keinen Plan als einen lückenhaften', () => {
    it('bei gekürzten Antworten', async () => {
      const { hole } = dienst(BESTAND, () => new Response(dienstantwort([[flurstueck('F1', '12')]], { fehlend: 3 })));
      await expect(ladeUmgebung(LAENDER.NW, ORT, 200, hole)).rejects.toThrow(/nicht vollständig/);
    });

    it('bei abgebrochenen Antworten', async () => {
      const { hole } = dienst(BESTAND, () => new Response(dienstantwort([[flurstueck('F1', '12')]]).slice(0, -40)));
      await expect(ladeUmgebung(LAENDER.NW, ORT, 200, hole)).rejects.toThrow(/nicht vollständig/);
    });

    it.each([1, 2, 3])('wenn Anfrage %i auch beim zweiten Versuch scheitert', async (nummer) => {
      const { anfragen, hole } = dienst(BESTAND, (n) => n >= nummer ? new TypeError('fetch failed') : undefined);
      await expect(ladeUmgebung(LAENDER.NW, ORT, 200, hole)).rejects.toThrow(/nicht erreichbar/);
      expect(anfragen).toHaveLength(nummer + 1);
    });

    it.each([[503, ''], [200, DIENSTFEHLER]])('bei einer Fehlerantwort (%i)', async (status, inhalt) => {
      const { hole } = dienst(BESTAND, () => new Response(inhalt, { status }));
      await expect(ladeUmgebung(LAENDER.NW, ORT, 200, hole)).rejects.toThrow(/Dienst/);
    });

    it('wenn es dort keine Flurstücke gibt', async () => {
      await expect(ladeUmgebung(LAENDER.NW, ORT, 200, dienst([]).hole)).rejects.toThrow(/keine Flurstücke/);
    });
  });

  describe('wenn der Dienst keine Gesamtzahl nennt', () => {
    /** Nennt die Zahl nur auf gesonderte Nachfrage, wie der Dienst in Hessen. */
    function ohneGesamtzahl(zahl: (richtig: string) => string) {
      const { anfragen, hole } = dienst();
      const verschwiegen: Hole = async (url, anfrage) => {
        const xml = await (await hole(url, anfrage)).text();
        if (!anfrage.body.includes('resultType="hits"')) return new Response(xml.replace(/numberMatched="\d+"/, 'numberMatched="unknown"'));
        return new Response(`<wfs:FeatureCollection xmlns:wfs="http://www.opengis.net/wfs/2.0" numberReturned="0" numberMatched="${zahl(/numberMatched="(\d+)"/.exec(xml)![1]!)}"/>`);
      };
      return { anfragen, hole: verschwiegen };
    }

    it('fragt er sie mit denselben Abfragen gesondert ab', async () => {
      const { anfragen, hole } = ohneGesamtzahl((richtig) => richtig);
      const nas = await ladeUmgebung(LAENDER.HE, ORT, 200, hole);
      expect(nas.objekte).toHaveLength(13);
      expect(anfragen).toHaveLength(6);
      expect(anfragen[1]!.replace(' resultType="hits"', '')).toBe(anfragen[0]);
    });

    it.each([['mehr Objekte hat', (richtig: string) => String(Number(richtig) + 1)], ['auch dann keine Zahl nennt', () => 'unknown']])(
      'gibt es keinen Plan, falls er %s', async (_fall, zahl) => {
        await expect(ladeUmgebung(LAENDER.HE, ORT, 200, ohneGesamtzahl(zahl).hole)).rejects.toThrow(/nicht vollständig/);
      });

    it('gibt es keinen Plan, falls die Antwort abgebrochen ist', async () => {
      const { hole } = ohneGesamtzahl((richtig) => richtig);
      const abgebrochen: Hole = async (url, anfrage) => {
        const xml = await (await hole(url, anfrage)).text();
        return new Response(anfrage.body.includes('hits') ? xml : xml.slice(0, -40));
      };
      await expect(ladeUmgebung(LAENDER.HE, ORT, 200, abgebrochen)).rejects.toThrow(/nicht vollständig/);
    });
  });

  it('versucht es nach einer Störung noch einmal', async () => {
    const { anfragen, hole } = dienst(BESTAND, (n) => n === 1 ? new Response('', { status: 503 }) : undefined);
    await expect(ladeUmgebung(LAENDER.NW, ORT, 200, hole)).resolves.toBeDefined();
    expect(anfragen).toHaveLength(4);
  });
});
