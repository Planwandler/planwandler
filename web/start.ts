import Arbeiter from './arbeiter.ts?worker&inline';
import beispielinhalt from './beispiel.xml?raw';
import type { Adresse } from '../src/plan/adressen.ts';
import { ebenenVon, type Wahlebene } from '../src/plan/auswahl.ts';
import { farbeVon } from '../src/plan/farben.ts';
import { istNotiz, type Ebene } from '../src/plan/modell.ts';
import type { Ausschnitt, Einstellungen, Umwandlung } from '../src/umwandeln.ts';
import { merkeArbeit, wurdeAbgebrochen } from './abbruch.ts';
import { richteAdresssucheEin, type Adresssuche } from './adresssuche.ts';
import { gruppiere } from './ebenen.ts';
import { erklaere, NEU_GELADEN, ZU_GROSS } from './fehler.ts';
import type { Haus } from './hauslage.ts';
import { LAENDER, lizenzadresse, OHNE_ABRUF, quellenvermerk, type Land, type Landeskuerzel } from './laender.ts';
import type { Antwort, Auftrag } from './nachrichten.ts';
import { alsVorschlag, bezeichne, vereinfache } from './suche.ts';
import { richteSucheEin } from './suchfeld.ts';
import { richteEin } from './zeichenflaeche.ts';

const element = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const ablage = element('ablage');
const eingabe = element<HTMLInputElement>('datei');
const auswahl = element('auswahl');
const stand = element('stand');
const meldung = element('meldung');
const fortschritt = element<HTMLProgressElement>('fortschritt');
const fehler = element('fehler');
const ergebnis = element('ergebnis');
const einstellungen = element<HTMLFormElement>('einstellungen');
const speichern = element<HTMLButtonElement>('speichern');
const adresssuche = element<HTMLFormElement>('adresssuche');
const adressfeld = element<HTMLInputElement>('adresse');
const vorschlaege = element('vorschlaege');
const beispielknopf = element<HTMLButtonElement>('beispiel');
/** Steckt in der Seite, weil diese nichts nachladen darf. Der Name gilt auch für die gespeicherte DXF. */
const beispiel = new File([beispielinhalt], 'Beispiel (erfunden).xml');

const waehlen = element<HTMLButtonElement>('ausschnitt-waehlen');
const entfernen = element<HTMLButtonElement>('ausschnitt-entfernen');

const vorschau = richteEin(element<HTMLCanvasElement>('plan'), {
  aufgezogen(bereich) {
    waehle(false);
    setzeAusschnitt(bereich);
    zeichneNeu();
  },
  angeklickt(flurstueck) {
    // Ein zweiter Klick auf dasselbe Flurstück hebt die Wahl wieder auf.
    const schonGewaehlt = ausschnitt && 'flurstueck' in ausschnitt && ausschnitt.flurstueck === flurstueck;
    setzeAusschnitt(schonGewaehlt ? undefined : { flurstueck });
    zeichneNeu();
  },
});

const suchfeld = richteSucheEin<Adresse>(element('suche'), vorschau.markiere);
const landwahl = element<HTMLSelectElement>('land');
/** Behält je Land, was die Suche schon weiß. */
const suchen = new Map<Landeskuerzel, Adresssuche>();
/** Nur gültig, solange ein Land mit Abruf gewählt ist. Sonst ist das Adressfeld nicht zu sehen. */
const gewaehltesLand = (): Landeskuerzel => landwahl.value as Landeskuerzel;
function sucheFuer(land: Landeskuerzel): Adresssuche {
  const suche = suchen.get(land) ?? richteAdresssucheEin(LAENDER[land], (adresse, anfrage) => fetch(adresse, anfrage), (url, anfrage) => fetch(url, anfrage));
  suchen.set(land, suche);
  return suche;
}
const adresswahl = richteSucheEin<Adresse | Haus>(
  element('adresswahl'), (ziel) => { if (ziel) void lade(ziel); }, (eingabe) => sucheFuer(gewaehltesLand()).schlageVor(eingabe));
adressfeld.addEventListener('focus', () => sucheFuer(gewaehltesLand()).bereiteVor());
const umgebung = element<HTMLSelectElement>('umgebung');
/** Was der gezeigte Plan enthält, wenn er vom Land kommt. */
let geladen: { land: Landeskuerzel; haus: Adresse; kantenlaenge: number } | undefined;

let arbeitet = false;
/** Behält die zuletzt gelesene Datei, bis eine neue kommt. */
let arbeiter: Worker | undefined;
let dxf: { name: string; inhalt: string } | undefined;
/** Ein neuer Plan braucht einen Moment. Was sich in der Zeit ändert, kommt danach gesammelt an die Reihe. */
let zeichnet = false;
let geaendert = false;
/** Gilt auch für die nächste Datei. */
const ausgeblendet = new Set<Wahlebene>();
/** Gehört zu einer Datei, eine neue beginnt ohne. */
let ausschnitt: Ausschnitt | undefined;
/** Der zuletzt gezeichnete Plan enthält nichts Sichtbares. */
let planLeer = false;
/** Kästchen und Farbfeld je angebotener Ebene. */
let ebenenfelder = new Map<Wahlebene, { kasten: HTMLInputElement; farbe: HTMLElement }>();

function sperre(gesperrt: boolean): void {
  arbeitet = gesperrt;
  eingabe.disabled = gesperrt;
  beispielknopf.disabled = gesperrt;
  element<HTMLButtonElement>('laden').disabled = gesperrt;
  ablage.classList.toggle('gesperrt', gesperrt);
  stand.hidden = !gesperrt;
}

/** Mit Plan rückt die Bedienung an die Seite und macht der Vorschau Platz. */
function zeigeBereich(mitPlan: boolean): void {
  document.body.classList.toggle('mit-plan', mitPlan);
  element('probieren').hidden = mitPlan;
  element('erklaerung').hidden = mitPlan;
  ergebnis.hidden = !mitPlan;
  einstellungen.hidden = !mitPlan;
  element('abschluss').hidden = !mitPlan;
  element('vorschau').hidden = !mitPlan;
}

function zeigeFehler(text: string): void {
  sperre(false);
  zeigeBereich(false);
  meldeFehler(text);
}

function meldeFehler(text: string): void {
  fehler.textContent = text;
  fehler.hidden = false;
  // Sie steht oben bei der Adresse, die eigene Datei darunter.
  fehler.scrollIntoView({ block: 'nearest' });
}

const leseEinstellungen = (): Einstellungen => ({
  massstab: Number(element<HTMLSelectElement>('massstab').value),
  fuellung: element<HTMLInputElement>('fuellung').checked,
  nullpunkt: element<HTMLInputElement>('nullpunkt').checked,
  ausgeblendet: [...ausgeblendet],
  ausschnitt,
});

/** Schaltet um, ob Ziehen ein Rechteck aufzieht. */
function waehle(aktiv: boolean): void {
  vorschau.waehle(aktiv);
  waehlen.setAttribute('aria-pressed', String(aktiv));
  element('tasten').hidden = aktiv;
  element('auswahlhilfe').textContent = aktiv ? 'Ziehe mit der linken Maustaste oder einem Finger ein Rechteck auf. Esc oder noch einmal „Ausschnitt wählen“ bricht ab.' : '';
}

function setzeAusschnitt(neu: Ausschnitt | undefined): void {
  ausschnitt = neu;
  // Ein Flurstück hebt sich durch seine kräftigen Farben ab.
  vorschau.rahme(neu && 'flurstueck' in neu ? undefined : neu);
  entfernen.hidden = !neu;
}

/** Baut die Kästchen nur bei anderen Ebenen neu, sonst verlöre die Tastatur ihre Stelle. */
function zeigeEbenen(vorhanden: Ebene[], mitFuellung: boolean): void {
  const gruppen = gruppiere(vorhanden);
  const angeboten = gruppen.flatMap(({ ebenen }) => ebenen.map(({ ebene }) => ebene));
  if (angeboten.join() !== [...ebenenfelder.keys()].join()) {
    ebenenfelder = new Map();
    element('ebenen').replaceChildren(...gruppen.map(({ titel, ebenen }) => {
      const [gruppe, legende] = [document.createElement('fieldset'), document.createElement('legend')];
      legende.textContent = titel;
      gruppe.append(legende, ...ebenen.map(({ ebene, name }) => {
        const [zeile, kasten, farbe] = [document.createElement('label'), document.createElement('input'), document.createElement('span')];
        zeile.className = 'wahl';
        farbe.className = 'farbe';
        kasten.type = 'checkbox';
        kasten.checked = !ausgeblendet.has(ebene);
        kasten.addEventListener('change', () => blende([ebene], kasten.checked));
        zeile.append(kasten, farbe, name);
        ebenenfelder.set(ebene, { kasten, farbe });
        return zeile;
      }));
      return gruppe;
    }));
  }
  for (const [ebene, { farbe }] of ebenenfelder) farbe.style.backgroundColor = farbeVon(ebene, mitFuellung).rgb;
}

/** Blendet Ebenen ein oder aus und zeichnet den Plan neu. */
function blende(ebenen: Iterable<Wahlebene>, sichtbar: boolean): void {
  for (const ebene of ebenen) {
    if (sichtbar) ausgeblendet.delete(ebene);
    else ausgeblendet.add(ebene);
    ebenenfelder.get(ebene)!.kasten.checked = sichtbar;
  }
  zeichneNeu();
}

/** Speichern geht nur, wenn die DXF zu den Einstellungen passt und etwas enthält. */
function pruefeSpeichern(): void {
  const allesAus = [...ebenenfelder.keys()].every((ebene) => ausgeblendet.has(ebene));
  speichern.disabled = zeichnet || allesAus || planLeer;
  element('speicherhinweis').textContent = allesAus ? 'Alle Ebenen sind ausgeblendet. Blende zum Speichern mindestens eine ein.'
    : ausschnitt && planLeer ? 'In diesem Ausschnitt ist nichts zu sehen. Ziehe ihn an einer anderen Stelle auf, entferne ihn oder blende weitere Ebenen ein.'
      : !ausschnitt ? '' : 'flurstueck' in ausschnitt ? 'Gespeichert wird nur das gewählte Flurstück.' : 'Gespeichert wird nur der Ausschnitt.';
}

/** Wandelt die gelesene Datei mit den aktuellen Einstellungen noch einmal um. */
function zeichneNeu(): void {
  if (!arbeiter) return;
  geaendert = zeichnet;
  if (!zeichnet) {
    zeichnet = true;
    merkeArbeit(true);
    arbeiter.postMessage({ art: 'zeichne', einstellungen: leseEinstellungen() } satisfies Auftrag);
  }
  pruefeSpeichern();
}

function zeigeErgebnis(name: string, dateiname: string, umwandlung: Umwandlung): void {
  sperre(false);
  dxf = { name: `${dateiname}.dxf`, inhalt: umwandlung.dxf };
  element('dateiname').textContent = name;
  element('zusammenfassung').replaceChildren(...umwandlung.zusammenfassung.map((zeile) => {
    const punkt = document.createElement('li');
    punkt.textContent = zeile;
    return punkt;
  }));
  const hinweise = umwandlung.zusammenfassung.filter((zeile) => zeile.startsWith('Hinweis:')).length;
  element('angaben').textContent = `Angaben zum Plan${hinweise > 0 ? ` (${hinweise} ${hinweise === 1 ? 'Hinweis' : 'Hinweise'})` : ''}`;
  zeigeEbenen(umwandlung.ebenen, umwandlung.plan.fuellungen.length > 0);
  planLeer = ebenenVon(umwandlung.plan).every((ebene) => istNotiz({ ebene }));
  const neuerPlan = element('vorschau').hidden;
  zeigeBereich(true);
  // Auf kleinen Bildschirmen steht die Vorschau ganz oben.
  if (neuerPlan) scrollTo(0, 0);
  suchfeld.setze(umwandlung.adressen);
  vorschau.zeige(umwandlung);
  zeichnet = false;
  merkeArbeit(false);
  if (geaendert) zeichneNeu();
  else pruefeSpeichern();
}

/** Bietet mehrere Möglichkeiten als Knöpfe an. */
function zeigeListe(bereich: HTMLElement, eintraege: { text: string; angabe?: string; gewaehlt: () => void }[]): void {
  sperre(false);
  bereich.querySelector('ul')!.replaceChildren(...eintraege.map(({ text, angabe, gewaehlt }) => {
    const [eintrag, knopf, titel, zusatz] = [document.createElement('li'), document.createElement('button'), document.createElement('span'), document.createElement('small')];
    knopf.type = 'button';
    titel.textContent = text;
    zusatz.textContent = angabe ?? '';
    knopf.append(titel, zusatz);
    knopf.addEventListener('click', gewaehlt);
    eintrag.append(knopf);
    return eintrag;
  }));
  bereich.hidden = false;
  bereich.querySelector('button')?.focus();
}

function beende(): void {
  arbeiter?.terminate();
  arbeiter = undefined;
  zeichnet = geaendert = false;
  merkeArbeit(false);
}

/** Räumt alles vom vorigen Plan weg. */
function raeumeAuf(): void {
  fehler.hidden = true;
  auswahl.hidden = vorschlaege.hidden = true;
  zeigeBereich(false);
  vorschau.leere();
  suchfeld.leere();
  waehle(false);
  setzeAusschnitt(undefined);
  dxf = undefined;
  geladen = undefined;
  beende();
}

function wandle(datei: File, ausArchiv?: string): void {
  if (arbeitet) return;
  raeumeAuf();
  element('quelle').hidden = true;
  element('erfunden').hidden = datei !== beispiel;
  if (!/\.(xml|zip)$/i.test(datei.name)) {
    zeigeFehler(`„${datei.name}“ ist keine NAS-Datei. Wähle eine Datei mit der Endung .xml oder .zip.`);
    return;
  }
  const name = ausArchiv?.replace(/^.*\//, '') ?? datei.name;
  beauftrage({ art: 'lies', datei, ausArchiv, einstellungen: leseEinstellungen() }, 'Datei wird gelesen …', {
    fertig: (umwandlung) => zeigeErgebnis(name, name.replace(/\.[^.]*$/, ''), umwandlung),
    auswahl: (dateien) => zeigeListe(auswahl, dateien.map((eintrag) => ({
      text: eintrag.name,
      angabe: `${(eintrag.groesse / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB`,
      gewaehlt: () => wandle(datei, eintrag.name),
    }))),
    // Vielleicht passt eine andere Datei aus demselben Archiv.
    gescheitert: () => { auswahl.hidden = ausArchiv === undefined; },
  });
}

function nenneDatenquelle(land: Land): HTMLLIElement {
  const [eintrag, lizenz, adresse] = [document.createElement('li'), document.createElement('a'), lizenzadresse(land)];
  eintrag.append(`${land.name}: ${land.quelle}`);
  if (!adresse) return eintrag;
  lizenz.href = `https://${adresse}`;
  lizenz.textContent = 'Lizenztext';
  lizenz.setAttribute('aria-label', `Lizenztext für ${land.name}`);
  eintrag.append(' (', lizenz, ')');
  return eintrag;
}

/** Füllt die Auswahl aus derselben Liste, aus der auch die Abrufe kommen. */
function richteLandwahlEin(): void {
  const laender = Object.entries(LAENDER).sort(([, a], [, b]) => a.name.localeCompare(b.name, 'de'));
  landwahl.replaceChildren(...laender.map(([kuerzel, { name }]) => new Option(name, kuerzel)), ...OHNE_ABRUF.map(({ name }) => new Option(name)));
  landwahl.value = 'NW' satisfies Landeskuerzel;
  element('laenderliste').textContent = new Intl.ListFormat('de').format(laender.map(([, { name }]) => name));
  element('datenquellen').replaceChildren(...laender.map(([, land]) => nenneDatenquelle(land)));
  landwahl.addEventListener('change', () => {
    adresswahl.leere();
    fehler.hidden = vorschlaege.hidden = true;
    zeigeLand();
  });
  zeigeLand();
}

function zeigeLand(): void {
  const ohneAbruf = OHNE_ABRUF.find(({ name }) => name === landwahl.value);
  element('mit-abruf').hidden = ohneAbruf !== undefined;
  element('ohne-abruf').hidden = ohneAbruf === undefined;
  element('ohne-abruf').textContent = ohneAbruf?.grund ?? '';
  if (ohneAbruf) return;
  const { name, beispiel: adresse, wartezeit }: Land = LAENDER[gewaehltesLand()];
  adressfeld.placeholder = adresse;
  element('landesname').textContent = name;
  element('wartezeit').textContent = wartezeit ? ` Die ersten Vorschläge brauchen hier etwa ${wartezeit} Sekunden.` : '';
}

/** Sucht das Haus. Ist die Eingabe nicht eindeutig, wählt man es aus einer Liste. */
async function sucheAdresse(): Promise<void> {
  adresswahl.schliesse();
  // Auch ohne Adressfeld könnte das Formular abgeschickt werden.
  if (arbeitet || !adressfeld.value.trim() || element('mit-abruf').hidden) return;
  raeumeAuf();
  sperre(true);
  meldung.textContent = 'Adresse wird gesucht …';
  fortschritt.removeAttribute('value');
  try {
    const { genau, vorschlaege: haeuser } = await sucheFuer(gewaehltesLand()).findeHaus(adressfeld.value);
    sperre(false);
    if (genau) void lade(genau);
    else zeigeListe(vorschlaege, haeuser.map((haus) => ({ ...alsVorschlag(haus), gewaehlt: () => void lade(haus) })));
  } catch (ursache) {
    zeigeFehler(erklaere(ursache));
  }
}

/** Holt die Umgebung eines Hauses vom Land und hebt es im Plan hervor. */
async function lade(ziel: Adresse | Haus): Promise<void> {
  if (arbeitet) return;
  const land = gewaehltesLand();
  raeumeAuf();
  adressfeld.value = bezeichne(ziel);
  sperre(true);
  meldung.textContent = 'Lage des Hauses wird gesucht …';
  fortschritt.removeAttribute('value');
  try {
    const haus = await sucheFuer(land).holeLage(ziel);
    ladeUmgebung(land, haus);
  } catch (ursache) {
    zeigeFehler(erklaere(ursache));
  }
}

/** Lädt den Plan neu, wenn eine andere Umgebung gewählt ist. Bis dahin bleibt der alte stehen. */
function passeUmgebungAn(): void {
  // Läuft noch etwas, geht es danach hier weiter.
  if (!geladen || arbeitet || zeichnet) return;
  const { land, haus, kantenlaenge: bisher } = geladen;
  if (Number(umgebung.value) === bisher) return;
  // In einer kleineren Umgebung kann der Ausschnitt fehlen.
  if (Number(umgebung.value) < bisher) setzeAusschnitt(undefined);
  fehler.hidden = true;
  zeichnet = true;
  pruefeSpeichern();
  ladeUmgebung(land, haus, () => {
    umgebung.value = String(bisher);
    zeichnet = false;
    zeichneNeu();
  });
}

/** Mit `gescheitert` bleibt der vorige Plan bei einer Störung stehen. */
function ladeUmgebung(land: Landeskuerzel, haus: Adresse, gescheitert?: () => void): void {
  const name = bezeichne(haus);
  element('erfunden').hidden = true;
  const ort = { x: haus.ort.minX, y: haus.ort.minY };
  const kantenlaenge = Number(umgebung.value);
  let gezeigt = false;
  beauftrage({ art: 'lade', land, ort, kantenlaenge, einstellungen: leseEinstellungen() }, 'Katasterdaten werden geladen …', {
    fertig: (umwandlung) => {
      zeigeErgebnis(name, name.replace(/[\\/:*?"<>|]/g, '-'), umwandlung);
      if (gezeigt) return passeUmgebungAn();
      gezeigt = true;
      geladen = { land, haus, kantenlaenge };
      const quelle = element('quelle');
      quelle.textContent = quellenvermerk(LAENDER[land]);
      quelle.hidden = false;
      const gleiche = ({ strasse, hausnummer }: Adresse): boolean =>
        vereinfache(strasse) === vereinfache(haus.strasse) && vereinfache(hausnummer) === vereinfache(haus.hausnummer);
      // Aus dem Plan kommt auch der Umriss des Hauses.
      const imPlan = umwandlung.adressen.find(gleiche) ?? haus;
      suchfeld.trage(imPlan);
      vorschau.markiere(imPlan);
      // Sonst sähe man von der neuen Umgebung nichts.
      if (gescheitert) vorschau.zeigeAlles();
      passeUmgebungAn();
    },
    gescheitert,
    behalten: gescheitert !== undefined,
  });
}

/** Lässt den Worker arbeiten. Er behält die Daten danach für andere Einstellungen. */
function beauftrage(auftrag: Auftrag, taetigkeit: string, { fertig, auswahl: waehleAus, gescheitert, behalten = false }: {
  fertig: (umwandlung: Umwandlung) => void;
  auswahl?: (dateien: { name: string; groesse: number }[]) => void;
  gescheitert?: (() => void) | undefined;
  /** Der gezeigte Plan bleibt bei einer Störung stehen. */
  behalten?: boolean;
}): void {
  sperre(true);
  meldung.textContent = taetigkeit;
  fortschritt.value = 0;
  merkeArbeit(true);

  // Ein vorhandener behält seine Daten, bis die neuen da sind.
  arbeiter ??= new Arbeiter();
  const vorher = arbeiter.onmessage;
  arbeiter.onmessage = ({ data }: MessageEvent<Antwort>) => {
    if (data.art === 'gelesen') fortschritt.value = data.anteil;
    else if (data.art === 'zeichnet') {
      meldung.textContent = 'Plan wird gezeichnet …';
      fortschritt.removeAttribute('value');
    } else {
      if (data.art === 'fertig') {
        try {
          fertig(data);
        } catch (ursache) {
          // Auch die Vorschau braucht viel Speicher.
          beende();
          zeigeFehler(erklaere(ursache));
        }
        return;
      }
      if (data.art === 'fehler' && behalten) {
        // Der alte Plan gehört weiter zum alten Auftrag.
        arbeiter!.onmessage = vorher;
        sperre(false);
        meldeFehler(data.meldung);
        gescheitert?.();
        return;
      }
      beende();
      if (data.art === 'auswahl') waehleAus?.(data.dateien);
      else {
        zeigeFehler(data.meldung);
        gescheitert?.();
      }
    }
  };
  // Tritt zum Beispiel ein, wenn der Arbeitsspeicher nicht reicht, auch beim Übergeben des fertigen Plans.
  arbeiter.onerror = arbeiter.onmessageerror = () => {
    beende();
    zeigeFehler(ZU_GROSS);
  };
  arbeiter.postMessage(auftrag);
}

eingabe.addEventListener('change', () => {
  const datei = eingabe.files?.[0];
  if (datei) wandle(datei);
  // Sonst löst dieselbe Datei beim nächsten Mal kein Ereignis aus.
  eingabe.value = '';
});

adresssuche.addEventListener('submit', (ereignis) => {
  ereignis.preventDefault();
  void sucheAdresse();
});
umgebung.addEventListener('change', passeUmgebungAn);
richteLandwahlEin();
beispielknopf.addEventListener('click', () => wandle(beispiel));

// Gilt für die ganze Seite. Sonst öffnet der Browser eine daneben abgelegte Datei.
addEventListener('dragover', (ereignis) => {
  ereignis.preventDefault();
  ablage.classList.toggle('bereit', !arbeitet);
});
addEventListener('dragleave', (ereignis) => {
  if (!ereignis.relatedTarget) ablage.classList.remove('bereit');
});
addEventListener('drop', (ereignis) => {
  ereignis.preventDefault();
  ablage.classList.remove('bereit');
  const datei = ereignis.dataTransfer?.files[0];
  if (datei) wandle(datei);
});

for (const id of ['massstab', 'fuellung', 'nullpunkt']) element(id).addEventListener('change', zeichneNeu);
// Die Eingabetaste würde das Formular sonst abschicken und die Seite neu laden.
einstellungen.addEventListener('submit', (ereignis) => ereignis.preventDefault());
element('alle-ebenen').addEventListener('click', () => blende(ebenenfelder.keys(), true));
element('keine-ebene').addEventListener('click', () => blende(ebenenfelder.keys(), false));

waehlen.addEventListener('click', () => waehle(waehlen.getAttribute('aria-pressed') !== 'true'));
entfernen.addEventListener('click', () => {
  setzeAusschnitt(undefined);
  // Der Knopf verschwindet, die Tastatur soll in der Nähe weitermachen.
  waehlen.focus();
  zeichneNeu();
});
addEventListener('keydown', (ereignis) => {
  if (ereignis.key === 'Escape') waehle(false);
});
element('alles').addEventListener('click', vorschau.zeigeAlles);
element('naeher').addEventListener('click', vorschau.naeher);
element('weiter').addEventListener('click', vorschau.weiter);

// Wer die Seite selbst verlässt oder neu lädt, braucht keine Erklärung.
addEventListener('pagehide', () => merkeArbeit(false));
if (wurdeAbgebrochen()) zeigeFehler(NEU_GELADEN);

speichern.addEventListener('click', () => {
  if (!dxf) return;
  const adresse = URL.createObjectURL(new Blob([dxf.inhalt], { type: 'application/dxf' }));
  const verweis = document.createElement('a');
  verweis.href = adresse;
  verweis.download = dxf.name;
  verweis.click();
  setTimeout(() => URL.revokeObjectURL(adresse), 60_000);
});
