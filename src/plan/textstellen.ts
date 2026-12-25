/** Findet Plätze für Nummern und Namen, wenn das Land keine Textpositionen liefert. */
import { abstand, kantenVon, liegtInnen, type Bereich, type Ecke, type Kante, type Punkt } from '../nas/geometrie.ts';
import type { NasObjekt } from '../nas/leser.ts';
import { ZIFFERNBREITE } from './beschriftung.ts';
import { abstandZurKante } from './geschosse.ts';
import { ausdehnung } from './helfer.ts';

/** Schrifthöhen in Metern bei 1:500. Der Maßstab steht beim Laden noch nicht fest. */
const HOEHE = { flurstueck: 1.25, haus: 0.875 };
/** Geprüft wird etwa alle zwei Meter, je Richtung aber mindestens und höchstens so oft. */
const RASTER = { meter: 2, min: 14, max: 70 };
/** Platz im Gebäude zählt für Flurstücksnummern nur zu diesem Teil, daneben sind sie besser zu lesen. */
const IM_GEBAEUDE = 0.3;
/** Mehr Abstand in Metern macht eine Stelle nicht besser. */
const GENUG = 8;

interface Form {
  objekt: NasObjekt;
  kanten: Kante[];
  rahmen: Bereich;
}
interface Belegt extends Punkt {
  halbeBreite: number;
}
interface Stelle extends Punkt {
  wert: number;
  form: Form;
}

/** Liefert Textobjekte für Flurstücke, Häuser und Straßen, möglichst im geladenen Bereich. */
export function setzeTexte(objekte: NasObjekt[], bereich: Bereich): NasObjekt[] {
  const texte: NasObjekt[] = [];
  const belegt: Belegt[] = [];
  const flurstuecke = objekte.filter(({ typ }) => typ === 'AX_Flurstueck').map(formVon);
  const gebaeude = objekte.filter(({ typ }) => typ === 'AX_Gebaeude').map(formVon);

  const setze = (art: string, stelle: Stelle | undefined, ziele: string[], breite: number, felder: NasObjekt['felder'] = {}): void => {
    if (!stelle) return;
    const { x, y } = stelle;
    belegt.push({ x, y, halbeBreite: breite / 2 });
    texte.push(alsText(art, stelle, ziele, felder));
  };

  // Namen brauchen am meisten Platz und kommen zuerst.
  const namen = new Map(objekte.filter(({ typ }) => typ === 'AX_LagebezeichnungOhneHausnummer').map((lage) => [lage.id, lage]));
  const strassen = [...namen.values()].filter(({ linien }) => linien.length > 0).map(({ id, felder, linien }) => ({ id, felder, stuecke: gehAb(linien, bereich) }));
  // Kurze Straßen haben die wenigsten freien Stellen.
  const laenge = ({ stuecke }: { stuecke: Punkt[][] }): number => Math.max(...stuecke.map((stueck) => stueck.length));
  for (const { id, felder, stuecke } of strassen.sort((a, b) => laenge(a) - laenge(b))) {
    const stelle = stelleAufStrasse(stuecke, belegt);
    if (!stelle) continue;
    belegt.push({ ...stelle, halbeBreite: 0 });
    texte.push(alsText(felder.art!, stelle, [id], { drehwinkel: String(stelle.winkel) }));
  }
  const jeName = gruppiere(flurstuecke, ({ objekt }) => (objekt.verweise.zeigtAuf ?? []).filter((id) => namen.has(id)));
  for (const [id, formen] of jeName) {
    const stelle = besteStelle(formen, bereich, belegt);
    if (stelle) setze(namen.get(id)!.felder.art!, stelle, [id], 0, { drehwinkel: String(richtungAn(stelle)) });
  }

  for (const form of flurstuecke) {
    const { zaehler = '', nenner = '' } = form.objekt.felder;
    if (!zaehler) continue;
    const darauf = gebaeude.filter(({ rahmen }) => ueberschneiden(rahmen, form.rahmen));
    const stelle = besteStelle([form], bereich, belegt, darauf) ?? besteStelle([form], form.rahmen, belegt, darauf);
    setze('ZAE_NEN', stelle, [form.objekt.id], Math.max(zaehler.length, nenner.length) * HOEHE.flurstueck * ZIFFERNBREITE);
  }

  for (const { form, nummern } of nummernJeGebaeude(objekte, gebaeude)) {
    const inhalt = nummern.map(({ felder }) => felder.hausnummer!).join(', ');
    setze('HNR', besteStelle([form], form.rahmen, belegt), nummern.map(({ id }) => id), inhalt.length * HOEHE.haus * ZIFFERNBREITE,
      nummern.length > 1 ? { schriftinhalt: inhalt } : {});
  }
  return texte;
}

const alsText = (art: string, { x, y }: Punkt, ziele: string[], felder: NasObjekt['felder'] = {}): NasObjekt => ({
  typ: 'AP_PTO', id: `Text ${ziele[0]}`, flaechen: [], linien: [], punkte: [{ x, y }],
  felder: { art, ...felder }, verweise: { dientZurDarstellungVon: ziele },
});

/** Schritt in Metern, in dem Straßen abgegangen werden. */
const SCHRITT = 2;

/** Punkte in gleichem Abstand auf den Straßenstücken, soweit sie im Bereich liegen. */
function gehAb(linien: Ecke[][], { minX, minY, maxX, maxY }: Bereich): Punkt[][] {
  const stuecke: Punkt[][] = [];
  for (const ecken of linien) {
    let stueck: Punkt[] = [];
    stuecke.push(stueck);
    for (const [a, b] of kantenVon({ ecken, geschlossen: false })) {
      const schritte = Math.ceil(abstand(a, b) / SCHRITT);
      for (let i = 0; i < schritte; i++) {
        const punkt = { x: a.x + ((b.x - a.x) * i) / schritte, y: a.y + ((b.y - a.y) * i) / schritte };
        if (punkt.x >= minX && punkt.x <= maxX && punkt.y >= minY && punkt.y <= maxY) stueck.push(punkt);
        else if (stueck.length > 0) stuecke.push(stueck = []);
      }
    }
  }
  return stuecke;
}

/** Eine Stelle mit viel Abstand zu den Enden der Straße und zu anderen Namen, dazu die Richtung. Der Text steht nie auf dem Kopf. */
function stelleAufStrasse(stuecke: Punkt[][], belegt: Belegt[]): (Punkt & { winkel: number }) | undefined {
  let beste: { wert: number; stueck: Punkt[]; i: number } | undefined;
  for (const stueck of stuecke) {
    stueck.forEach((punkt, i) => {
      const wert = Math.min(Math.min(i, stueck.length - 1 - i) * SCHRITT, ...belegt.map((name) => abstand(punkt, name)));
      if (wert > (beste?.wert ?? 0)) beste = { wert, stueck, i };
    });
  }
  if (!beste) return undefined;
  const { stueck, i } = beste;
  // Etwa so lang ist ein Name. Die Richtung über diese Strecke gleicht kleine Knicke aus.
  const [von, bis] = [stueck[Math.max(0, i - 5)]!, stueck[Math.min(stueck.length - 1, i + 5)]!];
  const winkel = Math.atan2(bis.y - von.y, bis.x - von.x);
  return { ...stueck[i]!, winkel: Math.abs(winkel) > Math.PI / 2 ? winkel - Math.sign(winkel) * Math.PI : winkel };
}

const formVon = (objekt: NasObjekt): Form => {
  const kanten = objekt.flaechen.flatMap(({ aussen, innen }) => [aussen, ...innen]).flatMap((ecken) => kantenVon({ ecken, geschlossen: true }));
  return { objekt, kanten, rahmen: ausdehnung(objekt.flaechen.map(({ aussen }) => ({ ecken: aussen }))) };
};

function gruppiere<T>(liste: T[], schluesselVon: (eintrag: T) => string[]): Map<string, T[]> {
  const gruppen = new Map<string, T[]>();
  for (const eintrag of liste) {
    for (const schluessel of schluesselVon(eintrag)) {
      const gruppe = gruppen.get(schluessel);
      if (gruppe) gruppe.push(eintrag);
      else gruppen.set(schluessel, [eintrag]);
    }
  }
  return gruppen;
}

/** Garagen und Anbauten tragen oft dieselbe Nummer wie das Haus. Sie steht nur am größten Gebäude. */
function nummernJeGebaeude(objekte: NasObjekt[], gebaeude: Form[]): { form: Form; nummern: NasObjekt[] }[] {
  const nummern = new Map(objekte.filter(({ typ }) => typ === 'AX_LagebezeichnungMitHausnummer').map((nummer) => [nummer.id, nummer]));
  const groesse = ({ rahmen: { minX, minY, maxX, maxY } }: Form): number => (maxX - minX) * (maxY - minY);
  const gruppen = new Map<string, { form: Form; nummern: NasObjekt[] }>();
  for (const [id, haeuser] of gruppiere(gebaeude, ({ objekt }) => objekt.verweise.zeigtAuf ?? [])) {
    const nummer = nummern.get(id);
    if (!nummer) continue;
    const form = haeuser.reduce((a, b) => (groesse(b) > groesse(a) ? b : a));
    const schluessel = `${form.objekt.id}/${nummer.felder.unverschluesselt}`;
    const gruppe = gruppen.get(schluessel) ?? { form, nummern: [] };
    gruppe.nummern.push(nummer);
    gruppen.set(schluessel, gruppe);
  }
  for (const gruppe of gruppen.values()) {
    gruppe.nummern.sort((a, b) => a.felder.hausnummer!.localeCompare(b.felder.hausnummer!, 'de', { numeric: true }));
  }
  return [...gruppen.values()];
}

const ueberschneiden = (a: Bereich, b: Bereich): boolean => a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;

/** Die freieste Stelle in einer der Flächen, soweit sie im Bereich liegen. */
function besteStelle(formen: Form[], bereich: Bereich, belegt: Belegt[], hindernisse: Form[] = []): Stelle | undefined {
  let beste: Stelle | undefined;
  for (const form of formen) {
    if (!ueberschneiden(form.rahmen, bereich)) continue;
    const [minX, maxX] = [Math.max(form.rahmen.minX, bereich.minX), Math.min(form.rahmen.maxX, bereich.maxX)];
    const [minY, maxY] = [Math.max(form.rahmen.minY, bereich.minY), Math.min(form.rahmen.maxY, bereich.maxY)];
    const nahe = belegt.filter(({ x, y, halbeBreite }) =>
      x > minX - halbeBreite - GENUG && x < maxX + halbeBreite + GENUG && y > minY - GENUG && y < maxY + GENUG);
    const [spalten, zeilen] = [maxX - minX, maxY - minY].map((laenge) => Math.min(RASTER.max, Math.max(RASTER.min, Math.ceil(laenge / RASTER.meter)))) as [number, number];
    for (let i = 0; i < spalten; i++) {
      for (let j = 0; j < zeilen; j++) {
        const punkt = { x: minX + ((maxX - minX) * (i + 0.5)) / spalten, y: minY + ((maxY - minY) * (j + 0.5)) / zeilen };
        if (!liegtInnen(punkt, form.kanten)) continue;
        const wert = platzAn(punkt, form, nahe, hindernisse, beste?.wert ?? 0);
        if (wert > (beste?.wert ?? 0)) beste = { ...punkt, wert, form };
      }
    }
  }
  return beste;
}

/** Abstand zu Grenzen, Gebäuden und Texten. Bricht ab, sobald die Stelle schlechter ist als die bisher beste. */
function platzAn(punkt: Punkt, form: Form, belegt: Belegt[], hindernisse: Form[], mindestens: number): number {
  let platz = GENUG;
  for (const { x, y, halbeBreite } of belegt) platz = Math.min(platz, Math.hypot(Math.max(0, Math.abs(punkt.x - x) - halbeBreite), punkt.y - y));
  for (const [a, b] of form.kanten) {
    if (platz <= mindestens) return 0;
    platz = Math.min(platz, abstandZurKante(punkt, a, b));
  }
  let imGebaeude = false;
  for (const { kanten, rahmen } of hindernisse) {
    if (punkt.x < rahmen.minX - platz || punkt.x > rahmen.maxX + platz || punkt.y < rahmen.minY - platz || punkt.y > rahmen.maxY + platz) continue;
    imGebaeude ||= liegtInnen(punkt, kanten);
    for (const [a, b] of kanten) platz = Math.min(platz, abstandZurKante(punkt, a, b));
  }
  return imGebaeude ? platz * IM_GEBAEUDE : platz;
}

/** Richtung der Grenzen in der Nähe, lange zählen mehr. Der Text steht nie auf dem Kopf. */
function richtungAn({ x, y, wert, form }: Stelle): number {
  let [cos, sin] = [0, 0];
  for (const [a, b] of form.kanten) {
    if (abstandZurKante({ x, y }, a, b) > 2 * wert + 1) continue;
    // Mit doppeltem Winkel zählen Hin- und Rückweg als dieselbe Richtung.
    const winkel = 2 * Math.atan2(b.y - a.y, b.x - a.x);
    const laenge = Math.hypot(b.x - a.x, b.y - a.y);
    cos += laenge * Math.cos(winkel);
    sin += laenge * Math.sin(winkel);
  }
  return Math.atan2(sin, cos) / 2;
}
