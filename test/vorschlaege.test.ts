import { describe, expect, it, vi } from 'vitest';
import { LAENDER } from '../web/laender.ts';
import type { Hole } from '../web/landesdienst.ts';
import { richteVorschlaegeEin } from '../web/vorschlaege.ts';
import { DIENSTFEHLER, dienstantwort, objekt } from './hilfe/nas.ts';

const ORTE = ['Astadt', 'Bdorf', 'Bad Mühlen', 'Cestadt'];
const kennzeichen = (ort: string): string => `<land>05</land><regierungsbezirk>1</regierungsbezirk><kreis>11</kreis><gemeinde>00${ORTE.indexOf(ort)}</gemeinde>`;
const VERZEICHNIS: [string, string][] = [
  ['Hauptstr.', 'Bdorf'], ['Hauptstraße', 'Astadt'], ['Hauptstraße', 'Astadt'], ['Hauptstr. Sü', 'Astadt'], ['Hauptweg', 'Cestadt'],
  ['Hausener Weg', 'Astadt'], ['Hausener Weg', 'Bdorf'], ['Haus Nord', 'Astadt'], ['Hauswiese', 'Astadt'], ['Hauberg', 'Astadt'], ['Haubach', 'Astadt'],
  ['Hautal', 'Astadt'], ['Hau', 'Cestadt'], ['Hauallee', 'Astadt'], ['Straße des 17. Juni', 'Astadt'], ['Mühlenweg', 'Bad Mühlen'], ['Karl-Marx-Straße', 'Cestadt'], ['Astadter Straße', 'Bdorf'],
];

/** Antwortet wie der Dienst: ohne Rücksicht auf Großschreibung, `*` steht für beliebigen Text, `?` für ein Zeichen. */
function dienst(stoerung?: () => Response | undefined, hoechstens = Infinity) {
  const anfragen: string[] = [];
  const holeNas: Hole = async (_url, { body }) => {
    const muster = /<fes:Literal>(.*?)<\/fes:Literal>/.exec(body)?.[1];
    anfragen.push(muster ?? 'Orte');
    const gestoert = stoerung?.();
    if (gestoert) return gestoert;
    if (!muster) {
      return new Response(dienstantwort([ORTE.map((ort, i) => objekt('AX_Gemeinde', `G${i}`,
        `<bezeichnung>${ort}</bezeichnung><gemeindekennzeichen><AX_Gemeindekennzeichen>${kennzeichen(ort)}</AX_Gemeindekennzeichen></gemeindekennzeichen>`))]));
    }
    const passt = new RegExp(`^${muster.replaceAll('.', '\\.').replaceAll('*', '.*').replaceAll('?', '.')}$`, 'i');
    const treffer = VERZEICHNIS.filter(([name]) => passt.test(name)).map(([name, ort], i) => objekt('AX_LagebezeichnungKatalogeintrag', `S${i}`,
      `<bezeichnung>${name}</bezeichnung><schluessel><AX_VerschluesselteLagebezeichnung>${kennzeichen(ort)}<lage>0000${i}</lage></AX_VerschluesselteLagebezeichnung></schluessel>`));
    return new Response(dienstantwort([treffer.slice(0, hoechstens)], { fehlend: Math.max(0, treffer.length - hoechstens) }));
  };
  const haeuser: string[] = [];
  const holeAdressen = async (adresse: string): Promise<Response> => {
    haeuser.push(adresse);
    const { searchParams } = new URL(adresse);
    const features = searchParams.get('hnr') === '7' && /^Haupt/.test(searchParams.get('str')!)
      ? [{ geometry: { coordinates: [1, 2] }, properties: { str: 'Hauptstraße', hnr: '7', adz: '', gmd: 'Astadt' } }] : [];
    return Response.json({ features });
  };
  return { anfragen, haeuser, ...richteVorschlaegeEin(LAENDER.NW, holeAdressen, holeNas) };
}
const texte = async (eingabe: string): Promise<string[]> => (await dienst().schlageVor(eingabe)).map(({ text }) => text);

describe('Vorschläge für Straßen', () => {
  it.each(['Hauptstr', 'hauptstra', 'Hauptstraße', 'HAUPTSTR.', 'Haupt Str'])('nennt zu „%s“ die Orte, jeden einmal', async (eingabe) => {
    expect(await texte(eingabe)).toEqual(['Hauptstraße, Astadt', 'Hauptstr., Bdorf', 'Hauptstr. Sü, Astadt']);
  });

  it('nennt bei vielen verschiedenen Straßen erst die Namen, die häufigsten oben', async () => {
    const vorschlaege = await dienst().schlageVor('hau');
    expect(vorschlaege.slice(0, 2)).toMatchObject([{ text: 'Hausener Weg', angabe: 'in 2 Orten' }, { text: 'Hauptstraße', angabe: 'in 2 Orten' }].sort((a, b) => a.text.localeCompare(b.text, 'de')));
    expect(vorschlaege.map(({ text }) => text)).toContain('Hauptweg, Cestadt');
  });

  it('lässt sich von einer seltenen kurzen Straße nicht ablenken, zeigt sie mit Leerzeichen dahinter aber zuerst', async () => {
    expect((await texte('Hau'))[0]).not.toMatch(/^Hau,/);
    expect((await texte('Hau '))[0]).toBe('Hau, Cestadt');
  });

  it('schreibt nach der Wahl eines Namens weiter und sucht dann die Orte', async () => {
    const [erster] = await dienst().schlageVor('hau');
    expect(erster!.eingabe).toEqual({ text: 'Hauptstraße ', schreibmarke: 12, weiter: true });
  });

  it('setzt die Schreibmarke nach der Wahl eines Ortes an die Stelle der Hausnummer', async () => {
    const [erster] = await dienst().schlageVor('Hauptstr');
    expect(erster!.eingabe).toEqual({ text: 'Hauptstraße , Astadt', schreibmarke: 12, weiter: false });
  });

  it.each(['Hauptstraße, b', 'Hauptstr bd', 'Bdorf, Hauptstr'])('grenzt mit dem Ort ein: %s', async (eingabe) => {
    expect(await texte(eingabe)).toEqual(['Hauptstr., Bdorf']);
  });

  it('versteht umschriebene Umlaute, fehlende Bindestriche und Zahlen im Namen', async () => {
    expect(await texte('muehlenw')).toEqual(['Mühlenweg, Bad Mühlen']);
    expect(await texte('karl marx str')).toEqual(['Karl-Marx-Straße, Cestadt']);
    expect(await texte('Straße des 17')).toEqual(['Straße des 17. Juni, Astadt']);
  });

  it('fragt erst ab drei Buchstaben', async () => {
    const { anfragen, haeuser, schlageVor } = dienst();
    for (const eingabe of ['', 'H', 'Ha', 'H, A', '**', '7']) expect(await schlageVor(eingabe)).toEqual([]);
    expect([...anfragen, ...haeuser]).toEqual([]);
  });

  it('holt die Ortsnamen nur einmal und fragt nicht nach, solange die Antwort alles enthält', async () => {
    const { anfragen, schlageVor } = dienst();
    for (const eingabe of ['Hau', 'Haup', 'Haupt', 'Hauptw', 'Hau']) await schlageVor(eingabe);
    expect(anfragen).toEqual(expect.arrayContaining(['Orte', 'Hau*']));
    expect(anfragen).toHaveLength(2);
  });

  it('holt die Ortsnamen auf Wunsch vorab und nach einer Störung noch einmal', async () => {
    let gestoert = true;
    const { anfragen, schlageVor, bereiteVor } = dienst(() => gestoert ? new Response('', { status: 500 }) : undefined);
    bereiteVor();
    await vi.waitFor(() => expect(anfragen).toEqual(['Orte', 'Orte']));
    await new Promise((fertig) => setTimeout(fertig));
    gestoert = false;
    bereiteVor();
    expect(await schlageVor('Hauptstr')).toHaveLength(3);
    expect(anfragen).toHaveLength(4);
  });

  it('fragt bei einer gekürzten Antwort weiter und nennt dann keine Anzahl', async () => {
    const { anfragen, schlageVor } = dienst(undefined, 9);
    expect((await schlageVor('Hau')).every(({ angabe }) => !angabe)).toBe(true);
    await schlageVor('Haup');
    expect(anfragen).toContain('Haup*');
  });

  it('schickt Sonderzeichen nicht ungeprüft an den Dienst', async () => {
    const { anfragen, schlageVor } = dienst();
    await schlageVor('Hau<x>&*?!');
    expect(anfragen.join()).not.toMatch(/<|&(?!\w+;)|!|\?/);
  });

  it('schlägt bei einer Störung nichts vor', async () => {
    expect(await dienst(() => new Response(DIENSTFEHLER)).schlageVor('Hauptstr')).toEqual([]);
    expect(await dienst(() => new Response('', { status: 500 })).schlageVor('Hauptstr')).toEqual([]);
  });
});

describe('Vorschläge für Häuser', () => {
  it('kommen, sobald die Hausnummer dasteht', async () => {
    const { anfragen, schlageVor } = dienst();
    expect(await schlageVor('Hauptstr. 7')).toMatchObject([{ text: 'Hauptstraße 7, Astadt', adresse: { hausnummer: '7' } }]);
    expect(await schlageVor('Hauptstraße 7, Astadt')).toHaveLength(1);
    expect(anfragen).toEqual([]);
  });
});
