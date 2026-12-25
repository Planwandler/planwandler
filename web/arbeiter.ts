/** Liest und wandelt die Datei neben der Seite um, damit diese bedienbar bleibt. */
import { NasLeser, type NasErgebnis } from '../src/nas/leser.ts';
import { umwandler } from '../src/umwandeln.ts';
import { istArchiv, listeXml, oeffne } from './archiv.ts';
import { erklaere } from './fehler.ts';
import { LAENDER, quellenvermerk } from './laender.ts';
import { ladeUmgebung } from './landesdienst.ts';
import type { Antwort, Auftrag, Leseauftrag } from './nachrichten.ts';

/** Behält die gelesenen Daten im Speicher, damit andere Einstellungen kein erneutes Lesen brauchen. */
let wandle: ReturnType<typeof umwandler> | undefined;

const antworte = (antwort: Antwort): void => self.postMessage(antwort);

interface Quelle {
  strom: ReadableStream<Uint8Array>;
  groesse: number;
}

/** Liefert den Inhalt der XML-Datei, auch aus einem Archiv. Ist dort noch eine Auswahl nötig, fragt die Seite nach. */
async function findeQuelle({ datei, ausArchiv }: Leseauftrag): Promise<Quelle | undefined> {
  if (!await istArchiv(datei)) return { strom: datei.stream(), groesse: datei.size };
  const dateien = await listeXml(datei);
  const gewaehlt = dateien.length === 1 ? dateien[0] : dateien.find(({ name }) => name === ausArchiv);
  if (gewaehlt) return { strom: await oeffne(datei, gewaehlt), groesse: gewaehlt.groesse };
  antworte({ art: 'auswahl', dateien: dateien.map(({ name, groesse }) => ({ name, groesse })) });
  return undefined;
}

async function lies({ strom, groesse }: Quelle): Promise<NasErgebnis> {
  const leser = new NasLeser();
  const stuecke = strom.getReader();
  // Ein Umlaut kann auf zwei Stücke verteilt sein, der Dekodierer merkt sich den Anfang.
  const dekodierer = new TextDecoder();
  let bisher = 0;
  let gemeldet = 0;
  for (;;) {
    const { done, value } = await stuecke.read();
    if (done) break;
    leser.schreibe(dekodierer.decode(value, { stream: true }));
    bisher += value.length;
    if (bisher - gemeldet < groesse / 100) continue;
    gemeldet = bisher;
    antworte({ art: 'gelesen', anteil: bisher / groesse });
  }
  leser.schreibe(dekodierer.decode());
  return leser.beende();
}

self.onmessage = async ({ data }: MessageEvent<Auftrag>): Promise<void> => {
  try {
    if (data.art === 'lies') {
      const quelle = await findeQuelle(data);
      if (!quelle) return;
      wandle = umwandler(await lies(quelle));
    } else if (data.art === 'lade') {
      const land = LAENDER[data.land];
      wandle = umwandler(await ladeUmgebung(land, data.ort, data.kantenlaenge, (url, anfrage) => fetch(url, anfrage),
        (anteil) => antworte({ art: 'gelesen', anteil })), quellenvermerk(land));
    }
    if (!wandle) return;
    antworte({ art: 'zeichnet' });
    antworte({ art: 'fertig', ...wandle(data.einstellungen) });
  } catch (fehler) {
    antworte({ art: 'fehler', meldung: erklaere(fehler) });
  }
};
