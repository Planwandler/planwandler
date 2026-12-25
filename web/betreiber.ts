/**
 * Setzt Impressum, Link zum Quellcode und Adresse der Seite beim Bauen ein. So steht im Code niemand,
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

/** Adresse auf GitHub Pages. Suchmaschinen erkennen daran, welche Fassung sie zeigen sollen. Das Bild für geteilte Links braucht sie ganz. */
const adresse = ({ GITHUB_REPOSITORY: repo }: Umgebung): string => {
  const [konto, name] = (repo ?? '').split('/');
  if (!konto || !name) return '';
  const server = `${konto.toLowerCase()}.github.io`;
  const url = maskiere(`https://${server}/${name.toLowerCase() === server ? '' : `${name}/`}`);
  return [
    `<link rel="canonical" href="${url}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${url}linkvorschau.png">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta property="og:image:alt" content="Planwandler: Adresse eingeben, Lageplan als DXF speichern">',
  ].join('\n  ');
};

export const setzeEin = (html: string, umgebung: Umgebung): string =>
  html.replace('<!-- IMPRESSUM -->', () => impressum(umgebung)).replace('<!-- QUELLCODE -->', () => quellcode(umgebung))
    .replace('<!-- ADRESSE -->', () => adresse(umgebung));
