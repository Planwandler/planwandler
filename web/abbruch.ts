/**
 * Reicht der Speicher nicht, lädt vor allem ein Handy die Seite ohne Meldung neu. Damit sie das danach erklären kann,
 * merkt sich der Tab, dass gerade gearbeitet wird, und sonst nichts.
 */
const NAME = 'arbeitet';

export function merkeArbeit(laeuft: boolean): void {
  try {
    if (laeuft) sessionStorage.setItem(NAME, 'ja');
    else sessionStorage.removeItem(NAME);
  } catch {
    // Manche Browser verbieten das Merken. Dann fehlt nur die Erklärung.
  }
}

/** Sagt nach dem Laden, ob die Seite mitten in der Arbeit verschwunden ist, und vergisst es dann. */
export function wurdeAbgebrochen(): boolean {
  try {
    return sessionStorage.getItem(NAME) !== null;
  } catch {
    return false;
  } finally {
    merkeArbeit(false);
  }
}
