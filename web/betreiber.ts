/**
 * Setzt Impressum und Link zum Quellcode beim Bauen ein. So steht im Code niemand,
 * und wer die Seite selbst betreibt, zeigt nicht versehentlich fremde Angaben.
 */
export const VORSATZ = ['BETREIBER_', 'GITHUB_REPOSITORY'];

type Umgebung = Record<string, string | undefined>;

const maskiere = (text: string): string =>
  text.replace(/[&<>"]/g, (zeichen) => `&#${zeichen.charCodeAt(0)};`);

/** Ein Zeilenumbruch in der Anschrift darf auch als `\n` ausgeschrieben sein. */
const impressum = ({ BETREIBER_NAME: name, BETREIBER_ANSCHRIFT: anschrift, BETREIBER_EMAIL: email }: Umgebung): string => {
  if (!name || !email) return 'In dieser Fassung ist kein Betreiber eingetragen.';
  const zeilen = [name, ...(anschrift ?? '').split(/\r?\n|\\n/)].map((zeile) => maskiere(zeile.trim())).filter(Boolean);
  return `${zeilen.join('<br>')}<br><a href="mailto:${maskiere(email)}">${maskiere(email)}</a>`;
};

/** GitHub nennt beim Bauen das Repo, daraus wird der Link. */
const quellcode = ({ GITHUB_REPOSITORY: repo }: Umgebung): string =>
  (repo ? `<a href="https://github.com/${maskiere(repo)}">Quellcode auf GitHub ansehen</a>` : '');

export const setzeEin = (html: string, umgebung: Umgebung): string =>
  html.replace('<!-- IMPRESSUM -->', () => impressum(umgebung)).replace('<!-- QUELLCODE -->', () => quellcode(umgebung));
