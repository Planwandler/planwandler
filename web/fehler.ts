/** So melden Browser, dass der Speicher nicht reicht. InternalError gibt es nur in Firefox. */
const SPEICHERMANGEL = ['RangeError', 'InternalError', 'QuotaExceededError', 'DataCloneError'];

const RAT = 'Schließe andere Tabs und Programme und versuche es noch einmal. Hilft das nicht, nimm einen Computer mit mehr Speicher ' +
  'oder bitte das Amt um ein kleineres Gebiet.';

/**
 * Macht aus einem Fehler eine Meldung für die Seite. Eigene Meldungen sind schon verständlich,
 * die des Browsers sind englisch und nennen keinen nächsten Schritt.
 */
export function erklaere(fehler: unknown): string {
  const name = fehler instanceof Error || fehler instanceof DOMException ? fehler.name : '';
  if (name === 'Error') return (fehler as Error).message;
  if (name === 'NotReadableError' || name === 'NotFoundError') {
    return 'Die Datei lässt sich nicht mehr lesen. Vielleicht wurde sie verschoben, geändert oder ein anderes Programm benutzt sie. Wähle sie noch einmal aus.';
  }
  if (SPEICHERMANGEL.includes(name)) return ZU_GROSS;
  return 'Beim Umwandeln ist etwas schiefgegangen. Lade die Seite neu und versuche es noch einmal.';
}

export const ZU_GROSS = 'Die Umwandlung wurde abgebrochen, wahrscheinlich ist die Datei für diesen Browser zu groß. ' +
  RAT;

/** Für den Fall, dass der Browser die Seite mitten in der Arbeit neu geladen hat. */
export const NEU_GELADEN = 'Der Browser hat die Seite beim Umwandeln neu geladen, wahrscheinlich reichte der Arbeitsspeicher nicht. ' + RAT;
