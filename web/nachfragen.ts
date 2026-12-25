/** Verteilt Fragen an einen langsamen Dienst, während jemand tippt. Kommt ohne Browser aus, damit es sich testen lässt. */

/** So lange sammelt die erste Frage Buchstaben. Weitertippen verlängert das nicht, sonst käme auf dem Handy lange nichts. */
const SAMMELN = 200;
/** Danach gilt eine Antwort als verschollen, und die nächste Frage darf los. */
const GEDULD = 5000;

export interface Nachfragen {
  frage(eingabe: string): void;
  /** Was noch unterwegs ist, wird nicht mehr gezeigt. */
  verwirf(): void;
}

/**
 * Es läuft nur eine Frage zur Zeit, denn mehrere bremsen sich im Mobilnetz gegenseitig aus.
 * `zeige` bekommt auch Antworten, die das Weitertippen schon überholt hat. Dann ist `aktuell` falsch, und die nächste Frage ist unterwegs.
 */
export function richteNachfragenEin<T>(hole: (eingabe: string) => Promise<T>, zeige: (antwort: T, aktuell: boolean) => void): Nachfragen {
  let neueste = '';
  let sammelt: ReturnType<typeof setTimeout> | undefined;
  /** Seit wann die laufende Frage unterwegs ist. */
  let unterwegsSeit: number | undefined;
  /** Nur die zuletzt gestellte Frage zählt. */
  let stand = 0;

  async function stelle(): Promise<void> {
    sammelt = undefined;
    const nummer = ++stand;
    const eingabe = neueste;
    unterwegsSeit = Date.now();
    const antwort = await hole(eingabe);
    if (nummer !== stand) return;
    unterwegsSeit = undefined;
    const aktuell = eingabe === neueste;
    zeige(antwort, aktuell);
    if (!aktuell) void stelle();
  }

  return {
    frage(eingabe) {
      neueste = eingabe;
      if (sammelt !== undefined || (unterwegsSeit !== undefined && Date.now() - unterwegsSeit < GEDULD)) return;
      sammelt = setTimeout(stelle, SAMMELN);
    },
    verwirf() {
      clearTimeout(sammelt);
      sammelt = unterwegsSeit = undefined;
      stand++;
    },
  };
}
