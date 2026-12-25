/** Eingabefeld mit Vorschlägen für Adressen, auch mit Tastatur und Vorleseprogramm bedienbar. */
import type { Adresse } from '../src/plan/adressen.ts';
import type { Haus } from './hauslage.ts';
import { richteNachfragenEin } from './nachfragen.ts';
import { alsVorschlag, bezeichne, suche, vereinfache, type Vorschlag } from './suche.ts';

export interface Suchfeld<Ziel> {
  /** Bietet diese Adressen an. Ohne Adressen verschwindet das Feld. */
  setze(adressen: Ziel[]): void;
  /** Trägt eine Adresse ein, die schon im Plan markiert ist. */
  trage(adresse: Adresse): void;
  leere(): void;
  /** Klappt die Vorschläge zu, auch solche, die noch unterwegs sind. */
  schliesse(): void;
}

/**
 * `gewaehlt` bekommt die ausgesuchte Adresse, oder nichts, sobald das Feld geleert wird.
 * Mit `frage` kommen die Vorschläge von dort statt aus `setze`. Dann ist keiner vorausgewählt, und die Eingabetaste schickt das Formular ab.
 */
export function richteSucheEin<Ziel extends Adresse | Haus>(
  bereich: HTMLElement, gewaehlt: (adresse: Ziel | undefined) => void, frage?: (eingabe: string) => Promise<Vorschlag<Ziel>[]>,
): Suchfeld<Ziel> {
  const feld = bereich.querySelector('input')!;
  const liste = bereich.querySelector('ul')!;
  const nichts = bereich.querySelector<HTMLElement>('.nichts');
  const ansage = bereich.querySelector<HTMLElement>('[role=status]')!;
  let adressen: Ziel[] = [];
  let treffer: Vorschlag<Ziel>[] = [];
  let aktiv = -1;
  const nachfragen = frage && richteNachfragenEin(frage, (neu, aktuell) => {
    // Was zum weitergetippten Text noch passt, hilft schon, bis die genaue Antwort da ist.
    const passend = aktuell ? neu : neu.filter(({ text }) => vereinfache(text).startsWith(vereinfache(feld.value)));
    if (!aktuell && passend.length === 0) return;
    // Eine unveränderte Liste bleibt stehen, sonst geht ein Fingertipp darauf verloren.
    if (passend.length > 0 && JSON.stringify(passend) === JSON.stringify(treffer)) return;
    klappeZu();
    zeige(passend);
  });

  function schliesse(): void {
    nachfragen?.verwirf();
    klappeZu();
  }

  function klappeZu(): void {
    treffer = [];
    aktiv = -1;
    liste.hidden = true;
    if (nichts) nichts.hidden = true;
    feld.setAttribute('aria-expanded', 'false');
    feld.removeAttribute('aria-activedescendant');
  }

  function hebeHervor(nummer: number): void {
    aktiv = nummer;
    [...liste.children].forEach((eintrag, i) => eintrag.setAttribute('aria-selected', String(i === aktiv)));
    feld.setAttribute('aria-activedescendant', liste.children[aktiv]!.id);
    liste.children[aktiv]!.scrollIntoView({ block: 'nearest' });
  }

  function schlageVor(): void {
    schliesse();
    ansage.textContent = '';
    if (!feld.value.trim()) return;
    zeige(suche(adressen, feld.value).map(alsVorschlag));
    if (nichts && treffer.length === 0) {
      nichts.hidden = false;
      ansage.textContent = nichts.textContent;
    }
  }

  function zeige(neu: Vorschlag<Ziel>[]): void {
    treffer = neu;
    ansage.textContent = treffer.length === 0 ? '' : `${treffer.length} ${treffer.length === 1 ? 'Vorschlag' : 'Vorschläge'}`;
    if (treffer.length === 0) return;
    liste.replaceChildren(...treffer.map((vorschlag, i) => {
      const eintrag = document.createElement('li');
      eintrag.id = `${liste.id}-${i}`;
      eintrag.role = 'option';
      eintrag.textContent = vorschlag.text;
      if (vorschlag.angabe) {
        const angabe = document.createElement('small');
        angabe.textContent = vorschlag.angabe;
        eintrag.append(' ', angabe);
      }
      eintrag.addEventListener('click', () => waehle(vorschlag));
      return eintrag;
    }));
    liste.hidden = false;
    liste.scrollTop = 0;
    feld.setAttribute('aria-expanded', 'true');
    if (!frage) hebeHervor(0);
  }

  function waehle({ text, adresse, eingabe }: Vorschlag<Ziel>): void {
    feld.value = eingabe?.text ?? text;
    schliesse();
    if (eingabe) {
      feld.setSelectionRange(eingabe.schreibmarke, eingabe.schreibmarke);
      ansage.textContent = eingabe.weiter ? '' : 'Jetzt die Hausnummer eintippen.';
      if (eingabe.weiter) nachfragen?.frage(feld.value);
    }
    if (!adresse) return;
    ansage.textContent = frage ? '' : `${feld.value} ist im Plan markiert.`;
    // Sonst verdeckt die Bildschirmtastatur den Plan.
    if (matchMedia('(pointer: coarse)').matches) feld.blur();
    gewaehlt(adresse);
  }

  feld.addEventListener('input', () => {
    // Die alten Vorschläge bleiben stehen, bis die neuen da sind, sonst flackert die Liste.
    if (nachfragen && feld.value.trim()) nachfragen.frage(feld.value);
    else schlageVor();
    if (!feld.value) gewaehlt(undefined);
  });
  feld.addEventListener('focus', () => feld.select());
  feld.addEventListener('blur', schliesse);
  // Der Klick auf einen Vorschlag soll das Feld nicht verlassen, sonst wäre die Liste vorher weg.
  liste.addEventListener('mousedown', (ereignis) => ereignis.preventDefault());
  feld.addEventListener('keydown', (ereignis) => {
    if (ereignis.isComposing) return;
    const { key } = ereignis;
    if (key === 'Enter') {
      if (frage && aktiv < 0) return;
      if (treffer.length === 0) schlageVor();
      if (treffer.length > 0) waehle(treffer[aktiv]!);
    } else if (key === 'Escape' && treffer.length > 0) schliesse();
    else if ((key === 'ArrowDown' || key === 'ArrowUp') && treffer.length > 0) {
      hebeHervor(key === 'ArrowDown' ? (aktiv + 1) % treffer.length : (aktiv <= 0 ? treffer.length : aktiv) - 1);
    } else return;
    ereignis.preventDefault();
  });

  return {
    setze(neu) {
      adressen = neu;
      bereich.hidden = neu.length === 0;
    },
    trage(adresse) {
      feld.value = bezeichne(adresse);
    },
    leere() {
      feld.value = ansage.textContent = '';
      schliesse();
    },
    schliesse,
  };
}
