/** Bausteine für selbst geschriebene Antworten von Diensten mit eigenem Schema. */
import type { Hole } from '../../web/landesdienst.ts';

/** Ein Objekt mit beliebigen Feldern. `geometrie` ist fertiges GML. */
export const flach = (art: string, felder: Record<string, string>, geometrie = '', id = Object.values(felder)[0]): string =>
  `<x:${art} gml:id="${art}.${id}">${Object.entries(felder).map(([name, wert]) => wert ? `<x:${name}>${wert}</x:${name}>` : `<x:${name}/>`).join('')}` +
  `${geometrie && `<x:geom>${geometrie}</x:geom>`}</x:${art}>`;

/** Leere Sammlungen schließt Berlin in Kurzform. */
export const flacheAntwort = (objekte: string[]): string => objekte.length === 0
  ? '<wfs:FeatureCollection xmlns:wfs="http://www.opengis.net/wfs/2.0" numberMatched="0" numberReturned="0"/>' :
  '<wfs:FeatureCollection xmlns:wfs="http://www.opengis.net/wfs/2.0" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:x="x" ' +
  `numberMatched="${objekte.length}" numberReturned="${objekte.length}">${objekte.map((inhalt) => `<wfs:member>${inhalt}</wfs:member>`).join('')}</wfs:FeatureCollection>`;

const SYSTEM = 'srsName="urn:ogc:def:crs:EPSG::25832"';
export const punkt = (x: number, y: number): string => `<gml:Point ${SYSTEM}><gml:pos>${x} ${y}</gml:pos></gml:Point>`;
export const linie = (posList: string): string => `<gml:LineString ${SYSTEM}><gml:posList>${posList}</gml:posList></gml:LineString>`;

/** Ein Dienst, der je Objektart immer dasselbe antwortet und sich merkt, was er gefragt wurde. */
export function flacherDienst(objekte: Record<string, string[]>) {
  const anfragen: { url: string; body: string; art: string }[] = [];
  let laufend = 0;
  const stand = { hoechstens: 0 };
  const hole: Hole = async (url, { body }) => {
    const art = /typeNames="[^":]+:(\w+)"/.exec(body)![1]!;
    anfragen.push({ url, body, art });
    stand.hoechstens = Math.max(stand.hoechstens, ++laufend);
    await new Promise((weiter) => setTimeout(weiter, 1));
    laufend--;
    return new Response(flacheAntwort(objekte[art] ?? []));
  };
  return { anfragen, hole, stand };
}
