import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { setzeEin } from '../web/betreiber.ts';

const seite = setzeEin(readFileSync('web/index.html', 'utf8'), { GITHUB_REPOSITORY: 'Muster/plan' });
const angabe = (muster: RegExp): string => muster.exec(seite)?.[1] ?? '';

/** Breite und Höhe stehen in jeder PNG-Datei an derselben Stelle. */
function groesse(datei: string): number[] {
  const png = readFileSync(`web/public/${datei}`);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

describe('Bilder der Seite', () => {
  it('haben ein Icon für den Browser-Tab und eines für den Startbildschirm', () => {
    expect(existsSync(`web/public/${angabe(/rel="icon" href="\.\/([^"]+)"/)}`)).toBe(true);
    expect(groesse(angabe(/rel="apple-touch-icon" href="\.\/([^"]+)"/))).toEqual([180, 180]);
  });

  it('zeigen beim Teilen eine Vorschau mit voller Adresse und richtiger Größe', () => {
    const bild = angabe(/og:image" content="https:\/\/muster\.github\.io\/plan\/([^"]+)"/);
    expect(groesse(bild).map(String)).toEqual([angabe(/og:image:width" content="(\d+)"/), angabe(/og:image:height" content="(\d+)"/)]);
    expect(angabe(/og:image:alt" content="([^"]+)"/)).not.toBe('');
    expect(angabe(/twitter:card" content="([^"]+)"/)).toBe('summary_large_image');
  });
});
