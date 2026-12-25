import { describe, expect, it } from 'vitest';
import { erklaere } from '../web/fehler.ts';

describe('erklaere', () => {
  it('übernimmt eigene Meldungen unverändert', () => {
    expect(erklaere(new Error('Das ist keine NAS-Datei.'))).toBe('Das ist keine NAS-Datei.');
  });

  it.each(['NotReadableError', 'NotFoundError'])('erklärt, wenn die Datei nicht mehr lesbar ist: %s', (name) => {
    expect(erklaere(new DOMException('The requested file could not be read', name))).toMatch(/nicht mehr lesen.*noch einmal aus/);
  });

  it.each([
    new RangeError('Array buffer allocation failed'),
    // Der fertige Plan passt beim Übergeben an die Seite nicht mehr in den Speicher.
    new DOMException('Data cannot be cloned, out of memory.', 'DataCloneError'),
    new DOMException('The quota has been exceeded.', 'QuotaExceededError'),
    // Firefox meldet Speichermangel mit einem eigenen Fehlertyp.
    Object.assign(new Error('allocation size overflow'), { name: 'InternalError' }),
  ])('erklärt zu wenig Speicher: %s', (fehler) => {
    expect(erklaere(fehler)).toMatch(/zu groß.*Computer.*kleineres Gebiet/);
  });

  it.each([new TypeError('x is undefined'), 'kaputt', undefined])('zeigt keine internen Meldungen: %s', (fehler) => {
    expect(erklaere(fehler)).toMatch(/^Beim Umwandeln ist etwas schiefgegangen.*neu/);
  });
});
