import { defineConfig, loadEnv, type Plugin } from 'vite';
import { setzeEin, VORSATZ } from './betreiber.ts';
import { erlaubteVerbindungen } from './laender.ts';

/**
 * Erlaubt der fertigen Seite nur Verbindungen zu den Diensten der Länder: Adresssuche und Katasterdaten.
 * Eigene Dateien verlassen den Rechner nicht, dafür gibt es im Programm keinen Weg.
 * Der Worker steckt als Blob in der Seite, nur so gilt die Regel auch für ihn. Beim Entwickeln braucht Vite selbst Verbindungen.
 */
const REGELN = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self' data:", 'worker-src blob:',
  `connect-src ${erlaubteVerbindungen().join(' ')}`, "base-uri 'none'", "form-action 'none'",
].join('; ');

const nurLandesdienste: Plugin = {
  name: 'nur-landesdienste',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: REGELN }, injectTo: 'head-prepend' },
  ],
};

const betreiberangaben = (umgebung: Record<string, string>): Plugin => ({
  name: 'betreiberangaben',
  transformIndexHtml: { order: 'pre', handler: (html) => setzeEin(html, umgebung) },
});

export default defineConfig(({ mode }) => ({
  // Relative Pfade, damit die Seite auch in einem Unterordner läuft.
  base: './',
  build: { outDir: '../dist', emptyOutDir: true, modulePreload: false },
  plugins: [betreiberangaben(loadEnv(mode, import.meta.dirname, VORSATZ)), nurLandesdienste],
}));
