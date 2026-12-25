/** Baut kleine ZIP-Archive für Tests. */
import { crc32, deflateRawSync } from 'node:zlib';

export interface Eintrag {
  name: string;
  inhalt: string;
  /** Ohne Kompression ablegen. */
  roh?: boolean;
  verschluesselt?: boolean;
  /** Falsche Prüfsumme, wie nach einem fehlerhaften Download. */
  beschaedigt?: boolean;
  /** Länge des Zusatzfelds vor den Daten. Sie darf vom Inhaltsverzeichnis abweichen. */
  zusatz?: number;
  /** Verfahren, das Browser nicht entpacken können. */
  verfahren?: number;
}

const felder = (...werte: [groesse: 2 | 4, wert: number][]): Buffer => {
  const puffer = Buffer.alloc(werte.reduce((summe, [groesse]) => summe + groesse, 0));
  let stelle = 0;
  for (const [groesse, wert] of werte) stelle = puffer.writeUIntLE(wert, stelle, groesse);
  return puffer;
};

export function zip(eintraege: Eintrag[], kommentar = ''): Blob {
  const daten: Buffer[] = [];
  const verzeichnis: Buffer[] = [];
  let versatz = 0;
  for (const e of eintraege) {
    const name = Buffer.from(e.name);
    const inhalt = Buffer.from(e.inhalt);
    const gepackt = e.roh ? inhalt : deflateRawSync(inhalt);
    const kopf = felder([2, 0x0800 | (e.verschluesselt ? 1 : 0)], [2, e.verfahren ?? (e.roh ? 0 : 8)], [4, 0],
      [4, (crc32(inhalt) + (e.beschaedigt ? 1 : 0)) >>> 0], [4, gepackt.length], [4, inhalt.length], [2, name.length]);
    const zusatz = Buffer.alloc(e.zusatz ?? 0);
    const stueck = Buffer.concat([felder([4, 0x04034b50], [2, 20]), kopf, felder([2, zusatz.length]), name, zusatz, gepackt]);
    verzeichnis.push(felder([4, 0x02014b50], [2, 20], [2, 20]), kopf, felder([2, 0], [2, 0], [2, 0], [2, 0], [4, 0], [4, versatz]), name);
    daten.push(stueck);
    versatz += stueck.length;
  }
  const liste = Buffer.concat(verzeichnis);
  const ende = felder([4, 0x06054b50], [2, 0], [2, 0], [2, eintraege.length], [2, eintraege.length], [4, liste.length], [4, versatz], [2, kommentar.length]);
  return new Blob([Buffer.concat([...daten, liste, ende, Buffer.from(kommentar)])]);
}
