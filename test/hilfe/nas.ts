/** Bausteine für kleine, selbst geschriebene NAS-Beispiele. */

export const linie = (posList: string): string =>
  `<gml:curveMember><gml:Curve><gml:segments><gml:LineStringSegment><gml:posList>${posList}</gml:posList></gml:LineStringSegment></gml:segments></gml:Curve></gml:curveMember>`;

export const bogen = (posList: string): string =>
  `<gml:curveMember><gml:Curve><gml:segments><gml:Arc><gml:posList>${posList}</gml:posList></gml:Arc></gml:segments></gml:Curve></gml:curveMember>`;

/** Linienzug aus mehreren Kurven (CompositeCurve). */
export const verbund = (...posLists: string[]): string =>
  `<gml:CompositeCurve>${posLists.map(linie).join('')}</gml:CompositeCurve>`;

export const flaeche = (aussen: string, ...innen: string[]): string =>
  `<gml:Surface><gml:patches><gml:PolygonPatch><gml:exterior><gml:Ring>${aussen}</gml:Ring></gml:exterior>` +
  innen.map((ring) => `<gml:interior><gml:Ring>${ring}</gml:Ring></gml:interior>`).join('') +
  `</gml:PolygonPatch></gml:patches></gml:Surface>`;

export const mehrteilig = (...flaechen: string[]): string =>
  `<gml:MultiSurface>${flaechen.map((f) => `<gml:surfaceMember>${f}</gml:surfaceMember>`).join('')}</gml:MultiSurface>`;

export const objekt = (typ: string, id: string, inhalt: string): string =>
  `<${typ} gml:id="${id}">${inhalt}</${typ}>`;

export const auszug = (...objekte: string[]): string =>
  `<?xml version="1.0" encoding="UTF-8"?>
<AX_Bestandsdatenauszug xmlns="http://www.adv-online.de/namespaces/adv/gid/7.1" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:xlink="http://www.w3.org/1999/xlink">
<enthaelt>${objekte.join('\n')}</enthaelt></AX_Bestandsdatenauszug>`;

/** NBA-Lieferung, deren Objekte in Operationen wie `<wfs:Insert>` stecken. */
export const nba = (...inhalt: string[]): string =>
  `<?xml version="1.0" encoding="UTF-8"?>
<AX_NutzerbezogeneBestandsdatenaktualisierung_NBA xmlns="http://www.adv-online.de/namespaces/adv/gid/7.1" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:wfs="http://www.opengis.net/wfs/2.0" xmlns:wfsext="http://www.adv-online.de/namespaces/adv/gid/wfsext/2.0" xmlns:fes="http://www.opengis.net/fes/2.0">
<geaenderteObjekte><wfs:Transaction>${inhalt.join('\n')}</wfs:Transaction></geaenderteObjekte></AX_NutzerbezogeneBestandsdatenaktualisierung_NBA>`;

/** Zentrale Angabe des Koordinatensystems. */
export const koordinatenangabe = (system: string, standard = true): string =>
  `<koordinatenangaben><AA_Koordinatenreferenzsystemangaben><crs xlink:href="${system}"/>` +
  `<anzahlDerNachkommastellen>3</anzahlDerNachkommastellen><standard>${standard}</standard>` +
  '</AA_Koordinatenreferenzsystemangaben></koordinatenangaben>';

export const QUADRAT = linie('0 0 10 0 10 10 0 10 0 0');

export const flurstueck = (id: string, zaehler: string, nenner?: string): string =>
  objekt('AX_Flurstueck', id,
    `<position>${flaeche(QUADRAT)}</position><flurstuecksnummer><AX_Flurstuecksnummer><zaehler>${zaehler}</zaehler>` +
    (nenner ? `<nenner>${nenner}</nenner>` : '') + '</AX_Flurstuecksnummer></flurstuecksnummer>');

export interface TextAngaben {
  art: string;
  ziel: string;
  pos?: string;
  skalierung?: string;
  drehwinkel?: string;
  schriftinhalt?: string;
  horizontal?: string;
  vertikal?: string;
  zusatz?: string;
}

/** Textobjekt AP_PTO, das ein anderes Objekt beschriftet. */
export const text = (id: string, a: TextAngaben): string =>
  objekt('AP_PTO', id,
    (a.zusatz ?? '') + `<position><gml:Point><gml:pos>${a.pos ?? '5 5'}</gml:pos></gml:Point></position>` +
    (a.schriftinhalt ? `<schriftinhalt>${a.schriftinhalt}</schriftinhalt>` : '') +
    `<skalierung>${a.skalierung ?? '1'}</skalierung>` +
    `<horizontaleAusrichtung>${a.horizontal ?? 'zentrisch'}</horizontaleAusrichtung>` +
    `<vertikaleAusrichtung>${a.vertikal ?? 'Mitte'}</vertikaleAusrichtung><art>${a.art}</art>` +
    `<dientZurDarstellungVon xlink:href="urn:adv:oid:${a.ziel}"/>` +
    (a.drehwinkel ? `<drehwinkel uom="urn:adv:uom:rad">${a.drehwinkel}</drehwinkel>` : ''));

export const pfeil = (id: string, ziel: string, posList: string): string =>
  objekt('AP_LPO', id,
    `<position><gml:MultiCurve>${linie(posList)}</gml:MultiCurve></position><art>Pfeil</art>` +
    `<dientZurDarstellungVon xlink:href="urn:adv:oid:${ziel}"/>`);

const schluessel = (lage: string): string =>
  '<AX_VerschluesselteLagebezeichnung><land>01</land><regierungsbezirk>0</regierungsbezirk><kreis>58</kreis>' +
  `<gemeinde>135</gemeinde><lage>${lage}</lage></AX_VerschluesselteLagebezeichnung>`;

export const hausnummer = (id: string, nummer: string, lage = '00001'): string =>
  objekt('AX_LagebezeichnungMitHausnummer', id,
    `<lagebezeichnung><AX_Lagebezeichnung><verschluesselt>${schluessel(lage)}</verschluesselt></AX_Lagebezeichnung></lagebezeichnung>` +
    `<hausnummer>${nummer}</hausnummer>`);

export const strasse = (id: string, name: string, lage = '00001'): string =>
  objekt('AX_LagebezeichnungKatalogeintrag', id, `<bezeichnung>${name}</bezeichnung><schluessel>${schluessel(lage)}</schluessel>`);

/** Gebäude, das auf seine Hausnummern verweist. */
export const gebaeude = (id: string, ...hausnummern: string[]): string =>
  objekt('AX_Gebaeude', id,
    `<position>${flaeche(QUADRAT)}</position>` +
    hausnummern.map((ziel) => `<zeigtAuf xlink:href="urn:adv:oid:${ziel}"/>`).join(''));

/** Lage ohne Hausnummer: Name aus dem Katalog oder als Klartext. */
export const lage = (id: string, angabe: { schluessel: string } | { klartext: string }): string =>
  objekt('AX_LagebezeichnungOhneHausnummer', id,
    '<lagebezeichnung><AX_Lagebezeichnung>' +
    ('klartext' in angabe
      ? `<unverschluesselt>${angabe.klartext}</unverschluesselt>`
      : `<verschluesselt>${schluessel(angabe.schluessel)}</verschluesselt>`) +
    '</AX_Lagebezeichnung></lagebezeichnung>');

/** Text entlang einer Linie (AP_LTO). */
export const linientext = (id: string, art: string, ziel: string, posList: string): string =>
  objekt('AP_LTO', id,
    `<position><gml:Curve><gml:segments><gml:LineStringSegment><gml:posList>${posList}</gml:posList></gml:LineStringSegment></gml:segments></gml:Curve></position>` +
    '<skalierung>1</skalierung><horizontaleAusrichtung>linksbündig</horizontaleAusrichtung>' +
    `<vertikaleAusrichtung>Basis</vertikaleAusrichtung><art>${art}</art><dientZurDarstellungVon xlink:href="urn:adv:oid:${ziel}"/>`);

export const grenzpunkt = (id: string, marke: string): string =>
  objekt('AX_Grenzpunkt', id, `<abmarkung_Marke>${marke}</abmarkung_Marke>`);

export const punktort = (id: string, ziel: string, pos: string, sichtbar = true): string =>
  objekt('AX_PunktortTA', id,
    `<istTeilVon xlink:href="urn:adv:oid:${ziel}"/><position><gml:Point><gml:pos>${pos}</gml:pos></gml:Point></position>` +
    `<kartendarstellung>${sichtbar}</kartendarstellung>`);

export const gebaeudeMitGeschossen = (id: string, geschosse: string, umring: string): string =>
  objekt('AX_Gebaeude', id,
    `<position>${flaeche(umring)}</position><anzahlDerOberirdischenGeschosse>${geschosse}</anzahlDerOberirdischenGeschosse>`);

/** Antwort eines Landesdienstes (WFS). Jede Abfrage hat darin ihre eigene Sammlung. */
export const dienstantwort = (sammlungen: string[][], { fehlend = 0, system = 'urn:ogc:def:crs:EPSG::25832' } = {}): string => {
  const anzahl = sammlungen.flat().length;
  return '<?xml version="1.0" encoding="utf-8"?>' +
    `<wfs:FeatureCollection numberReturned="${anzahl}" numberMatched="${anzahl + fehlend}" xmlns:wfs="http://www.opengis.net/wfs/2.0" xmlns:gml="http://www.opengis.net/gml/3.2">` +
    sammlungen.map((objekte) =>
      `<wfs:member><wfs:FeatureCollection numberReturned="${objekte.length}" numberMatched="unknown" xmlns="http://www.adv-online.de/namespaces/adv/gid/7.1" xmlns:xlink="http://www.w3.org/1999/xlink">` +
      `<wfs:boundedBy><gml:Envelope srsName="${system}"><gml:lowerCorner>0 0</gml:lowerCorner><gml:upperCorner>10 10</gml:upperCorner></gml:Envelope></wfs:boundedBy>` +
      objekte.map((inhalt) => `<wfs:member>${inhalt}</wfs:member>`).join('') + '</wfs:FeatureCollection></wfs:member>').join('') +
    '</wfs:FeatureCollection>';
};

export const DIENSTFEHLER = '<?xml version="1.0"?><ExceptionReport version="2.0.0" xmlns="http://www.opengis.net/ows/1.1">' +
  '<Exception exceptionCode="NoApplicableCode"><ExceptionText>Request rejected due to errors.</ExceptionText></Exception></ExceptionReport>';
