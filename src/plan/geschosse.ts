import { liegtInnen, type Flaeche, type Punkt } from '../nas/geometrie.ts';
import type { NasObjekt } from '../nas/leser.ts';
import { ZIFFERNBREITE } from './beschriftung.ts';
import type { Plan } from './modell.ts';

const PAPIER_MM = 1.75;
/** So viele Stellen je Richtung werden im Gebäude auf freien Platz geprüft. */
const RASTER = 15;

/**
 * Schreibt die Geschosszahl römisch in jedes Gebäude, für das sie angegeben ist.
 * Die NAS-Datei nennt keine Position, deshalb wird die freieste Stelle im Grundriss gesucht.
 */
export function beschrifteGeschosse(objekte: NasObjekt[], plan: Plan, massstab: number): void {
  // Einmal vorab, denn große Pläne haben tausende Gebäude und Texte.
  const uebrige = plan.texte.map(({ x, y, hoehe, inhalt }) => ({ x, y, hoehe, halbeBreite: (inhalt.length * hoehe * ZIFFERNBREITE) / 2 }));
  const grundhoehe = (PAPIER_MM * massstab) / 1000;
  for (const { id, typ, felder, flaechen } of objekte) {
    const anzahl = Number(felder.anzahlDerOberirdischenGeschosse);
    const flaeche = flaechen[0];
    if (typ !== 'AX_Gebaeude' || !flaeche || !Number.isInteger(anzahl) || anzahl < 1) continue;
    const { x, y, platz } = freiesteStelle(flaeche, uebrige);
    plan.texte.push({
      ebene: 'GESCHOSSE', inhalt: roemisch(anzahl), x, y, traeger: [id], drehung: 0, horizontal: 'mitte', vertikal: 'mitte',
      hoehe: Math.min(grundhoehe, Math.max(platz * 1.4, grundhoehe / 2)),
    });
  }
}

export function roemisch(zahl: number): string {
  const stufen: [number, string][] = [
    [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let rest = zahl;
  let ergebnis = '';
  for (const [wert, zeichen] of stufen) {
    for (; rest >= wert; rest -= wert) ergebnis += zeichen;
  }
  return ergebnis;
}

interface Textplatz extends Punkt {
  hoehe: number;
  halbeBreite: number;
}

/** Punkt im Grundriss mit dem größten Abstand zu Wänden und vorhandenen Texten. Bögen zählen vereinfacht als Gerade. */
function freiesteStelle({ aussen, innen }: Flaeche, texte: Textplatz[]): Punkt & { platz: number } {
  const xs = aussen.map((e) => e.x);
  const ys = aussen.map((e) => e.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const kanten = [aussen, ...innen].flatMap((ring) => ring.map((p, i) => [p, ring[(i + 1) % ring.length]!] as const));
  const nahe = texte.filter((t) =>
    t.x > minX - t.halbeBreite && t.x < maxX + t.halbeBreite && t.y > minY - t.hoehe && t.y < maxY + t.hoehe);

  let beste = { x: (minX + maxX) / 2, y: (minY + maxY) / 2, platz: 0 };
  for (let i = 1; i < RASTER; i++) {
    for (let j = 1; j < RASTER; j++) {
      const punkt = { x: minX + ((maxX - minX) * i) / RASTER, y: minY + ((maxY - minY) * j) / RASTER };
      if (!liegtInnen(punkt, kanten)) continue;
      const platz = Math.min(
        ...kanten.map(([a, b]) => abstandZurKante(punkt, a, b)),
        ...nahe.map((t) => Math.hypot(punkt.x - t.x, punkt.y - t.y) - t.halbeBreite),
      );
      if (platz > beste.platz) beste = { ...punkt, platz };
    }
  }
  return beste;
}

export function abstandZurKante(p: Punkt, a: Punkt, b: Punkt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
