import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { setzeEin } from '../web/betreiber.ts';

const SEITE = '<p><!-- IMPRESSUM --></p><p><!-- QUELLCODE --></p>';
const ANGABEN = { BETREIBER_NAME: 'Erika Muster', BETREIBER_ANSCHRIFT: 'Musterweg 1\\n12345 Musterstadt', BETREIBER_EMAIL: 'erika@example.org' };

describe('Angaben zum Betreiber', () => {
  it('kommen erst beim Bauen in die Seite', () => {
    expect(setzeEin(SEITE, { ...ANGABEN, GITHUB_REPOSITORY: 'muster/planwandler' })).toBe(
      '<p>Erika Muster<br>Musterweg 1<br>12345 Musterstadt<br><a href="mailto:erika@example.org">erika@example.org</a></p>'
      + '<p><a href="https://github.com/muster/planwandler">Quellcode auf GitHub ansehen</a></p>',
    );
  });

  it('nennen Suchmaschinen die richtige Adresse, auch bei einer eigenen Instanz', () => {
    const kopf = (repo?: string) => setzeEin('<!-- ADRESSE -->', { GITHUB_REPOSITORY: repo });
    expect(kopf('Muster/plan')).toContain('<link rel="canonical" href="https://muster.github.io/plan/">\n  <meta property="og:url" content="https://muster.github.io/plan/">');
    expect(kopf('Muster/muster.github.io')).toContain('href="https://muster.github.io/"');
    expect(kopf()).toBe('');
  });

  it('nehmen auch echte Zeilenumbrüche an und machen Sonderzeichen unschädlich', () => {
    const html = setzeEin(SEITE, { ...ANGABEN, BETREIBER_NAME: 'A & <b>$&', BETREIBER_ANSCHRIFT: 'Weg 1\r\nOrt' });
    expect(html).toContain('A &#38; &#60;b&#62;$&#38;<br>Weg 1<br>Ort<br>');
  });

  it('dürfen fehlen, dann sagt die Seite es', () => {
    expect(setzeEin(SEITE, {})).toBe('<p>In dieser Fassung ist kein Betreiber eingetragen.</p><p></p>');
  });

  it('haben ihren Platz auf der Seite, dort steht sonst niemand', () => {
    const seite = readFileSync('web/index.html', 'utf8');
    for (const platz of ['<!-- IMPRESSUM -->', '<!-- QUELLCODE -->', '<!-- ADRESSE -->']) expect(seite.split(platz)).toHaveLength(2);
    expect(seite).not.toMatch(/mailto:|noindex/);
  });
});
