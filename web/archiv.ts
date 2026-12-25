/** Liest XML-Dateien aus einem ZIP-Archiv, ohne es ganz in den Speicher zu laden. */

export interface Archivdatei {
  /** Pfad im Archiv. */
  name: string;
  /** Größe nach dem Entpacken in Byte. */
  groesse: number;
  gepackt: number;
  /** Beginn des Eintrags im Archiv. */
  versatz: number;
  pruefsumme: number;
  verfahren: number;
  verschluesselt: boolean;
}

const EINTRAG = 0x04034b50;
const VERZEICHNIS = 0x02014b50;
const ENDE = 0x06054b50;
const ENDE_LAENGE = 22;
/** Steht anstelle einer Größe oder Position, die nur in der Erweiterung ZIP64 angegeben ist. */
const ZIP64 = 0xffffffff;

const beschaedigt = (ursache?: unknown): Error =>
  new Error('Das ZIP-Archiv ist beschädigt oder unvollständig. Bitte noch einmal herunterladen.', { cause: ursache });

const ansicht = async (teil: Blob): Promise<DataView> => new DataView(await teil.arrayBuffer());

export async function istArchiv(datei: Blob): Promise<boolean> {
  const anfang = await ansicht(datei.slice(0, 4));
  return anfang.byteLength === 4 && [EINTRAG, ENDE].includes(anfang.getUint32(0, true));
}

/** Nennt alle XML-Dateien im Archiv und erklärt, wenn es keine gibt. */
export async function listeXml(archiv: Blob): Promise<Archivdatei[]> {
  const alle = await liesVerzeichnis(archiv);
  const xml = alle.filter(({ name }) => /\.xml$/i.test(name) && !/(^|\/)(__MACOSX\/|\._)/.test(name));
  if (xml.length > 0) return xml;
  throw new Error(alle.some(({ name }) => /\.zip$/i.test(name))
    ? 'Das Archiv enthält keine XML-Datei, aber weitere ZIP-Archive. Bitte entpacken und das passende Archiv wählen.'
    : 'Das Archiv enthält keine XML-Datei. Vielleicht ist es eine Lieferung in einem anderen Format. Bitte das Amt um Daten im Format NAS.');
}

async function liesVerzeichnis(archiv: Blob): Promise<Archivdatei[]> {
  // Das Ende steht ganz hinten, danach folgt höchstens ein Kommentar von 65.535 Byte.
  const schluss = await ansicht(archiv.slice(-(ENDE_LAENGE + 0xffff)));
  let ende = schluss.byteLength - ENDE_LAENGE;
  while (ende >= 0 && !(schluss.getUint32(ende, true) === ENDE && ende + ENDE_LAENGE + schluss.getUint16(ende + 20, true) === schluss.byteLength)) ende--;
  if (ende < 0) throw beschaedigt();
  const anzahl = schluss.getUint16(ende + 10, true);
  const laenge = schluss.getUint32(ende + 12, true);
  const beginn = schluss.getUint32(ende + 16, true);
  if (anzahl === 0xffff || laenge === ZIP64 || beginn === ZIP64) throw zuGross();

  const verzeichnis = await ansicht(archiv.slice(beginn, beginn + laenge));
  const dateien: Archivdatei[] = [];
  try {
    for (let i = 0, stelle = 0; i < anzahl; i++) {
      const zahl = (versatz: number): number => verzeichnis.getUint32(stelle + versatz, true);
      const kurz = (versatz: number): number => verzeichnis.getUint16(stelle + versatz, true);
      if (zahl(0) !== VERZEICHNIS) throw beschaedigt();
      dateien.push({
        name: new TextDecoder().decode(new Uint8Array(verzeichnis.buffer, stelle + 46, kurz(28))),
        verschluesselt: (kurz(8) & 1) === 1, verfahren: kurz(10), pruefsumme: zahl(16), gepackt: zahl(20), groesse: zahl(24), versatz: zahl(42),
      });
      stelle += 46 + kurz(28) + kurz(30) + kurz(32);
    }
  } catch (fehler) {
    // Zugriffe hinter das Ende melden sich als RangeError.
    throw fehler instanceof RangeError ? beschaedigt(fehler) : fehler;
  }
  return dateien;
}

const zuGross = (): Error => new Error('Das ZIP-Archiv ist zu groß. Bitte entpacken und die XML-Datei wählen.');

/** Entpackt eine Datei stückweise und prüft am Ende, ob sie vollständig und unverändert ist. */
export async function oeffne(archiv: Blob, datei: Archivdatei): Promise<ReadableStream<Uint8Array>> {
  if (datei.verschluesselt) throw new Error('Das ZIP-Archiv ist mit einem Passwort geschützt. Bitte entpacken und die XML-Datei wählen.');
  if (datei.verfahren !== 0 && datei.verfahren !== 8) {
    throw new Error('Das ZIP-Archiv ist auf eine Art gepackt, die der Browser nicht kennt. Bitte entpacken und die XML-Datei wählen.');
  }
  if ([datei.gepackt, datei.groesse, datei.versatz].includes(ZIP64)) throw zuGross();
  const kopf = await ansicht(archiv.slice(datei.versatz, datei.versatz + 30));
  if (kopf.byteLength < 30 || kopf.getUint32(0, true) !== EINTRAG) throw beschaedigt();
  const beginn = datei.versatz + 30 + kopf.getUint16(26, true) + kopf.getUint16(28, true);
  const gepackt = archiv.slice(beginn, beginn + datei.gepackt).stream();
  return pruefe(datei.verfahren === 0 ? gepackt : gepackt.pipeThrough(new DecompressionStream('deflate-raw')), datei);
}

function pruefe(strom: ReadableStream<Uint8Array>, { groesse, pruefsumme }: Archivdatei): ReadableStream<Uint8Array> {
  const leser = strom.getReader();
  let gelesen = 0;
  let summe = 0xffffffff;
  return new ReadableStream({
    async pull(ziel) {
      const { done, value } = await leser.read().catch((fehler: unknown) => { throw beschaedigt(fehler); });
      if (!done) {
        gelesen += value.length;
        summe = crc32(summe, value);
        ziel.enqueue(value);
        return;
      }
      if (gelesen !== groesse || (summe ^ 0xffffffff) >>> 0 !== pruefsumme) throw beschaedigt();
      ziel.close();
    },
    cancel: (grund) => leser.cancel(grund),
  });
}

const TABELLE = Int32Array.from({ length: 256 }, (_, byte) => {
  let wert = byte;
  for (let i = 0; i < 8; i++) wert = wert & 1 ? (wert >>> 1) ^ 0xedb88320 : wert >>> 1;
  return wert;
});

function crc32(summe: number, stueck: Uint8Array): number {
  let wert = summe;
  for (let i = 0; i < stueck.length; i++) wert = TABELLE[(wert ^ stueck[i]!) & 0xff]! ^ (wert >>> 8);
  return wert;
}
