/** Zugriff auf die amtlichen Testdaten. Sie liegen nur lokal und werden nicht verteilt. */
import { createReadStream } from 'node:fs';
import { NasLeser, type NasErgebnis } from '../../src/nas/leser.ts';

export const SN = 'testdaten/sn-nas/GID7_Bestandsdaten_Ostritz_oEToBs.xml';
export const SH = 'testdaten/sh-nas/ALKIS-Testdaten_im_NAS-Format.xml';
export const SH_DXF = 'testdaten/sh-dxf/ALKIS-Testdaten_im_DXF-Format_AC2004_UTM.dxf';

export async function liesDatei(pfad: string): Promise<NasErgebnis> {
  const leser = new NasLeser();
  for await (const stueck of createReadStream(pfad, 'utf8')) leser.schreibe(stueck as string);
  return leser.beende();
}
