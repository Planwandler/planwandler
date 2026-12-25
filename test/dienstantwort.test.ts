import { describe, expect, it } from 'vitest';
import { NasLeser } from '../src/nas/leser.ts';
import { DIENSTFEHLER, dienstantwort, flurstueck, objekt, text } from './hilfe/nas.ts';

const lies = (xml: string) => {
  const leser = new NasLeser();
  leser.schreibe(xml);
  return leser.beende();
};
const gerade = (punkte: string): string => `<gml:LineString><gml:posList>${punkte}</gml:posList></gml:LineString>`;
const ecken = (...punkte: [number, number][]) => punkte.map(([x, y]) => ({ x, y, bulge: 0 }));

describe('Antwort eines Landesdienstes', () => {
  it('liest die Objekte aus allen Sammlungen', () => {
    const { objekte } = lies(dienstantwort([[flurstueck('F1', '12'), flurstueck('F2', '13')], [], [text('T1', { art: 'ZAE_NEN', ziel: 'F1' })]]));
    expect(objekte.map(({ id }) => id)).toEqual(['F1', 'F2', 'T1']);
  });

  it.each([
    ['urn:ogc:def:crs:EPSG::25832', 'ETRS89_UTM32'], ['urn:ogc:def:crs:EPSG::25833', 'ETRS89_UTM33'], ['urn:adv:crs:ETRS89_UTM33', 'ETRS89_UTM33'],
  ])('erkennt das Koordinatensystem %s', (system, name) => {
    expect(lies(dienstantwort([[flurstueck('F1', '12')]], { system }))).toMatchObject({ koordinatensystem: name, hinweise: [] });
  });

  it('liest gerade Linien in der Kurzform, einzeln und als Teil einer Folge', () => {
    const { objekte } = lies(dienstantwort([[
      objekt('AP_LPO', 'L1', `<position><gml:MultiCurve><gml:curveMember>${gerade('0 0 5 5')}</gml:curveMember><gml:curveMember>${gerade('7 7 8 8')}</gml:curveMember></gml:MultiCurve></position>`),
      objekt('AP_LTO', 'L2', `<position>${gerade('1 1 2 2 3 1')}</position>`),
      objekt('AP_LTO', 'L3', `<position><gml:CompositeCurve><gml:curveMember>${gerade('0 0 1 0')}</gml:curveMember><gml:curveMember>${gerade('1 0 2 0')}</gml:curveMember></gml:CompositeCurve></position>`),
    ]]));
    expect(objekte.map(({ linien }) => linien)).toEqual([
      [ecken([0, 0], [5, 5]), ecken([7, 7], [8, 8])], [ecken([1, 1], [2, 2], [3, 1])], [ecken([0, 0], [1, 0], [2, 0])],
    ]);
  });

  it('liest Flächen in der Kurzform, auch mit Loch', () => {
    const ring = (punkte: string): string => `<gml:LinearRing><gml:posList>${punkte}</gml:posList></gml:LinearRing>`;
    const { objekte: [flaeche] } = lies(dienstantwort([[objekt('AX_Gebaeude', 'G1', '<position><gml:Polygon>' +
      `<gml:exterior>${ring('0 0 9 0 9 9 0 0')}</gml:exterior><gml:interior>${ring('4 1 8 1 8 5 4 1')}</gml:interior></gml:Polygon></position>`)]]));
    expect(flaeche!.flaechen).toEqual([{ aussen: ecken([0, 0], [9, 0], [9, 9]), innen: [ecken([4, 1], [8, 1], [8, 5])] }]);
  });

  it('lehnt andere Formate auch hier ab', () => {
    expect(() => lies(dienstantwort([[flurstueck('F1', '12')]]).replace('gid/7.1', 'gid/6.0'))).toThrow(/Format 6\.0/);
  });

  it('erkennt eine Fehlermeldung des Dienstes, auch mitten in der Antwort', () => {
    expect(() => lies(DIENSTFEHLER)).toThrow(/Dienst.*Fehlermeldung/);
    expect(() => lies(dienstantwort([[DIENSTFEHLER.replace(/<\?.*?\?>/, '')]]))).toThrow(/Dienst.*Fehlermeldung/);
  });
});
