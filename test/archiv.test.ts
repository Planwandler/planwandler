import { describe, expect, it } from 'vitest';
import { istArchiv, listeXml, oeffne } from '../web/archiv.ts';
import { zip, type Eintrag } from './hilfe/zip.ts';

const XML = '<a>Größe</a>'.repeat(500);
const lies = async (archiv: Blob, stelle = 0): Promise<string> => {
  const dateien = await listeXml(archiv);
  return new Response(await oeffne(archiv, dateien[stelle]!)).text();
};
const namen = async (...eintraege: Eintrag[]) => (await listeXml(zip(eintraege))).map(({ name }) => name);

describe('ZIP-Archive', () => {
  it('erkennt Archive am Inhalt statt an der Endung', async () => {
    expect(await istArchiv(zip([{ name: 'a.xml', inhalt: XML }]))).toBe(true);
    expect(await istArchiv(new Blob(['<?xml version="1.0"?>']))).toBe(false);
    expect(await istArchiv(new Blob([]))).toBe(false);
  });

  it('entpackt eine XML-Datei aus einem Unterordner', async () => {
    const archiv = zip([{ name: 'Lieferung/', inhalt: '', roh: true }, { name: 'Lieferung/plan.xml', inhalt: XML }]);
    expect(await listeXml(archiv)).toMatchObject([{ name: 'Lieferung/plan.xml', groesse: new Blob([XML]).size }]);
    expect(await lies(archiv)).toBe(XML);
  });

  it('liest auch unkomprimierte Dateien', async () => {
    expect(await lies(zip([{ name: 'a.xml', inhalt: XML, roh: true }]))).toBe(XML);
  });

  it('findet die Daten hinter einem Zusatzfeld, das nur vor den Daten steht', async () => {
    expect(await lies(zip([{ name: 'a.xml', inhalt: XML, zusatz: 28 }, { name: 'b.xml', inhalt: '<b/>', zusatz: 5 }]), 1)).toBe('<b/>');
  });

  it('kommt mit einem Kommentar am Ende zurecht, auch wenn er wie ein Verzeichnis beginnt', async () => {
    expect(await lies(zip([{ name: 'a.xml', inhalt: XML }], 'Lieferung PK\u0005\u0006 vom Amt mit weiterem Text'))).toBe(XML);
  });

  it('nennt nur XML-Dateien und lässt Beifang von macOS weg', async () => {
    expect(await namen({ name: 'Hinweise.pdf', inhalt: 'x' }, { name: 'A.XML', inhalt: XML }, { name: 'b.xml', inhalt: XML },
      { name: '__MACOSX/._b.xml', inhalt: 'x' })).toEqual(['A.XML', 'b.xml']);
  });

  it('erklärt, wenn keine XML-Datei enthalten ist', async () => {
    await expect(namen({ name: 'plan.dxf', inhalt: 'x' })).rejects.toThrow(/keine XML-Datei/);
    await expect(namen({ name: 'teil1.zip', inhalt: 'x' })).rejects.toThrow(/weitere ZIP-Archive/);
  });

  it('erklärt, was es nicht entpacken kann', async () => {
    await expect(lies(zip([{ name: 'a.xml', inhalt: XML, verschluesselt: true }]))).rejects.toThrow(/Passwort/);
    await expect(lies(zip([{ name: 'a.xml', inhalt: XML, verfahren: 14 }]))).rejects.toThrow(/entpacken/);
  });

  it('erkennt beschädigte Archive', async () => {
    const ganz = zip([{ name: 'a.xml', inhalt: XML }]);
    await expect(listeXml(ganz.slice(0, ganz.size - 40))).rejects.toThrow(/beschädigt/);
    await expect(lies(zip([{ name: 'a.xml', inhalt: XML, beschaedigt: true }]))).rejects.toThrow(/beschädigt/);
    const bytes = new Uint8Array(await ganz.arrayBuffer());
    bytes.fill(0xff, 40, 60);
    await expect(lies(new Blob([bytes]))).rejects.toThrow(/beschädigt/);
  });
});
