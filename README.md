# Planwandler

Erzeugt aus deutschen Katasterdaten (ALKIS) beschriftete Lagepläne als DXF. Läuft vollständig im Browser, ohne eigenen Server.

> Die Pläne sind keine amtlichen Lagepläne und ersetzen keine Vermessung.

## Im Browser benutzen

**➜ [planwandler.github.io/planwandler](https://planwandler.github.io/planwandler/)**

Seite öffnen, Bundesland und Adresse eingeben, Plan als DXF speichern. Mehr ist nicht nötig: keine Installation, keine Anmeldung, keine Kosten.

## Funktionen

- Lageplan zu einer Adresse in allen Bundesländern außer Bayern, direkt aus den offenen Diensten der Länder
- Eigene NAS-Dateien (GeoInfoDok 7.1) als `.xml` oder `.zip`, Verarbeitung nur auf dem eigenen Gerät
- Flurstücke, Gebäude, Grenzpunkte, Hausnummern, Geschosszahlen, Straßennamen, Nutzung, Bodenschätzung und mehr auf eigenen Ebenen
- Vorschau mit Adresssuche, Ausschnitt oder einzelnem Flurstück
- Maßstab, farbige Flächen, verschobener Nullpunkt und sichtbare Ebenen einstellbar
- Kommandozeile für eigene NAS-Dateien
- Eigentümer- und Buchungsdaten werden weder abgefragt noch übernommen

## So funktioniert es

Die Bundesländer stellen ihre Katasterdaten über offene Schnittstellen (WFS) bereit, allerdings als Rohdaten und je nach Land in einem anderen Format.
Planwandler macht daraus einen einheitlichen Plan:

1. **Suchen:** Der Browser fragt beim gewählten Land nach der Adresse und bekommt die Lage des Hauses.
2. **Laden:** Er holt die Katasterdaten der Umgebung direkt vom Land. Bei einer eigenen Datei entfallen die ersten beiden Schritte.
3. **Verknüpfen:** Flurstücke, Gebäude, Nummern und Namen werden einander zugeordnet und beschriftet.
4. **Zeichnen:** Aus dem fertigen Plan entstehen die Vorschau und die DXF-Datei.

Alles davon läuft im Browser. Einen eigenen Server gibt es nicht, GitHub Pages liefert nur die Seite selbst aus.

## Ausgabe

DXF im Format AutoCAD 2000, Einheit Meter, Koordinaten in ETRS89/UTM (Zone 32 oder 33).

| Ebenen | Inhalt |
|---|---|
| `GRENZE`, `FLURGRENZE`, `GEMEINDEGRENZE`, `GRENZPUNKT` | Grenzen und Grenzpunkte |
| `FLURSTUECKSNUMMER`, `ZUORDNUNGSPFEIL`, `ZUORDNUNGSHAKEN` | Flurstücksnummern und ihre Zuordnung |
| `GEBAEUDE`, `GEBAEUDETEIL`, `HAUSNUMMER`, `GESCHOSSE` | Gebäude |
| `BAUWERK`, `WEG`, `WALL` | Bauwerke, Wege, Wälle und Knicks |
| `STRASSENNAME`, `GEWAESSERNAME`, `LAGENAME` | Namen |
| `NUTZUNG_UMRISS`, `BODENSCHAETZUNG`, `BEWERTUNG` | Nutzung und Boden |
| `SYMBOL`, `FLIESSRICHTUNG` | Symbole |
| `FUELLUNG_*` | farbige Flächen, nur auf Wunsch |
| `QUELLE`, `NULLPUNKT` | Notizen unter dem Plan |

## Einschränkungen

- Bayern gibt Flurstücke nicht kostenlos heraus, dort geht es nur mit einer eigenen Datei.
- Baden-Württemberg, Berlin, Hamburg, Rheinland-Pfalz, Saarland, Sachsen-Anhalt, Schleswig-Holstein und Thüringen liefern nur ein vereinfachtes
  Kataster. Je nach Land fehlen Grenzpunkte, Geschosszahlen, Symbole oder die Bodenschätzung. Die Seite zeigt beim Plan an, was fehlt.
- Eigene Dateien sind nur mit Daten aus Sachsen und Schleswig-Holstein getestet. Das ältere Format 6 wird bei eigenen Dateien nicht unterstützt.
- Böschungen und Flächenmuster werden nicht gezeichnet, gebogene Straßennamen gerade gesetzt.
- Bei kleineren Maßstäben als 1:500 und an engen Kreuzungen in Berlin können sich Texte überlappen.
- Manche Länder blockieren Anfragen über ein VPN. Schleswig-Holstein beantwortet nur Seiten mit `https`, nicht `http://localhost`.

## Datenschutz

Bei der Adresssuche fragt der Browser direkt beim gewählten Bundesland an und überträgt die Eingabe schon beim Tippen, danach die Lage des
Hauses. Eigene Dateien verlassen das Gerät nicht. Eine Content Security Policy beschränkt die gebaute Seite auf die Dienste der Länder.

Eigene NAS-Dateien können Angaben zu Eigentümern enthalten. Der Leser übernimmt nur Objekte einer Positivliste, Tests prüfen das.

---

## Für Entwickler

Dieser Teil ist nur für dich, wenn du am Code arbeiten oder die Kommandozeile nutzen willst. Zum Erstellen von Plänen reicht die Webseite.

### Lokal starten

Voraussetzung ist [Node.js](https://nodejs.org) ab Version 26.

```sh
npm ci
npm run web
```

Die Webseite läuft dann unter <http://localhost:5173>.

| Befehl | Zweck |
|---|---|
| `npm run web` | Entwicklungsserver |
| `npm run web:bauen` | fertige Seite nach `dist/` bauen |
| `npm run web:ansehen` | gebaute Seite lokal anzeigen |
| `npm run konvertiere` | Kommandozeile |
| `npm test` | Tests |
| `npm run typecheck` | Typprüfung |

### Kommandozeile

```sh
npm run konvertiere -- <NAS-Datei.xml> [Ziel.dxf] [Optionen]
```

| Option | Wirkung |
|---|---|
| `--massstab 1000` | Schriftgrößen für einen Ausdruck in 1:1000, Standard ist 1:500 |
| `--nullpunkt` | verschiebt den Plan in die Nähe von 0/0 und notiert den Versatz im Plan |
| `--fuellung` | füllt Gebäude und Nutzungsflächen farbig |

Ohne Zielangabe landet die DXF in `ausgabe/`. Eine vorhandene Datei wird überschrieben. ZIP-Archive nimmt nur die Webseite an.

### Aufbau

| Pfad | Aufgabe |
|---|---|
| `src/nas` | liest Katasterdaten stückweise |
| `src/plan` | verknüpft die Objekte zum Lageplan und schneidet Teile aus |
| `src/dxf` | schreibt die DXF |
| `src/umwandeln.ts` | gemeinsamer Ablauf für Kommandozeile und Webseite |
| `src/cli.ts` | Kommandozeile |
| `web` | Webseite, Umwandlung im Web Worker, Vorschau auf einem Canvas |
| `web/laender.ts` | Dienste, Quellen und Besonderheiten der Länder |
| `test` | Tests mit selbst geschriebenen Beispielen |

Einzelne Tests brauchen amtliche Testdaten in `testdaten/` oder DWG TrueView und werden sonst übersprungen.

### Eigene Instanz

`.github/workflows/seite.yml` prüft jede Änderung und veröffentlicht `main` auf GitHub Pages. Das Impressum kommt aus drei Secrets, ohne sie wird
nicht veröffentlicht: `BETREIBER_NAME`, `BETREIBER_ANSCHRIFT` und `BETREIBER_EMAIL`. Lokal wirken gleichnamige Umgebungsvariablen.

## Mitmachen

Fehlerberichte und Pull Requests sind willkommen, siehe [CONTRIBUTING.md](CONTRIBUTING.md).

## Lizenz

Der Quellcode ist offen und steht unter der [PolyForm Noncommercial License 1.0.0](LICENSE): Nutzen, Ändern und Weitergeben sind für nicht
kommerzielle Zwecke erlaubt. Den Code oder eine Kopie der Seite zu verkaufen ist nicht erlaubt.

Die Webseite und die damit erzeugten Pläne darf jeder kostenlos nutzen, auch für bezahlte Projekte.

Für die Katasterdaten gelten die Lizenzen der Länder. Der Quellenvermerk unter dem Plan muss bei den meisten Ländern erhalten bleiben. Lizenzen der
Bibliotheken: [`web/public/lizenzen.txt`](web/public/lizenzen.txt).
