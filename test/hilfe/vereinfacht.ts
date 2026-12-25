/** Bausteine für kleine, selbst geschriebene Beispiele im vereinfachten Schema. */
const RAUM = 'http://repository.gdi-de.org/schemas/adv/produkt/alkis-vereinfacht/2.0';

export const ring = (posList: string): string => `<gml:LinearRing><gml:posList>${posList}</gml:posList></gml:LinearRing>`;

export const rechteck = (x1: number, y1: number, x2: number, y2: number): string =>
  `<gml:Polygon srsName="urn:ogc:def:crs:EPSG::25832"><gml:exterior>${ring(`${x1} ${y1} ${x2} ${y1} ${x2} ${y2} ${x1} ${y2} ${x1} ${y1}`)}</gml:exterior></gml:Polygon>`;

/** Ein Objekt mit beliebigen Feldern. `geometrie` ist fertiges GML. */
export const einfach = (typ: string, oid: string, geometrie: string, felder: Record<string, string> = {}, feldname = 'geometrie'): string =>
  `<ave:${typ} gml:id="${typ}.${oid}"><ave:${feldname}>${geometrie}</ave:${feldname}><ave:oid>${oid}</ave:oid>` +
  `${Object.entries(felder).map(([name, wert]) => `<ave:${name}>${wert}</ave:${name}>`).join('')}</ave:${typ}>`;

/** Antwort eines Landesdienstes. */
export const einfacheAntwort = (objekte: string[], { fehlend = 0 } = {}): string =>
  `<?xml version="1.0"?><wfs:FeatureCollection xmlns:wfs="http://www.opengis.net/wfs/2.0" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:ave="${RAUM}" ` +
  `numberMatched="${objekte.length + fehlend}" numberReturned="${objekte.length}">${objekte.map((inhalt) => `<wfs:member>${inhalt}</wfs:member>`).join('')}</wfs:FeatureCollection>`;
