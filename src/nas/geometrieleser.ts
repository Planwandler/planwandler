import { leseKoordinaten, verbindeZuLinie, verbindeZuRing, type Ecke, type Flaeche, type Punkt, type Segment } from './geometrie.ts';

export interface Geometrien {
  flaechen: Flaeche[];
  linien: Ecke[][];
  punkte: Punkt[];
}

/** Setzt aus den GML-Elementen eines Objekts seine Flächen, Linien und Punkte zusammen. */
export class Geometrieleser {
  /** Kurvenstücke des Rings oder der freien Linie, die gerade gelesen wird. */
  #kurve: { art: 'ring' | 'linie' | 'verbund'; segmente: Segment[] } | undefined;
  #segmentArt: Segment['art'] | undefined;
  #text: string | undefined;

  oeffne(name: string): void {
    switch (name) {
      case 'exterior':
      case 'interior':
        this.#kurve = { art: 'ring', segmente: [] };
        break;
      case 'CompositeCurve':
        this.#kurve ??= { art: 'verbund', segmente: [] };
        break;
      case 'Curve':
        this.#kurve ??= { art: 'linie', segmente: [] };
        break;
      case 'LineString':
        this.#kurve ??= { art: 'linie', segmente: [] };
        this.#segmentArt = 'linie';
        break;
      case 'LineStringSegment':
      case 'LinearRing':
        this.#segmentArt = 'linie';
        break;
      case 'Arc':
        this.#segmentArt = 'bogen';
        break;
      case 'posList':
      case 'pos':
        this.#text = '';
        break;
      case 'Point':
      case 'MultiPoint':
      case 'pointMember':
      case 'MultiCurve':
      case 'curveMember':
      case 'segments':
      case 'Ring':
      case 'Surface':
      case 'MultiSurface':
      case 'surfaceMember':
      case 'patches':
      case 'Polygon':
      case 'PolygonPatch':
        break;
      default:
        // Auslassen würde einen falschen Plan ergeben.
        throw new Error(`Geometrie „${name}“ wird nicht unterstützt`);
    }
  }

  lies(text: string): void {
    if (this.#text !== undefined) this.#text += text;
  }

  schliesse(name: string, ziel: Geometrien): void {
    if (name === 'pos') {
      ziel.punkte.push(...leseKoordinaten(this.#text ?? ''));
      this.#text = undefined;
    } else if (name === 'posList') {
      if (!this.#segmentArt || !this.#kurve) throw new Error('Koordinaten ohne Kurvenart');
      this.#kurve.segmente.push({ art: this.#segmentArt, punkte: leseKoordinaten(this.#text ?? '') });
      this.#text = undefined;
      this.#segmentArt = undefined;
    } else if ((['Curve', 'LineString'].includes(name) && this.#kurve?.art === 'linie') || (name === 'CompositeCurve' && this.#kurve?.art === 'verbund')) {
      ziel.linien.push(verbindeZuLinie(this.#kurve.segmente));
      this.#kurve = undefined;
    } else if (name === 'exterior') {
      ziel.flaechen.push({ aussen: verbindeZuRing(this.#kurve!.segmente), innen: [] });
      this.#kurve = undefined;
    } else if (name === 'interior') {
      const flaeche = ziel.flaechen.at(-1);
      if (!flaeche) throw new Error('Loch ohne Außenring');
      flaeche.innen.push(verbindeZuRing(this.#kurve!.segmente));
      this.#kurve = undefined;
    }
  }
}
