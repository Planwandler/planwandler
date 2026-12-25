import { NasLeser } from '../../src/nas/leser.ts';
import { erstellePlan } from '../../src/plan/aufloesen.ts';
import type { Plan } from '../../src/plan/modell.ts';
import { auszug } from './nas.ts';

/** Plan im Maßstab 1:500 aus einzelnen NAS-Objekten. */
export function plane(...objekte: string[]): Plan {
  const leser = new NasLeser();
  leser.schreibe(auszug(...objekte));
  return erstellePlan(leser.beende().objekte, { massstab: 500 });
}
