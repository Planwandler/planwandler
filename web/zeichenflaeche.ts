/** Verbindet Canvas, Maus, Finger und Tastatur mit Ansicht und Vorschau. */
import { abstand, type Bereich, type Punkt } from '../src/nas/geometrie.ts';
import { flurstueckAn } from '../src/plan/flurstueck.ts';
import type { Umwandlung } from '../src/umwandeln.ts';
import { greife, passeEin, verschiebe, springeZu, versetze, zoome, zuPlan, spanneAuf, type Ansicht } from './ansicht.ts';
import { bereiteVor, zeichne, zeichneMarke, zeichneRahmen, type Markierung, type Vorlage } from './vorschau.ts';

/** Zoomfaktor je Tastendruck oder Klick und je Pixel am Mausrad. */
const STUFE = 1.5;
const JE_RADPIXEL = 0.002;
/** Höchstens so viele Pixel je Drehung, sonst springen Mäuse mit grobem Rad. */
const RAD_GRENZE = 200;
/** Pixel je Zeile und je Seite, wenn der Browser das Mausrad nicht in Pixeln meldet. */
const RAD_EINHEIT = [1, 16, 400];
const SCHRITT_PX = 80;
/** So weit lässt sich gegenüber dem ganzen Plan herauszoomen, zum Beispiel zu Namen weit außerhalb. */
const HERAUS = 10;
const HOECHSTENS_PIXEL_JE_METER = 500;
/** So viele Meter sind um eine gesuchte Adresse zu sehen, auch auf dem Handy mit lesbaren Hausnummern. */
const UMKREIS = 60;
/** Eine kürzere Bewegung ist wohl ein Klick, sie verschiebt nichts und zieht kein Rechteck auf. Finger wackeln mehr als die Maus. */
const mindestzug = ({ pointerType }: PointerEvent): number => (pointerType === 'touch' ? 10 : 5);

export interface Zeichenflaeche {
  /** Passt einen neuen Plan ein. Ändert sich nur der gezeigte, bleibt die Ansicht stehen. */
  zeige(umwandlung: Pick<Umwandlung, 'plan' | 'umgebung' | 'flurstuecke' | 'ausdehnung' | 'versatz'>): void;
  zeigeAlles(): void;
  naeher(): void;
  weiter(): void;
  /** Ziehen die linke Taste und ein einzelner Finger ein Rechteck auf, oder verschieben sie den Plan? */
  waehle(aktiv: boolean): void;
  /** Umrahmt den Ausschnitt, in amtlicher Lage. */
  rahme(ausschnitt: Bereich | undefined): void;
  /** Springt zu einer Adresse in amtlicher Lage und hebt ihr Haus hervor. Ohne Angabe verschwindet die Markierung. */
  markiere(adresse: Markierung | undefined): void;
  leere(): void;
}

export interface Rueckmeldungen {
  /** Bekommt jedes fertige Rechteck, in amtlicher Lage. */
  aufgezogen(ausschnitt: Bereich): void;
  /** Bekommt die Kennung des angeklickten oder angetippten Flurstücks. Ein Klick daneben meldet nichts. */
  angeklickt(flurstueck: string): void;
}

function kopiere(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const bild = document.createElement('canvas');
  bild.width = canvas.width;
  bild.height = canvas.height;
  bild.getContext('2d')!.drawImage(canvas, 0, 0);
  return bild;
}

export function richteEin(canvas: HTMLCanvasElement, { aufgezogen, angeklickt }: Rueckmeldungen): Zeichenflaeche {
  const stift = canvas.getContext('2d')!;
  let vorlage: Vorlage | undefined;
  let umgebung: Vorlage | undefined;
  let flurstuecke: Umwandlung['flurstuecke'] = [];
  let alles: Bereich | undefined;
  let ansicht: Ansicht | undefined;
  let nullpunkt: Punkt | undefined;
  let waehlt = false;
  let ausschnitt: Bereich | undefined;
  let marke: Markierung | undefined;
  /** Ecken des Rechtecks, das gerade entsteht, in amtlicher Lage und in Pixeln. */
  let zug: { von: Punkt; bis: Punkt; start: Punkt } | undefined;
  /** Solange niemand die Ansicht ändert, bleibt der ganze Plan auch bei neuer Fenstergröße sichtbar. */
  let eingepasst = true;
  /** Der fertige Plan als Bild. Während ein Rechteck entsteht, ändert sich nur der Rahmen darüber. */
  let hintergrund: { bild: HTMLCanvasElement; vorlage: Vorlage; ansicht: Ansicht } | undefined;
  let geplant = false;

  /** Zeichnet höchstens einmal je Bild, auch wenn die Maus öfter meldet. */
  function plane(): void {
    if (geplant) return;
    geplant = true;
    requestAnimationFrame(() => {
      geplant = false;
      if (!vorlage || !ansicht) return;
      const dichte = devicePixelRatio;
      const [breite, hoehe] = [Math.round(ansicht.breite * dichte), Math.round(ansicht.hoehe * dichte)];
      // Das Setzen leert die Fläche, deshalb nur bei Änderung.
      if (canvas.width !== breite) canvas.width = breite;
      if (canvas.height !== hoehe) canvas.height = hoehe;
      if (zug && hintergrund?.vorlage === vorlage && hintergrund.ansicht === ansicht && hintergrund.bild.width === breite) {
        stift.setTransform(1, 0, 0, 1, 0, 0);
        stift.clearRect(0, 0, breite, hoehe);
        stift.drawImage(hintergrund.bild, 0, 0);
      } else {
        zeichne(stift, vorlage, ansicht, dichte, umgebung);
        hintergrund = zug && { bild: kopiere(canvas), vorlage, ansicht };
      }
      const rahmen = zug ? spanneAuf(zug.von, zug.bis) : ausschnitt;
      // Der Rahmen bleibt amtlich, stattdessen rückt die Ansicht zurück.
      if (rahmen) zeichneRahmen(stift, rahmen, versetze(ansicht, nullpunkt), dichte);
      if (marke) zeichneMarke(stift, marke, versetze(ansicht, nullpunkt), dichte);
    });
  }

  function passeAn(): void {
    const { clientWidth: breite, clientHeight: hoehe } = canvas;
    if (!alles || breite === 0 || hoehe === 0) return;
    ansicht = eingepasst || !ansicht ? passeEin(alles, breite, hoehe) : { ...ansicht, breite, hoehe };
    plane();
  }

  function setze(neu: Ansicht): void {
    ansicht = neu;
    eingepasst = false;
    plane();
  }

  function zoomgrenzen(bereich: Bereich, { breite, hoehe }: Ansicht): { min: number; max: number } {
    const ganz = passeEin(bereich, breite, hoehe).pixelJeMeter;
    return { min: ganz / HERAUS, max: Math.max(HOECHSTENS_PIXEL_JE_METER, ganz) };
  }

  function vergroessere(faktor: number, anker?: Punkt): void {
    if (!ansicht || !alles) return;
    const { breite, hoehe } = ansicht;
    setze(zoome(ansicht, faktor, anker ?? { x: breite / 2, y: hoehe / 2 }, zoomgrenzen(alles, ansicht)));
  }

  function schiebe(rechts: number, runter: number): void {
    if (ansicht) setze(verschiebe(ansicht, rechts, runter));
  }

  function zeigeAlles(): void {
    eingepasst = true;
    passeAn();
  }

  canvas.addEventListener('wheel', (ereignis) => {
    ereignis.preventDefault();
    const weg = ereignis.deltaY * RAD_EINHEIT[ereignis.deltaMode]!;
    const faktor = Math.exp(-Math.min(Math.max(weg, -RAD_GRENZE), RAD_GRENZE) * JE_RADPIXEL);
    vergroessere(faktor, { x: ereignis.offsetX, y: ereignis.offsetY });
  }, { passive: false });

  const amtlich = ({ offsetX, offsetY }: MouseEvent): Punkt =>
    zuPlan(versetze(ansicht!, nullpunkt), { x: Math.min(Math.max(offsetX, 0), canvas.clientWidth), y: Math.min(Math.max(offsetY, 0), canvas.clientHeight) });

  function verwerfeZug(): void {
    zug = undefined;
    plane();
  }

  /** Gedrückte Maus oder aufliegende Finger, höchstens zwei, auf der Zeichenfläche in Pixeln. */
  const zeiger = new Map<number, Punkt>();
  const stelleVon = ({ offsetX: x, offsetY: y }: PointerEvent): Punkt => ({ x, y });
  let griff: Punkt | undefined;
  /** Der Zeiger hat sich seit dem Drücken weit genug bewegt, um den Plan zu verschieben. */
  let schiebt = false;
  canvas.addEventListener('pointerdown', (ereignis) => {
    // Linke Taste oder gedrücktes Mausrad wie in Zeichenprogrammen.
    if (ereignis.button > 1 || !ansicht || zeiger.size === 2) return;
    canvas.setPointerCapture(ereignis.pointerId);
    const stelle = stelleVon(ereignis);
    zeiger.set(ereignis.pointerId, stelle);
    if (zeiger.size === 2) {
      // Zwei Finger zoomen immer, auch wenn der erste schon ein Rechteck aufzieht.
      griff = undefined;
      verwerfeZug();
      return;
    }
    if (waehlt && ereignis.button === 0) {
      const ecke = amtlich(ereignis);
      zug = { von: ecke, bis: ecke, start: stelle };
      return;
    }
    griff = stelle;
    schiebt = false;
  });
  // Verhindert das automatische Scrollen bei gedrücktem Mausrad.
  canvas.addEventListener('mousedown', (ereignis) => {
    if (ereignis.button === 1) ereignis.preventDefault();
  });
  canvas.addEventListener('pointermove', (ereignis) => {
    if (!ansicht || !alles || !zeiger.has(ereignis.pointerId)) return;
    const stelle = stelleVon(ereignis);
    const vorher = [...zeiger.values()];
    zeiger.set(ereignis.pointerId, stelle);
    if (vorher.length === 2) {
      setze(greife(ansicht, vorher as [Punkt, Punkt], [...zeiger.values()] as [Punkt, Punkt], zoomgrenzen(alles, ansicht)));
      return;
    }
    if (zug) {
      zug.bis = amtlich(ereignis);
      plane();
    }
    if (!griff) return;
    if (!schiebt && abstand(stelle, griff) < mindestzug(ereignis)) return;
    schiebt = true;
    canvas.classList.add('zieht');
    schiebe(stelle.x - griff.x, stelle.y - griff.y);
    griff = stelle;
  });
  canvas.addEventListener('pointerup', (ereignis) => {
    if (ereignis.button !== 0) return;
    const stelle = stelleVon(ereignis);
    if (griff && !schiebt && ansicht) {
      const flurstueck = flurstueckAn(flurstuecke, zuPlan(ansicht, stelle));
      if (flurstueck) angeklickt(flurstueck);
    }
    if (!zug) return;
    const { von, start } = zug;
    const bis = amtlich(ereignis);
    verwerfeZug();
    const weite = Math.min(Math.abs(stelle.x - start.x), Math.abs(stelle.y - start.y));
    if (weite >= mindestzug(ereignis)) aufgezogen(spanneAuf(von, bis));
  });
  canvas.addEventListener('lostpointercapture', (ereignis) => {
    // Ein dritter Finger zählt nicht.
    if (!zeiger.delete(ereignis.pointerId)) return;
    verwerfeZug();
    // Nach dem Zoomen verschiebt der übrige Finger weiter, soll beim Abheben aber kein Flurstück wählen.
    [griff] = zeiger.values();
    schiebt = griff !== undefined;
    canvas.classList.remove('zieht');
  });

  const TASTEN: Record<string, () => void> = {
    ArrowLeft: () => schiebe(SCHRITT_PX, 0),
    ArrowRight: () => schiebe(-SCHRITT_PX, 0),
    ArrowUp: () => schiebe(0, SCHRITT_PX),
    ArrowDown: () => schiebe(0, -SCHRITT_PX),
    '+': () => vergroessere(STUFE),
    '-': () => vergroessere(1 / STUFE),
    0: zeigeAlles,
  };
  canvas.addEventListener('keydown', (ereignis) => {
    // Strg und + vergrößert weiterhin die ganze Seite.
    const befehl = ereignis.ctrlKey || ereignis.metaKey || ereignis.altKey ? undefined : TASTEN[ereignis.key];
    if (!befehl) return;
    ereignis.preventDefault();
    befehl();
  });

  new ResizeObserver(passeAn).observe(canvas);

  return {
    zeige({ plan, umgebung: rundherum, flurstuecke: anklickbar, ausdehnung, versatz }) {
      if (!vorlage) eingepasst = true;
      // Die Quelle steht fest in der Ecke, im Plan läge sie beim Zoomen mitten im Bild.
      vorlage = bereiteVor({ ...plan, texte: plan.texte.filter(({ ebene }) => ebene !== 'QUELLE') });
      umgebung = rundherum && bereiteVor(rundherum);
      flurstuecke = anklickbar;
      // Nur nach den Linien: In Schleswig-Holstein stehen Bahnnamen weit außerhalb.
      alles = ausdehnung;
      if (ansicht) ansicht = versetze(ansicht, nullpunkt, versatz);
      nullpunkt = versatz;
      passeAn();
    },
    zeigeAlles,
    naeher: () => vergroessere(STUFE),
    weiter: () => vergroessere(1 / STUFE),
    waehle(aktiv) {
      waehlt = aktiv;
      canvas.classList.toggle('waehlt', aktiv);
      verwerfeZug();
    },
    rahme(neu) {
      ausschnitt = neu;
      plane();
    },
    markiere(adresse) {
      marke = adresse;
      if (adresse && ansicht) setze(versetze(springeZu(ansicht, adresse.ort, UMKREIS), undefined, nullpunkt));
      else plane();
    },
    leere() {
      vorlage = umgebung = alles = ansicht = nullpunkt = ausschnitt = marke = zug = undefined;
      griff = undefined;
      zeiger.clear();
      flurstuecke = [];
    },
  };
}
