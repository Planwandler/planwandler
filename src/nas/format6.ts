/** Das ältere Format 6.0 nennt einige Angaben anders. Hier steht, wie sie im Format 7 heißen. */

/** Je Objektart die alten Felder. Manche fassen mehrere neue zusammen, dann entscheidet der Wert. */
export const ALTE_FELDER: Partial<Record<string, Record<string, (wert: string) => string>>> = {
  AX_Bodenschaetzung: {
    kulturart: () => 'nutzungsart',
    zustandsstufeOderBodenstufe: (wert) => wert.startsWith('2') ? 'bodenstufe' : 'zustandsstufe',
    entstehungsartOderKlimastufeWasserverhaeltnisse: (wert) =>
      wert.startsWith('6') ? 'klimastufe' : wert.startsWith('7') ? 'wasserverhaeltnisse' : 'entstehungsart',
  },
  AX_GrablochDerBodenschaetzung: { bodenzahlOderGruenlandgrundzahl: () => 'bodenzahlOderGruenlandgrundzahlGrabloch' },
};
