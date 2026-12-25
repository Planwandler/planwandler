import type { NasObjekt, Nutzungsart } from '../nas/leser.ts';
import type { Fuellebene, Plan } from './modell.ts';

const NUTZUNG: Record<Nutzungsart, Fuellebene> = {
  AX_Wohnbauflaeche: 'FUELLUNG_SIEDLUNG',
  AX_IndustrieUndGewerbeflaeche: 'FUELLUNG_SIEDLUNG',
  AX_Halde: 'FUELLUNG_SIEDLUNG',
  AX_Bergbaubetrieb: 'FUELLUNG_SIEDLUNG',
  AX_TagebauGrubeSteinbruch: 'FUELLUNG_SIEDLUNG',
  AX_FlaecheGemischterNutzung: 'FUELLUNG_SIEDLUNG',
  AX_FlaecheBesondererFunktionalerPraegung: 'FUELLUNG_SIEDLUNG',
  AX_SportFreizeitUndErholungsflaeche: 'FUELLUNG_SIEDLUNG',
  AX_Friedhof: 'FUELLUNG_SIEDLUNG',
  AX_Strassenverkehr: 'FUELLUNG_VERKEHR',
  AX_Weg: 'FUELLUNG_VERKEHR',
  AX_Platz: 'FUELLUNG_VERKEHR',
  AX_Bahnverkehr: 'FUELLUNG_VERKEHR',
  AX_Flugverkehr: 'FUELLUNG_VERKEHR',
  AX_Schiffsverkehr: 'FUELLUNG_VERKEHR',
  AX_Landwirtschaft: 'FUELLUNG_VEGETATION',
  AX_Wald: 'FUELLUNG_VEGETATION',
  AX_Gehoelz: 'FUELLUNG_VEGETATION',
  AX_Heide: 'FUELLUNG_VEGETATION',
  AX_Moor: 'FUELLUNG_VEGETATION',
  AX_Sumpf: 'FUELLUNG_VEGETATION',
  AX_UnlandVegetationsloseFlaeche: 'FUELLUNG_VEGETATION',
  AX_Fliessgewaesser: 'FUELLUNG_GEWAESSER',
  AX_Hafenbecken: 'FUELLUNG_GEWAESSER',
  AX_StehendesGewaesser: 'FUELLUNG_GEWAESSER',
  AX_Meer: 'FUELLUNG_GEWAESSER',
};

/** Füllt zuerst die Nutzung und darüber die Gebäude. */
export function fuelleFlaechen(objekte: NasObjekt[], plan: Plan): void {
  const fuelle = (ebeneVon: (typ: string) => Fuellebene | undefined): void => {
    for (const { id, typ, flaechen } of objekte) {
      const ebene = ebeneVon(typ);
      if (ebene) plan.fuellungen.push(...flaechen.map(({ aussen, innen }) => ({ ebene, gruppe: id, ringe: [aussen, ...innen] })));
    }
  };
  fuelle((typ) => (Object.hasOwn(NUTZUNG, typ) ? NUTZUNG[typ as Nutzungsart] : undefined));
  fuelle((typ) => (typ === 'AX_Gebaeude' ? 'FUELLUNG_GEBAEUDE' : undefined));
}
