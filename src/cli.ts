import { createReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { NasLeser, type NasErgebnis } from './nas/leser.ts';
import { wandleUm, type Einstellungen } from './umwandeln.ts';

const AUFRUF = `Aufruf: npm run konvertiere -- <NAS-Datei.xml> [Ziel.dxf] [Optionen]
  --massstab 1000   Schriftgrößen für einen Ausdruck in 1:1000, ohne Angabe 1:500
  --nullpunkt       Plan in die Nähe von 0/0 verschieben, der Versatz wird notiert
  --fuellung        Gebäude und Nutzungsflächen farbig füllen`;

const MASSSTAB = { min: 50, max: 10_000, standard: 500 };

interface Auftrag {
  eingabe: string;
  ausgabe: string;
  einstellungen: Einstellungen;
}

function leseAuftrag(argumente: string[]): Auftrag {
  const { values, positionals } = zerlege(argumente);
  const [eingabe, ziel, ...rest] = positionals;
  if (!eingabe) throw new Error(`Es ist keine NAS-Datei angegeben.\n${AUFRUF}`);
  if (rest.length > 0) {
    throw new Error(`Es sind zu viele Dateien angegeben. Pfade mit Leerzeichen gehören in Anführungszeichen.\n${AUFRUF}`);
  }
  if (extname(eingabe).toLowerCase() === '.zip') throw new Error('Das ist ein ZIP-Archiv. Bitte zuerst entpacken und die enthaltene XML-Datei angeben.');
  const ausgabe = ziel ?? join('ausgabe', `${basename(eingabe, extname(eingabe))}.dxf`);
  if (extname(ausgabe).toLowerCase() !== '.dxf') throw new Error('Die Zieldatei muss auf .dxf enden.');
  const { nullpunkt, fuellung } = values;
  return { eingabe, ausgabe, einstellungen: { massstab: leseMassstab(values.massstab), nullpunkt, fuellung } };
}

function zerlege(argumente: string[]) {
  try {
    return parseArgs({
      args: argumente,
      allowPositionals: true,
      options: { massstab: { type: 'string' }, nullpunkt: { type: 'boolean' }, fuellung: { type: 'boolean' } },
    });
  } catch {
    throw new Error(`Eine Option ist unbekannt oder unvollständig.\n${AUFRUF}`);
  }
}

/** Erlaubt `1000` und `1:1000`. */
function leseMassstab(angabe: string | undefined): number {
  if (angabe === undefined) return MASSSTAB.standard;
  const zahl = Number(/^(?:1:)?(\d+)$/.exec(angabe.trim())?.[1]);
  if (zahl >= MASSSTAB.min && zahl <= MASSSTAB.max) return zahl;
  throw new Error(`Der Maßstab muss eine ganze Zahl von ${MASSSTAB.min} bis ${MASSSTAB.max} sein, zum Beispiel --massstab 1000 für 1:1000.`);
}

async function lies(eingabe: string): Promise<NasErgebnis> {
  const leser = new NasLeser();
  try {
    for await (const stueck of createReadStream(eingabe, 'utf8')) leser.schreibe(stueck as string);
  } catch (fehler) {
    const { code } = fehler as NodeJS.ErrnoException;
    if (!code) throw fehler;
    if (code === 'ENOENT') throw new Error(`Die Datei wurde nicht gefunden: ${eingabe}`);
    if (code === 'EISDIR') throw new Error(`Das ist ein Ordner, keine Datei: ${eingabe}`);
    throw new Error(`Die Datei lässt sich nicht öffnen. Fehlt die Berechtigung oder benutzt sie ein anderes Programm? ${eingabe}`);
  }
  return leser.beende();
}

async function speichere(ausgabe: string, dxf: string): Promise<void> {
  try {
    await mkdir(dirname(resolve(ausgabe)), { recursive: true });
    await writeFile(ausgabe, dxf, 'latin1');
  } catch {
    throw new Error(`Der Plan wurde nicht gespeichert. Ist er noch in einem anderen Programm geöffnet oder der Ordner schreibgeschützt? ${ausgabe}`);
  }
}

async function main(): Promise<void> {
  const { eingabe, ausgabe, einstellungen } = leseAuftrag(process.argv.slice(2));
  const { dxf, zusammenfassung } = wandleUm(await lies(eingabe), einstellungen);
  await speichere(ausgabe, dxf);

  for (const zeile of zusammenfassung) console.log(zeile);
  console.log(`Gespeichert: ${ausgabe}`);
}

main().catch((fehler: Error) => {
  console.error(`Fehler: ${fehler.message}`);
  process.exitCode = 1;
});
