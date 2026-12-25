/** Bundesländer, deren Katasterdaten die Seite abrufen kann. Ein neues Land beginnt mit einem Eintrag hier. */
import { BadenWuerttembergLeser } from '../src/nas/badenwuerttemberg.ts';
import { BerlinLeser } from '../src/nas/berlin.ts';
import type { NasErgebnis, Objektart } from '../src/nas/leser.ts';

/** Dienst mit eigenem Schema. Angefragt werden nur die genannten Objektarten und Felder. */
export interface Datendienst {
  url: string;
  /** Kürzel vor den Namen. Im Saarland muss es genau so heißen wie veröffentlicht. */
  kuerzel: string;
  namensraum: string;
  /** Feld mit der Geometrie. */
  lage: string;
  felder: Record<string, readonly string[]>;
  /** Für ein Schema, das nur dieses Land hat. */
  leser?: new () => { schreibe(stueck: string): void; beende(): NasErgebnis };
  /** Von diesen Objektarten zählt auch, was knapp außerhalb der Umgebung liegt. */
  mitRand?: readonly string[];
}

/** Teile des vollen Katasters, die im vereinfachten meist fehlen. */
export const KATASTERTEILE = ['Grenzpunkte', 'Flur- und Gemeindegrenzen', 'Böschungen', 'Symbole', 'die Bodenschätzung'] as const;

export interface Land {
  name: string;
  /** Dienst für Katasterdaten im NAS-Format, sonst im vereinfachten Schema. */
  url: string;
  /** Das Land liefert das Kataster nur im vereinfachten Schema, verteilt auf diese Dienste. */
  vereinfacht?: readonly Datendienst[];
  /** Diese Teile nennt das Land trotzdem. */
  enthaelt?: readonly (typeof KATASTERTEILE)[number][];
  /** Dienst, der Gebäude und Flurstücke mit Lagebezeichnungen verbindet. Dann kennt das Land auch die amtlichen Textstellen. */
  zuordnung?: Datendienst;
  /** Kreisbögen kommen als kurze Geraden. */
  ohneBoegen?: true;
  /** So lange in Sekunden dauert die erste Antwort bei der Adresssuche, falls es auffällt. */
  wartezeit?: number;
  /** Dienst mit der Lage jedes Hauses, für die Adresssuche im vereinfachten Schema. Die Felder sind Straße, Nummer, Zusatz, Postleitzahl und Ort. */
  hauskoordinaten?: Datendienst;
  /** Dienst mit den Straßennamen, für die Adresssuche im vereinfachten Schema. */
  strassennamen?: string;
  /** Dienst mit Straßen, Gemeinden und Hausnummern, die über einen Schlüssel zusammenhängen. */
  strassenschluessel?: Datendienst;
  /** Dienst mit den Gemeindenamen. Damit kommen die Straßen von den Gebäuden, sonst ohne eigenen Dienst von den Flurstücken. */
  gemeindenamen?: Datendienst;
  /** Das ganze Land ist eine Gemeinde und heißt für alle so. */
  gemeinde?: string;
  /** Dienst mit Gemeindeschlüssel an den Gebäuden, falls er dem ersten fehlt. */
  gebaeudedienst?: Datendienst;
  /** Koordinatensystem für Anfrage und Antwort. */
  system: string;
  /** Fehlt beim üblichen Format 7.1. */
  format?: '6.0';
  /** Kennt der Dienst eine Objektart nicht, lehnt er die ganze Anfrage ab. */
  fehlt?: readonly Objektart[];
  /** Der Dienst kennt die Lage jedes Hauses. Sonst kommt sie langsamer vom Gebäude. */
  gebaeudeadressen?: true;
  /**
   * Zweiter Dienst für Hausnummern, er nennt dazu gleich Gebäude und Flurstück. Danach zu suchen dauert in diesen Ländern viel zu lange.
   * Für den Plan taugt er nicht, dort sind Kreisbögen durch Ecken ersetzt.
   */
  verweisdienst?: string;
  /** Eigener Dienst für die Adresssuche. */
  adressdienst?: string;
  /** Echte Adresse für Eingabefeld und Meldungen. */
  beispiel: string;
  /** So möchte das Land genannt werden. */
  quelle: string;
}

const ZONE_32 = 'urn:ogc:def:crs:EPSG::25832';
const ZONE_33 = 'urn:ogc:def:crs:EPSG::25833';

/** Schema der Vermessungsverwaltungen, das sich nur in der Version unterscheidet. */
const vereinfacht = (url: string, version: '1.0' | '2.0', nummer: readonly string[], gebaeude: readonly string[]): Datendienst => ({
  url, kuerzel: 'ave', namensraum: `http://repository.gdi-de.org/schemas/adv/produkt/alkis-vereinfacht/${version}`, lage: 'geometrie',
  felder: {
    Flurstueck: ['oid', ...nummer, 'lagebeztxt', 'tntxt'],
    GebaeudeBauwerk: ['oid', 'gebnutzbez', 'funktion', 'lagebeztxt', ...gebaeude],
    Nutzung: ['oid', 'nutzart'],
  },
});

const BE = 'https://gdi.berlin.de/services/wfs/';
const BW = { url: 'https://owsproxy.lgl-bw.de/owsproxy/wfs/WFS_LGL-BW_ALKIS', kuerzel: 'nora', namensraum: 'http://nora-prod.lgl.bwl.de/nora', lage: 'geom' };
const HH = 'https://geodienste.hamburg.de/WFS_HH_ALKIS_vereinfacht';
const SH = 'https://dienste.gdi-sh.de/WFS_SH_ALKIS_VWG_OpenGBD';
const ST = 'https://www.geodatenportal.sachsen-anhalt.de/wss/service/ST_LVermGeo_ALKIS_WFS_OpenData/guest';
const TH = 'https://www.geoproxy.geoportal-th.de/geoproxy/services/adv_alkis_wfs';
const RP = 'https://geo5.service24.rlp.de/wfs/alkis_rp.fcgi';
const SL = 'https://geoportal.saarland.de/registry/wfs/414';

const BERLINER_DIENSTE: readonly Datendienst[] = [
  {
    url: `${BE}alkis`, kuerzel: 'alkis', namensraum: 'alkis', lage: 'geom', leser: BerlinLeser,
    felder: {
      flurstuecke: ['uuid', 'zae', 'nen'],
      gebaeudeflaechen: ['uuid', 'bezeich', 'gfk', 'aog', 'namlag'],
      gebaeudelinien: ['uuid', 'bezeich'],
      bauwerkeflaechen: ['uuid', 'bezeich', 'bwf'],
      bauwerkelinien: ['uuid', 'bezeich', 'bwf'],
      besondereflurstuecksgrenzen: ['uuid', 'arf'],
      tatsaechlichenutzungflaechen: ['uuid', 'bezeich'],
    },
  },
  { url: `${BE}detailnetz`, kuerzel: 'detailnetz', namensraum: 'detailnetz', lage: 'geom', leser: BerlinLeser, felder: { c_strassenabschnitte: ['strassenname'] } },
];

export const LAENDER = {
  BB: {
    name: 'Brandenburg',
    url: 'https://isk.geobasis-bb.de/ows/alkis_nas_wfs',
    system: ZONE_33,
    gebaeudeadressen: true,
    beispiel: 'Friedrich-Ebert-Str. 8, Potsdam',
    quelle: '© GeoBasis-DE/LGB, dl-de/by-2-0',
  },
  BE: {
    name: 'Berlin',
    url: `${BE}alkis`,
    system: ZONE_33,
    vereinfacht: BERLINER_DIENSTE,
    enthaelt: ['Flur- und Gemeindegrenzen'],
    ohneBoegen: true,
    hauskoordinaten: {
      url: `${BE}adressen_berlin`, kuerzel: 'adressen_berlin', namensraum: 'adressen_berlin', lage: 'geom',
      felder: { adressen_berlin: ['str_name', 'hnr', 'hnr_zusatz', 'plz', 'ort_name'] },
    },
    gemeinde: 'Berlin',
    beispiel: 'Rosenthaler Str. 43, Berlin',
    quelle: 'Geoportal Berlin / ALKIS, Detailnetz, dl-de/zero-2-0',
  },
  BW: {
    name: 'Baden-Württemberg',
    url: BW.url,
    system: ZONE_32,
    vereinfacht: [{
      ...BW, leser: BadenWuerttembergLeser, mitRand: ['v_al_label_nummer1', 'v_al_lagebezeichnung'],
      felder: {
        // Das Feld mit dem Verweis auf Buchungen darf hier nie stehen.
        v_al_flurstueck: ['gml_id', 'zaehler', 'nenner'],
        v_al_gebaeude: ['gml_id', 'gebaeudefunktion_id'],
        v_al_lagebezeichnung: ['gml_id', 'nummernart', 'hausnummer', 'lagebezeichnung', 'gemeinde_id'],
        v_al_label_nummer1: ['gml_id', 'art', 'drehwinkel', 'referenz_gml_id'],
        v_al_label_name1: ['gml_id', 'inhalt', 'art', 'drehwinkel', 'referenz_gml_id'],
        v_al_grenzpunkt: ['gml_id', 'abmarkung_id', 'darstellung'],
        v_al_grenzlinie: ['gml_id', 'art_id'],
        v_al_tatsaechliche_nutzung: ['gml_id', 'objektname'],
        v_al_bauwerk_einrichtung_f: ['gml_id', 'objektname', 'unterart_typ', 'unterart_id'],
        v_al_bauwerk_einrichtung_l: ['gml_id', 'objektname', 'unterart_typ', 'unterart_id'],
        v_al_bauwerk_einrichtung_p: ['gml_id', 'objektname', 'unterart_typ', 'unterart_id'],
        v_al_bodenschaetzung_f: [
          'gml_id', 'nutzungsart_id', 'bodenart_id', 'zustand_id', 'entstehung_id', 'bodenstufe_id', 'klima_id', 'wasser_id', 'sonstige_angaben_id', 'bodenzahl', 'ackerzahl',
        ],
        v_al_grabloch: ['gml_id', 'bodenzahl'],
        v_al_vergleichsstueck: ['gml_id'],
      },
    }],
    enthaelt: ['Grenzpunkte', 'Flur- und Gemeindegrenzen', 'die Bodenschätzung'],
    zuordnung: { ...BW, felder: { v_al_zuordnung_lagebezeichnung: ['gml_id_fachobjekt', 'gml_id_lagebezeichnung'] } },
    ohneBoegen: true,
    strassenschluessel: {
      ...BW,
      felder: {
        v_al_gemeinde: ['gemeinde_id', 'gemeinde_name'],
        v_al_strasse_gewann: ['gesamtschluessel', 'lagebezeichnung'],
        v_al_lagebezeichnung: ['gml_id', 'gesamtschluessel', 'hausnummer'],
      },
    },
    beispiel: 'Eichstr. 9, Stuttgart',
    quelle: `LGL-BW (${new Date().getFullYear()}), dl-de/by-2-0, www.lgl-bw.de`,
  },
  HB: {
    name: 'Bremen',
    url: 'https://opendata.lgln.niedersachsen.de/doorman/noauth/alkishb_wfs_nas',
    system: ZONE_32,
    verweisdienst: 'https://opendata.lgln.niedersachsen.de/doorman/noauth/alkishb_wfs_sf',
    beispiel: 'Obernstr. 2, Bremen',
    quelle: `GeoBremen (${new Date().getFullYear()}), CC BY 4.0`,
  },
  HE: {
    name: 'Hessen',
    url: 'https://www.gds.hessen.de/wfs2/aaa-suite/cgi-bin/alkis/nas/wfs',
    system: ZONE_32,
    fehlt: ['AX_Bewertung'],
    gebaeudeadressen: true,
    beispiel: 'Königsplatz 53, Kassel',
    quelle: 'Hessische Verwaltung für Bodenmanagement und Geoinformation',
  },
  HH: {
    name: 'Hamburg',
    url: HH,
    system: ZONE_32,
    vereinfacht: [vereinfacht(HH, '2.0', ['flstnrzae', 'flstnrnen'], ['anzahlgs', 'gmdschl'])],
    ohneBoegen: true,
    gemeinde: 'Hamburg',
    beispiel: 'Rathausstr. 4, Hamburg',
    quelle: 'Freie und Hansestadt Hamburg, Landesbetrieb Geoinformation und Vermessung (LGV), dl-de/by-2-0',
  },
  MV: {
    name: 'Mecklenburg-Vorpommern',
    url: 'https://www.geodaten-mv.de/dienste/alkis_wfs_nas',
    system: ZONE_33,
    beispiel: 'Puschkinstr. 1, Schwerin',
    quelle: `© GeoBasis-DE/M-V ${new Date().getFullYear()}, CC BY 4.0`,
  },
  NI: {
    name: 'Niedersachsen',
    url: 'https://opendata.lgln.niedersachsen.de/doorman/noauth/alkis_wfs_nas',
    system: ZONE_32,
    verweisdienst: 'https://opendata.lgln.niedersachsen.de/doorman/noauth/alkis_wfs_sf',
    beispiel: 'Georgstr. 13, Hannover',
    quelle: `LGLN (${new Date().getFullYear()}), CC BY 4.0`,
  },
  NW: {
    name: 'Nordrhein-Westfalen',
    url: 'https://www.wfs.nrw.de/geobasis/wfs_nw_alkis_aaa-modell-basiert',
    system: ZONE_32,
    adressdienst: 'https://ogc-api.nrw.de/gebref/v1/collections/gebref/items',
    beispiel: 'Hohe Str. 7, Köln',
    quelle: 'Geobasis NRW, dl-de/zero-2-0',
  },
  RP: {
    name: 'Rheinland-Pfalz',
    url: RP,
    system: ZONE_32,
    vereinfacht: [
      vereinfacht(RP, '2.0', ['flstnrzae', 'flstnrnen'], ['anzahlgs', 'gmdschl']),
      {
        url: 'https://geo5.service24.rlp.de/wfs/alkispunkte_rp.fcgi', kuerzel: 'vermkv', namensraum: 'https://www.vermkv.rlp.de', lage: 'the_geom',
        felder: { Grenzpunkt: ['gml_id', 'abmarkung_marke'] },
      },
    ],
    enthaelt: ['Grenzpunkte'],
    ohneBoegen: true,
    beispiel: 'Schillerstr. 38, Mainz',
    quelle: `©GeoBasis-DE / LVermGeoRP (${new Date().getFullYear()}), dl-de/by-2-0, http://www.lvermgeo.rlp.de`,
  },
  SH: {
    name: 'Schleswig-Holstein',
    // Daneben gibt es einen Dienst mit Eigentümerangaben. Er darf hier nie stehen.
    url: SH,
    system: ZONE_32,
    vereinfacht: [vereinfacht(SH, '2.0', ['flstnrzae', 'flstnrnen'], ['anzahlgs', 'gmdschl'])],
    ohneBoegen: true,
    strassennamen: 'https://service.gdi-sh.de/SH_INSPIREDOWNLOAD_AI_AD',
    beispiel: 'Holstenstr. 1, Kiel',
    quelle: '© GeoBasis-DE/LVermGeo SH/CC BY 4.0',
  },
  SL: {
    name: 'Saarland',
    url: SL,
    system: ZONE_32,
    vereinfacht: [{
      url: SL, kuerzel: 'ALKIS_ALKIS_WFS_ohne_Eig', lage: 'SHAPE',
      // Ohne Schrägstriche nach „https:“, so nennt sich der Dienst selbst.
      namensraum: 'https:wapllalmap71.lkvk.saarland.de/arcgis/services/ALKIS/ALKIS_WFS_ohne_Eig/MapServer/WFSServer',
      felder: {
        Flurstueck: ['OID', 'FLSTNRZAE', 'FLSTNRNEN', 'LAGEBEZTXT', 'TNTXT'],
        GebaeudeBauwerk: ['OID', 'GEBNUTZBEZ', 'FUNKTION', 'LAGEBEZTXT', 'GMDSCHL'],
        Nutzung: ['OID', 'NUTZART'],
      },
    }],
    ohneBoegen: true,
    hauskoordinaten: {
      url: 'https://geoportal.saarland.de/registry/wfs/416', kuerzel: 'GDI_ALKIS_Gebaeude', lage: 'Shape',
      namensraum: 'http://wapllarcgis03.lkvk.saarland.de:6080/arcgis/services/GDI/ALKIS_Gebaeude/MapServer/WFSServer',
      felder: { Hauskoordinaten: ['STN', 'HNR', 'ADZ', 'PLZ', 'ONM'] },
    },
    wartezeit: 6,
    beispiel: 'Kaltenbachstr. 10, Saarbrücken',
    quelle: `© GeoBasis DE/LVGL-SL (${new Date().getFullYear()}), dl-de/by-2-0`,
  },
  SN: {
    name: 'Sachsen',
    url: 'https://geodienste.sachsen.de/aaa/public_alkis/nas/wfs',
    system: ZONE_33,
    format: '6.0',
    fehlt: ['AX_MusterUndVergleichsstueck'],
    verweisdienst: 'https://geodienste.sachsen.de/aaa/public_alkis/sf/wfs',
    beispiel: 'Prager Str. 2, Dresden',
    quelle: 'GeoSN, dl-de/by-2-0',
  },
  ST: {
    name: 'Sachsen-Anhalt',
    url: ST,
    system: ZONE_32,
    vereinfacht: [vereinfacht(ST, '2.0', ['flstnrzae', 'flstnrnen'], ['anzahlgs', 'gmdschl'])],
    ohneBoegen: true,
    gemeindenamen: {
      url: 'https://www.geodatenportal.sachsen-anhalt.de/wss/service/ST_LVermGeo_DVG_ALKIS_WFS_OpenData/guest', kuerzel: 'ave', lage: 'geometrie',
      namensraum: 'http://repository.gdi-de.org/schemas/adv/produkt/alkis-vereinfacht/2.0', felder: { VerwaltungsEinheit: ['name', 'ags'] },
    },
    beispiel: 'Breiter Weg 173, Magdeburg',
    quelle: '© GeoBasis-DE / LVermGeo ST, dl-de/by-2-0',
  },
  TH: {
    name: 'Thüringen',
    url: TH,
    system: ZONE_32,
    // Die neuere Fassung 2.0 des Dienstes ersetzt Kreisbögen durch Ecken.
    vereinfacht: [vereinfacht(TH, '1.0', ['flurstnr'], ['anzahlgs'])],
    strassennamen: 'https://www.geoproxy.geoportal-th.de/geoproxy/services/INSPIREad_wfs',
    gebaeudedienst: vereinfacht('https://www.geoproxy.geoportal-th.de/geoproxy/services/adv_alkis_v2_wfs', '2.0', ['flstnrzae'], ['gmdschl']),
    beispiel: 'Turniergasse 4, Erfurt',
    quelle: '© GDI-Th, CC BY 4.0',
  },
} satisfies Record<string, Land>;

export type Landeskuerzel = keyof typeof LAENDER;

/** Stehen auch zur Wahl, damit man dort den Weg über die eigene Datei findet. */
export const OHNE_ABRUF = [
  { name: 'Bayern', grund: 'Bayern stellt Flurstücke nicht kostenlos bereit. Du kannst aber eine NAS-Datei vom zuständigen Amt unten öffnen.' },
];

/** Lizenztexte zu den Kürzeln, die in der Quelle stehen. */
const LIZENZTEXTE = {
  'dl-de/by-2-0': 'www.govdata.de/dl-de/by-2-0',
  'dl-de/zero-2-0': 'www.govdata.de/dl-de/zero-2-0',
  'CC BY 4.0': 'creativecommons.org/licenses/by/4.0',
};

/** Fehlt in Hessen, dort erlaubt § 18 HVGG die Nutzung. */
export const lizenzadresse = ({ quelle }: Land): string | undefined =>
  Object.entries(LIZENZTEXTE).find(([kuerzel]) => quelle.includes(kuerzel))?.[1];

/** Die meisten Länder verlangen Quelle, Hinweis auf Änderungen und Verweis auf den Lizenztext. */
export const quellenvermerk = (land: Land, datum = new Date()): string => {
  const lizenz = lizenzadresse(land);
  return `Quelle: ${land.quelle}, abgerufen am ${datum.toLocaleDateString('de-DE')}, bearbeitet${lizenz ? `\nLizenz: ${lizenz}` : ''}`;
};

/** Server, mit denen sich die fertige Seite verbinden darf. */
export const erlaubteVerbindungen = (): string[] =>
  [...new Set(Object.values<Land>(LAENDER).flatMap(({ url, verweisdienst, adressdienst, strassennamen, hauskoordinaten, strassenschluessel, zuordnung, gemeindenamen, gebaeudedienst, vereinfacht = [] }) =>
    [url, verweisdienst, adressdienst, strassennamen, ...[hauskoordinaten, strassenschluessel, zuordnung, gemeindenamen, gebaeudedienst, ...vereinfacht].map((dienst) => dienst?.url)])
    .filter((adresse) => adresse !== undefined).map((adresse) => new URL(adresse).origin))];
