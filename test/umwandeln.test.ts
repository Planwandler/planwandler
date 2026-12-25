import { describe, expect, it } from 'vitest';
import { NasLeser } from '../src/nas/leser.ts';
import { ebenenVon } from '../src/plan/auswahl.ts';
import { umwandler, wandleUm, type Einstellungen } from '../src/umwandeln.ts';
import { erstelleSchutzliste, OHNE_FUNDE, zaehleFunde } from './hilfe/datenschutz.ts';
import { eckpunkte, leseAbschnitt } from './hilfe/dxf.ts';
import { auszug, flaeche, flurstueck, gebaeude, hausnummer, koordinatenangabe, linie, objekt, strasse, text } from './hilfe/nas.ts';

const lies = (...objekte: string[]) => {
  const leser = new NasLeser();
  leser.schreibe(auszug(...objekte));
  return leser.beende();
};
const NAS = lies(koordinatenangabe('urn:adv:crs:ETRS89_UTM32'), flurstueck('F1', '12'), gebaeude('G1', 'H1'),
  strasse('S1', 'Größe Straße'), hausnummer('H1', '7'), text('T1', { art: 'HNR', ziel: 'H1' }), text('T2', { art: 'ZAE_NEN', ziel: 'F1' }));
const elemente = (dxf: string) => leseAbschnitt(dxf, 'ENTITIES');

describe('wandleUm', () => {
  it('liefert Plan, DXF und Zusammenfassung', () => {
    const { plan, dxf, zusammenfassung } = wandleUm(NAS, { massstab: 500 });
    expect(plan.linien.length).toBeGreaterThan(0);
    expect([...eckpunkte(elemente(dxf), 'GRENZE')]).toContain('10.000 10.000');
    expect(zusammenfassung).toContain('Maßstab: 1:500');
    expect(zusammenfassung).toContain('Koordinatensystem: ETRS89_UTM32');
  });

  it('füllt nur auf Wunsch', () => {
    const fuellungen = (fuellung?: boolean) => elemente(wandleUm(NAS, { massstab: 500, fuellung }).dxf).filter((e) => e.typ === 'HATCH').length;
    expect([fuellungen(), fuellungen(true)]).toEqual([0, 1]);
  });

  it('verschiebt den Nullpunkt nur auf Wunsch und nennt den Versatz', () => {
    const mitVersatz = (nullpunkt?: boolean) =>
      wandleUm(NAS, { massstab: 500, nullpunkt }).zusammenfassung.some((zeile) => zeile.startsWith('Nullpunkt verschoben'));
    expect([mitVersatz(), mitVersatz(true)]).toEqual([false, true]);
  });

  it('lässt sich mit anderen Einstellungen wiederholen, ohne die gelesenen Daten zu verändern', () => {
    const erste = wandleUm(NAS, { massstab: 500 }).dxf;
    wandleUm(NAS, { massstab: 1000, fuellung: true, nullpunkt: true });
    expect(wandleUm(NAS, { massstab: 500 }).dxf).toBe(erste);
  });

  it('lässt ausgeblendete Ebenen in Plan und DXF weg, nennt sie aber weiter als vorhanden', () => {
    const { plan, dxf, ebenen, zusammenfassung } = wandleUm(NAS, { massstab: 500, ausgeblendet: ['HAUSNUMMER'] });
    const alles = wandleUm(NAS, { massstab: 500 });
    expect(alles.dxf).toContain('HAUSNUMMER');
    expect(plan.texte.some(({ ebene }) => ebene === 'HAUSNUMMER')).toBe(false);
    expect(dxf).not.toContain('HAUSNUMMER');
    expect(ebenen).toEqual(alles.ebenen);
    expect(ebenen).toContain('HAUSNUMMER');
    // Beschreibt die Datei, nicht die Auswahl.
    expect(zusammenfassung).toEqual(alles.zusammenfassung);
  });

  it('behält Nullpunkt und Ausdehnung, egal was ausgeblendet ist', () => {
    const umring = flaeche(linie('-250 -250 50 -250 50 50 -250 50 -250 -250'));
    const nas = lies(gebaeude('G1'), objekt('AX_Flurstueck', 'F1', `<position>${umring}</position>`));
    const alles = wandleUm(nas, { massstab: 500, nullpunkt: true });
    const ohne = wandleUm(nas, { massstab: 500, nullpunkt: true, ausgeblendet: ['GRENZE'] });
    expect(alles.versatz).toEqual({ x: -300, y: -300 });
    expect(ohne.versatz).toEqual(alles.versatz);
    expect(ohne.ausdehnung).toEqual(alles.ausdehnung);
    expect(ohne.dxf).toContain('Nullpunkt = Ost -300 m');
  });

  it('nennt ohne verschobenen Nullpunkt keinen Versatz und die amtliche Ausdehnung', () => {
    const { versatz, ausdehnung } = wandleUm(NAS, { massstab: 500 });
    expect(versatz).toBeUndefined();
    expect(ausdehnung).toMatchObject({ minX: 0, minY: 0 });
  });

  it.each([false, true])('kommt ohne sichtbare Linien aus, Nullpunkt verschoben: %s', (nullpunkt) => {
    const alles = wandleUm(NAS, { massstab: 500, nullpunkt });
    const { plan, dxf, ausdehnung } = wandleUm(NAS, { massstab: 500, nullpunkt, ausgeblendet: ['GRENZE', 'GEBAEUDE'] });
    expect(alles.plan.linien.length).toBeGreaterThan(0);
    expect(plan.linien).toEqual([]);
    expect(elemente(dxf).map(({ typ }) => typ)).toContain('TEXT');
    expect(ausdehnung).toEqual(alles.ausdehnung);
    expect(dxf).not.toMatch(/Infinity|NaN/);
  });

  describe('mit Ausschnitt', () => {
    const quadrat = (x: number) => `<position>${flaeche(linie(`${x} 1000 ${x + 40} 1000 ${x + 40} 1040 ${x} 1040 ${x} 1000`))}</position>`;
    const nas = lies(objekt('AX_Flurstueck', 'F1', quadrat(1000)), objekt('AX_Flurstueck', 'F2', quadrat(1040)), objekt('AX_Gebaeude', 'G1', quadrat(1000)));
    /** Amtliche Koordinaten, berührt nur das zweite Flurstück. */
    const ausschnitt = { minX: 1060, minY: 1010, maxX: 1070, maxY: 1015 };
    const nur = (angaben = {}) => wandleUm(nas, { massstab: 500, ausschnitt, ...angaben });
    const kopf = (dxf: string, name: string) => dxf.split('$' + name)[1]!.split('\r\n').slice(1, 5);

    it('speichert nur, was zum Ausschnitt gehört, und beschreibt weiter die ganze Datei', () => {
      const alles = wandleUm(nas, { massstab: 500 });
      const { plan, dxf, ebenen, ausdehnung, zusammenfassung } = nur();
      expect(plan.linien).toEqual([alles.plan.linien[1]]);
      expect([...eckpunkte(elemente(dxf), 'GRENZE')].sort()).toEqual(['1040.000 1000.000', '1040.000 1040.000', '1080.000 1000.000', '1080.000 1040.000']);
      expect({ ebenen, ausdehnung, zusammenfassung }).toEqual({ ebenen: alles.ebenen, ausdehnung: alles.ausdehnung, zusammenfassung: alles.zusammenfassung });
    });

    it('liefert den übrigen Plan nur mit Ausschnitt mit, ohne ausgeblendete Ebenen und ohne die Notiz', () => {
      expect(wandleUm(nas, { massstab: 500 }).umgebung).toBeUndefined();
      const { umgebung } = nur({ ausgeblendet: ['GEBAEUDE'], nullpunkt: true });
      expect(umgebung!.linien.map(({ ebene }) => ebene)).toEqual(['GRENZE', 'GRENZE']);
      expect(umgebung!.texte).toEqual([]);
    });

    it('trifft bei verschobenem Nullpunkt dieselbe Stelle und behält den Versatz des ganzen Plans', () => {
      const verschoben = nur({ nullpunkt: true });
      expect(verschoben.versatz).toEqual({ x: 1000, y: 1000 });
      expect([...eckpunkte(elemente(verschoben.dxf), 'GRENZE')].sort()).toEqual(['40.000 0.000', '40.000 40.000', '80.000 0.000', '80.000 40.000']);
    });

    it('rückt die Notiz zum Nullpunkt unter den Ausschnitt, in die Startansicht', () => {
      const { plan, dxf } = nur({ nullpunkt: true });
      const notiz = plan.texte.find(({ ebene }) => ebene === 'NULLPUNKT')!;
      expect(notiz.inhalt).toBe('Nullpunkt = Ost 1000 m, Nord 1000 m');
      expect(notiz.x).toBe(60);
      expect(notiz.y).toBeLessThan(10 - notiz.hoehe);
      expect(Number(kopf(dxf, 'EXTMIN')[3])).toBeLessThanOrEqual(notiz.y);
    });

    it('öffnet die DXF mit Blick auf den Ausschnitt statt auf alles, was hinausragt', () => {
      const { dxf } = nur();
      expect(kopf(dxf, 'EXTMIN')).toEqual(['10', '1060', '20', '1010']);
      expect(kopf(dxf, 'EXTMAX')).toEqual(['10', '1070', '20', '1015']);
    });

    it('nimmt Nummern auch dann mit, wenn die Grenzen ausgeblendet sind', () => {
      const mitNummer = lies(flurstueck('F1', '12'), text('T1', { art: 'ZAE_NEN', ziel: 'F1' }));
      const { plan } = wandleUm(mitNummer, { massstab: 500, ausschnitt: { minX: -1, minY: -1, maxX: 1, maxY: 1 }, ausgeblendet: ['GRENZE'] });
      expect(plan.texte.map(({ inhalt }) => inhalt)).toEqual(['12']);
    });

    it('nimmt statt eines Rechtecks auch ein Flurstück und zeigt es in der Startansicht', () => {
      const { plan, umgebung, dxf } = nur({ ausschnitt: { flurstueck: 'F2' }, nullpunkt: true });
      expect(plan.linien.map(({ gruppe }) => gruppe)).toEqual(['F2']);
      expect(umgebung!.linien).toHaveLength(3);
      expect(plan.texte.map(({ ebene, x }) => [ebene, x])).toEqual([['NULLPUNKT', 40]]);
      expect(kopf(dxf, 'EXTMAX')).toEqual(['10', '80', '20', '40']);
    });

    it('nennt alle Flurstücke zum Anklicken, auch bei ausgeblendeten Grenzen', () => {
      expect(nur({ ausgeblendet: ['GRENZE'] }).flurstuecke.map(({ gruppe }) => gruppe)).toEqual(['F1', 'F2']);
    });

    it.each([false, true])('scheitert nicht an einem leeren Ausschnitt, Nullpunkt verschoben: %s', (nullpunkt) => {
      const { plan, dxf } = nur({ nullpunkt, ausschnitt: { minX: 5000, minY: 5000, maxX: 5010, maxY: 5010 } });
      expect(ebenenVon(plan)).toEqual(nullpunkt ? ['NULLPUNKT'] : []);
      expect(dxf).not.toMatch(/Infinity|NaN/);
    });
  });

  it('meldet weiterhin, wenn schon die Datei keine Linien enthält', () => {
    const leer = lies(strasse('S1', 'Weg'));
    expect(() => wandleUm(leer, { massstab: 500, nullpunkt: true })).toThrow(/keine Linien.*Bitte das Amt/);
  });

  it('schreibt nur ASCII, damit die Datei überall gleich gespeichert wird', () => {
    expect(/[^\x00-\x7f]/.test(wandleUm(NAS, { massstab: 500, nullpunkt: true }).dxf)).toBe(false);
  });

  it('hält Eigentümerdaten aus Plan, DXF und Zusammenfassung heraus', () => {
    const xml = auszug(flurstueck('F1', '12'), text('T1', { art: 'ZAE_NEN', ziel: 'F1' }), text('T2', { art: 'Strasse', ziel: 'FEHLT' }),
      objekt('AX_Person', 'PERSON1', '<nachnameOderFirma>Xanderquist</nachnameOderFirma>'));
    const leser = new NasLeser();
    leser.schreibe(xml);
    const nas = leser.beende();
    const { plan, zusammenfassung } = wandleUm(nas, { massstab: 500, nullpunkt: true, fuellung: true });
    const liste = erstelleSchutzliste([xml], new Set(nas.objekte.map((o) => o.typ)));
    expect(liste.kennungen.size).toBe(1);
    expect(zaehleFunde(liste, nas.objekte, plan, zusammenfassung)).toEqual(OHNE_FUNDE);
  });
});

describe('umwandler', () => {
  const ausschnitt = { minX: 0, minY: 0, maxX: 5, maxY: 5 };

  it('liefert in jeder Reihenfolge dasselbe wie eine einzelne Umwandlung', () => {
    const wandle = umwandler(NAS);
    const folge: Einstellungen[] = [
      { massstab: 500 }, { massstab: 500, ausschnitt: { flurstueck: 'F1' } }, { massstab: 500, nullpunkt: true, ausschnitt },
      { massstab: 500, ausgeblendet: ['GRENZE'] }, { massstab: 1000 }, { massstab: 1000, fuellung: true, ausschnitt }, { massstab: 500 },
    ];
    for (const einstellungen of folge) expect(wandle(einstellungen)).toEqual(wandleUm(NAS, einstellungen));
  });

  it('baut den Plan für einen anderen Ausschnitt nicht neu auf, für einen anderen Maßstab schon', () => {
    const wandle = umwandler(NAS);
    const grenze = (einstellungen: Einstellungen) => wandle(einstellungen).flurstuecke[0];
    const erste = grenze({ massstab: 500 });
    expect(grenze({ massstab: 500, ausschnitt, ausgeblendet: ['HAUSNUMMER'] })).toBe(erste);
    expect(grenze({ massstab: 1000 })).not.toBe(erste);
  });
});
