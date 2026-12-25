# Mitmachen

Schön, dass du helfen willst. Auch kleine Hinweise sind willkommen.

## Fehler melden

Lege ein [Issue](../../issues) an und beschreibe:

- Bundesland und Adresse, oder dass es eine eigene Datei war
- was du erwartet hast und was stattdessen passiert ist, gern mit Bild
- Browser und Betriebssystem

**Lade keine Katasterdateien hoch.** Sie können Namen und Anschriften von Eigentümern enthalten, und oft erlaubt das Amt keine
Weitergabe. Nimm auch keine Adresse, die niemand mit dir verbinden soll: Issues sind öffentlich. Meist zeigt sich der Fehler
auch an einem anderen Haus.

## Code beitragen

1. Größere Änderungen vorher in einem Issue absprechen, damit keine Arbeit umsonst ist.
2. Repo forken, Änderung in einem eigenen Branch machen, Pull Request stellen.
3. `npm test`, `npm run typecheck` und `npm run web:bauen` müssen ohne Fehler durchlaufen. GitHub prüft das auch selbst.

Dabei gilt:

- **Keine Eigentümerdaten:** Personen, Anschriften, Namensnummern und Buchungsdaten werden nie gelesen, abgefragt, ausgegeben oder in
  Fehlermeldungen gezeigt. Neue Felder kommen einzeln auf die Positivliste.
- **Keine amtlichen Daten im Repo:** Testbeispiele selbst ausdenken, keine Ausschnitte aus amtlichen Dateien oder Antworten der Dienste.
- **Erst der Test:** Zu jeder Änderung am Verhalten gehört ein Test.
- **Kern ohne Node und Browser:** `src/nas`, `src/plan` und `src/dxf` laufen überall. Nur `src/cli.ts` greift auf Dateien zu.
- **Nur löschbare TypeScript-Syntax:** keine Enums, keine Parameter-Properties, denn Node führt die Dateien direkt aus.
- **Dienste schonen:** höchstens etwa vier Anfragen gleichzeitig, Sperren nicht umgehen.

## Lizenz deiner Beiträge

Mit einem Pull Request stellst du deinen Beitrag unter die Lizenz des Projekts, [PolyForm Noncommercial 1.0.0](LICENSE). Du erlaubst außerdem, dass
er Teil der kostenlosen Webseite ist, die jeder nutzen darf, auch für bezahlte Projekte. Trage nur bei, was du selbst
geschrieben hast oder weitergeben darfst.
