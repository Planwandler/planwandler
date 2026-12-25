/** Abgleich mit den amtlichen Testdaten. Sie liegen nur lokal und werden nicht verteilt. */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { schreibeDxf } from '../src/dxf/schreiber.ts';
import { erstellePlan } from '../src/plan/aufloesen.ts';
import { abstandZurKante } from '../src/plan/geschosse.ts';
import { eckpunkte, leseAbschnitt, wert, werte, type DxfElement } from './hilfe/dxf.ts';
import { liesDatei, SH, SH_DXF, SN } from './hilfe/testdaten.ts';

/** Vergleicht Inhalt und Größe (das Amt schreibt „HsNr.5“ ohne Leerzeichen); die Lage darf höchstens zwei Texthöhen abweichen. */
function vergleicheTexte(eigene: DxfElement[], ebene: string, amtlich: DxfElement[], amtlicheEbene: string) {
  const a = eigene
    .filter((e) => e.typ === 'TEXT' && wert(e, 8) === ebene)
    .map((e) => ({ inhalt: wert(e, 1)!, hoehe: Number(wert(e, 40)), x: Number(wert(e, 11)), y: Number(wert(e, 21)) }));
  const b = amtlich
    .filter((e) => e.typ === 'MTEXT' && wert(e, 8) === amtlicheEbene)
    .map((e) => ({
      inhalt: wert(e, 1)!.replace(/\\f[^;]*;|\\L|[{}]/g, '').replace(/^HsNr\./, 'HsNr. '), hoehe: Number(wert(e, 40)),
      x: Number(wert(e, 10)), y: Number(wert(e, 20)),
    }));
  const ohnePartner = (von: typeof a, bei: typeof a) => von.filter((t) =>
    !bei.some((p) => p.inhalt === t.inhalt && p.hoehe === t.hoehe && Math.hypot(p.x - t.x, p.y - t.y) < 2 * t.hoehe));
  return { anzahl: a.length, nurEigene: ohnePartner(a, b), nurAmtlich: ohnePartner(b, a) };
}
const anzahl = (objekte: { typ: string }[], typ: string) => objekte.filter((o) => o.typ === typ).length;

describe.skipIf(!existsSync(SN))('Sachsen', () => {
  it('enthält alle Flurstücke und Gebäude', { timeout: 60_000 }, async () => {
    const { objekte, koordinatensystem, hinweise } = await liesDatei(SN);
    expect([koordinatensystem, hinweise]).toEqual(['ETRS89_UTM33', []]);
    expect(anzahl(objekte, 'AX_Flurstueck')).toBe(263);
    expect(anzahl(objekte, 'AX_Gebaeude')).toBe(161);
    expect(objekte.filter((o) => ['AX_Flurstueck', 'AX_Gebaeude'].includes(o.typ)).every((o) => o.flaechen.length > 0)).toBe(true);
    const plan = erstellePlan(objekte, { massstab: 500 });
    // Ein Gewässer trägt den Platzhalter „ohne Lage“.
    expect(plan.hinweise).toEqual(['1 Beschriftung ohne Namen in der Datei weggelassen']);
    expect(plan.linien.filter((l) => l.ebene === 'ZUORDNUNGSPFEIL')).toHaveLength(36);
    expect(plan.texte.filter((t) => t.ebene === 'HAUSNUMMER')).toHaveLength(139);
    expect(plan.kreise).toHaveLength(1449);
  });
});

describe.skipIf(!existsSync(SH) || !existsSync(SH_DXF))('Schleswig-Holstein', () => {
  it('stimmt mit den Eckpunkten des amtlichen DXF überein', { timeout: 60_000 }, async () => {
    const { objekte, koordinatensystem, hinweise } = await liesDatei(SH);
    // 4 Masten, 5 Durchlässe, 35 Wege und 3 Knicks. Auch das Amt zeichnet sie nicht.
    expect([koordinatensystem, hinweise]).toEqual(['ETRS89_UTM32', ['47 Objekte aus dem gröberen Landschaftsmodell (Basis-DLM) weggelassen']]);
    expect(anzahl(objekte, 'AX_Flurstueck')).toBe(729);
    expect(anzahl(objekte, 'AX_Gebaeude')).toBe(1089);
    const eigene = leseAbschnitt(schreibeDxf(erstellePlan(objekte, { massstab: 500 })), 'ENTITIES');
    const amtlich = leseAbschnitt(readFileSync(SH_DXF, 'latin1'), 'ENTITIES');
    expect(eckpunkte(eigene, 'GRENZE')).toEqual(eckpunkte(amtlich, 'Flurstueck_Umring'));
    expect(eckpunkte(eigene, 'GEBAEUDE')).toEqual(eckpunkte(amtlich, 'Gebaeude_Umring'));

    const nummern = vergleicheTexte(eigene, 'FLURSTUECKSNUMMER', amtlich, 'Flurstuecksnummer');
    expect(nummern).toEqual({ anzahl: 1398, nurEigene: [], nurAmtlich: [] });
    const hausnummern = vergleicheTexte(eigene, 'HAUSNUMMER', amtlich, 'GebaeudeHausnummer');
    expect(hausnummern).toEqual({ anzahl: 758, nurEigene: [], nurAmtlich: [] });

    // Gebogene Straßennamen zerlegt das Amt in Buchstaben, bei uns bleiben die 6 Namen zusammen.
    const strassen = vergleicheTexte(eigene, 'STRASSENNAME', amtlich, 'LagebezeichnungStrasseWeg');
    expect(strassen.anzahl).toBe(49);
    expect(strassen.nurEigene).toHaveLength(6);
    expect(strassen.nurAmtlich.filter((t) => !/^(.|\\U\+....)$/.test(t.inhalt))).toEqual([]);
    expect(vergleicheTexte(eigene, 'GEWAESSERNAME', amtlich, 'LagebezeichnungGewaesser'))
      .toEqual({ anzahl: 8, nurEigene: [], nurAmtlich: [] });
    const bahn = vergleicheTexte(eigene, 'LAGENAME', amtlich, 'LagebezeichnungPlatzBahnverkehr');
    const gewanne = vergleicheTexte(eigene, 'LAGENAME', amtlich, 'LagebezeichnungGewanne');
    expect([bahn.anzahl, bahn.nurAmtlich, gewanne.nurAmtlich]).toEqual([39, [], []]);

    // Straßen, Wege und Plätze lässt das Amt weiß, gefüllt sind dort nur die 4 Bahnflächen.
    const gefuellt = leseAbschnitt(schreibeDxf(erstellePlan(objekte, { massstab: 500, fuellung: true })), 'ENTITIES');
    const schraffuren = (elemente: DxfElement[], ebenen: string[]) =>
      ebenen.map((ebene) => elemente.filter((e) => e.typ === 'HATCH' && wert(e, 8) === ebene).length);
    expect(schraffuren(gefuellt, ['FUELLUNG_GEBAEUDE', 'FUELLUNG_SIEDLUNG', 'FUELLUNG_VEGETATION', 'FUELLUNG_GEWAESSER']))
      .toEqual(schraffuren(amtlich, ['Gebaeude_Fuellung', 'NutzungSiedlung_Fuellung', 'NutzungVegetation_Fuellung', 'NutzungGewaesser_Fuellung']));

    const lagen = (elemente: DxfElement[], typ: string, ebene: string) => new Set(elemente
      .filter((e) => e.typ === typ && wert(e, 8) === ebene)
      .map((e) => `${Number(wert(e, 10)).toFixed(3)} ${Number(wert(e, 20)).toFixed(3)}`));
    expect(lagen(eigene, 'CIRCLE', 'GRENZPUNKT')).toEqual(lagen(amtlich, 'INSERT', 'Grenzpunkt'));

    const nutzung = ['Gewaesser', 'Siedlung', 'Vegetation', 'Verkehr']
      .flatMap((art) => [...eckpunkte(amtlich, `Nutzung${art}_Umring`)]);
    expect(eckpunkte(eigene, 'NUTZUNG_UMRISS')).toEqual(new Set(nutzung));

    const nurIn = (a: Set<string>, b: Set<string>) => [...a].filter((punkt) => !b.has(punkt));
    const teile = new Set(['GebaeudeBauteil_Umring', 'BesondereGebaeudelinie'].flatMap((e) => [...eckpunkte(amtlich, e)]));
    expect(eckpunkte(eigene, 'GEBAEUDETEIL')).toEqual(teile);
    // Das Amt teilt die Umringe anders auf: Gewässerbauwerke liegen dort beim Verkehr.
    const bauwerke = new Set(['BAUWERK', 'WEG'].flatMap((e) => [...eckpunkte(eigene, e)]));
    const amtlicheBauwerke = new Set(['BauwerkeSiedlung_Umring', 'BauwerkeVerkehr_Umring'].flatMap((e) => [...eckpunkte(amtlich, e)]));
    // Mauern zeichnet das Amt verdickt neben der vermessenen Linie, bei uns bleibt es bei der Linie.
    const mauern = objekte.filter((o) => ['1701', '1702', '1703'].includes(o.felder.bauwerksfunktion ?? '')).flatMap((o) => o.linien);
    const anMauer = (punkt: string) => {
      const [x, y] = punkt.split(' ').map(Number) as [number, number];
      return mauern.some((ecken) => ecken.slice(1).some((b, i) => abstandZurKante({ x, y }, ecken[i]!, b) < 1.2));
    };
    expect(mauern).toHaveLength(14);
    expect(nurIn(amtlicheBauwerke, bauwerke).filter((punkt) => !anMauer(punkt))).toEqual([]);
    // Zusätzlich sind nur Punkte der vermessenen Mauerlinien.
    expect(nurIn(bauwerke, amtlicheBauwerke).filter((punkt) => !anMauer(punkt))).toEqual([]);
    expect(nurIn(eckpunkte(amtlich, 'GrenzeFlur'), eckpunkte(eigene, 'FLURGRENZE'))).toEqual([]);
    expect(nurIn(eckpunkte(amtlich, 'GrenzeGemeinde'), eckpunkte(eigene, 'GEMEINDEGRENZE'))).toEqual([]);

    expect(eigene.filter((e) => e.typ === 'TEXT' && wert(e, 8) === 'GESCHOSSE')).toHaveLength(786);

    // Knickzeichen: Die amtlichen sind für 1:1000 bemessen und müssen in diesem Maßstab an derselben Stelle liegen.
    const grob = erstellePlan(objekte, { massstab: 1000 });
    const knicks = grob.linien.filter((l) => l.ebene === 'WALL');
    const runde = (punkte: [number, number][]) => punkte.map(([x, y]) => [Math.round(x * 100), Math.round(y * 100)] as const)
      .sort(([a, b], [c, d]) => a - c || b - d);
    /** Stellen ohne Gegenstück im Umkreis von einem Zentimeter. */
    const ohneGegenstueck = (a: ReturnType<typeof runde>, b: ReturnType<typeof runde>) =>
      a.filter(([x, y]) => !b.some(([u, v]) => Math.abs(u - x) <= 1 && Math.abs(v - y) <= 1));
    const eigeneZeichen = (geschlossen: boolean) => runde(knicks
      .filter((l) => l.geschlossen === geschlossen && l.ecken.length === 2 && Math.abs(Math.hypot(l.ecken[0]!.x - l.ecken[1]!.x, l.ecken[0]!.y - l.ecken[1]!.y) - (geschlossen ? 1.2 : 2)) < 1e-6)
      .map(({ ecken: [a, b] }) => [(a!.x + b!.x) / 2, (a!.y + b!.y) / 2]));
    const amtlicheZeichen = (name: string) => runde(amtlich
      .filter((e) => e.typ === 'INSERT' && wert(e, 8) === 'Relief_Symbol' && wert(e, 2) === name)
      .map((e) => [Number(wert(e, 10)), Number(wert(e, 20))]));
    for (const [geschlossen, name, anzahl] of [[true, '3601', 1073], [false, '3632', 1026]] as const) {
      const [a, b] = [eigeneZeichen(geschlossen), amtlicheZeichen(name)];
      expect([a.length, b.length]).toEqual([anzahl, anzahl]);
      expect(ohneGegenstueck(a, b)).toEqual([]);
    }

    // Bodenschätzung: gleiche Umrisse, dazu Texte und Zeichen an derselben Stelle.
    const boden = 'BodenschaetzungBewertung';
    const umriss = new Set([...eckpunkte(eigene, 'BEWERTUNG'), ...objekte.filter((o) => o.typ === 'AX_Bodenschaetzung')
      .flatMap((o) => o.flaechen.flatMap((f) => [f.aussen, ...f.innen].flat())).map(({ x, y }) => `${x.toFixed(3)} ${y.toFixed(3)}`)]);
    expect(nurIn(umriss, eckpunkte(eigene, 'BODENSCHAETZUNG')).filter((punkt) => !eckpunkte(eigene, 'BEWERTUNG').has(punkt))).toEqual([]);
    expect(umriss).toEqual(eckpunkte(amtlich, `${boden}_Umring`));
    const zeile = (inhalt: string, x: number, y: number) => `${inhalt} ${x.toFixed(1)} ${y.toFixed(1)}`;
    // Beim Grünland lässt das Amt Boden-, Klima- und Wasserstufe weg. Sein Text hängt an der Oberkante.
    const eigeneZeilen = grob.texte.filter((t) => t.ebene === 'BODENSCHAETZUNG' && t.vertikal === 'basis')
      .map((t) => zeile(t.inhalt.replace(/(I+|-)a\d/, ''), t.x, t.y + t.hoehe)).sort();
    const amtlicheZeilen = amtlich.filter((e) => e.typ === 'MTEXT' && wert(e, 8) === `${boden}_Text`)
      .map((e) => zeile(wert(e, 1)!.replace(/\\f[^;]*;|[{}]/g, ''), Number(wert(e, 10)), Number(wert(e, 20)))).sort();
    expect(eigeneZeilen).toHaveLength(52);
    expect(eigeneZeilen).toEqual(amtlicheZeilen);
    const wertzahlkreise = grob.linien.filter((l) => l.ebene === 'BODENSCHAETZUNG' && l.ecken.length === 2 && l.geschlossen);
    const grablochkreuze = grob.linien.filter((l) => l.ebene === 'BODENSCHAETZUNG' && l.ecken.length === 2 && !l.geschlossen
      && Math.abs(Math.hypot(l.ecken[0]!.x - l.ecken[1]!.x, l.ecken[0]!.y - l.ecken[1]!.y) - 3) < 1e-6);
    const mitten = (linien: typeof wertzahlkreise) =>
      runde(linien.map(({ ecken: [a, b] }) => [(a!.x + b!.x) / 2, (a!.y + b!.y) / 2] as [number, number]));
    const einfuegungen = (name: string) => runde(amtlich.filter((e) => e.typ === 'INSERT' && wert(e, 2) === name)
      .map((e) => [Number(wert(e, 10)), Number(wert(e, 20))]));
    expect([wertzahlkreise.length, grablochkreuze.length]).toEqual([31, 2 * 31]);
    expect(ohneGegenstueck(einfuegungen('3641'), mitten(wertzahlkreise))).toEqual([]);
    expect(ohneGegenstueck(einfuegungen('3703'), mitten(grablochkreuze))).toEqual([]);

    // Symbole: gleiche Einfügestelle und gleiche Drehung wie beim Amt.
    const stelle = (x: number, y: number, grad?: number) =>
      [x.toFixed(2), y.toFixed(2), ...(grad === undefined ? [] : [Math.round((grad + 360) % 360)])].join(' ');
    const amtlicheSymbole = (namen: string[], gedreht: boolean) => amtlich
      .filter((e) => e.typ === 'INSERT' && namen.includes(wert(e, 2)!))
      .map((e) => stelle(Number(wert(e, 10)), Number(wert(e, 20)), gedreht ? Number(wert(e, 50) ?? 0) : undefined)).sort();
    const ersteStrecken = (ebene: string) => eigene.filter((e) => e.typ === 'LWPOLYLINE' && wert(e, 8) === ebene).map((e) => {
      const [x, y] = [werte(e, 10).map(Number), werte(e, 20).map(Number)] as [number[], number[]];
      return { ecken: x.length, x, y, grad: (Math.atan2(y[1]! - y[0]!, x[1]! - x[0]!) * 180) / Math.PI };
    });
    const haken = ersteStrecken('ZUORDNUNGSHAKEN').map(({ x, y, grad }) => stelle(x[0]!, y[0]!, grad - 90)).sort();
    expect(haken).toEqual(amtlicheSymbole(['3010'], true));
    const fliesspfeile = ersteStrecken('FLIESSRICHTUNG').filter(({ ecken }) => ecken === 2)
      .map(({ x, y, grad }) => stelle((x[0]! + x[1]!) / 2, (y[0]! + y[1]!) / 2, grad)).sort();
    expect(fliesspfeile).toEqual(amtlicheSymbole(['3488'], true));
    const parken = eigene.filter((e) => e.typ === 'TEXT' && wert(e, 8) === 'SYMBOL')
      .map((e) => stelle(Number(wert(e, 11)), Number(wert(e, 21)))).sort();
    expect(parken).toEqual(amtlicheSymbole(['3309', '3432'], false));
  });
});
