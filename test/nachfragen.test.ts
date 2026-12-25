import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { richteNachfragenEin } from '../web/nachfragen.ts';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** Ein Dienst, der für jede Antwort `dauer` Millisekunden braucht. */
function aufbau(dauer: number) {
  const gefragt: string[] = [];
  const gezeigt: string[] = [];
  const nachfragen = richteNachfragenEin(async (eingabe) => {
    gefragt.push(eingabe);
    await new Promise((fertig) => setTimeout(fertig, dauer));
    return `Antwort auf ${eingabe}`;
  }, (antwort, aktuell) => gezeigt.push(`${antwort}${aktuell ? '' : ' (überholt)'}`));
  const tippe = async (wort: string, abstand: number): Promise<void> => {
    for (let i = 1; i <= wort.length; i++) {
      nachfragen.frage(wort.slice(0, i));
      await vi.advanceTimersByTimeAsync(abstand);
    }
  };
  return { gefragt, gezeigt, nachfragen, tippe };
}

describe('Nachfragen beim Tippen', () => {
  it('fragt schon während des Tippens, auch ohne Pause zwischen den Buchstaben', async () => {
    const { gezeigt, tippe } = aufbau(100);
    await tippe('Hauptstraße', 120);
    expect(gezeigt.length).toBeGreaterThan(2);
  });

  it('stellt bei langsamem Netz nur eine Frage zur Zeit und zeigt auch überholte Antworten', async () => {
    const { gefragt, gezeigt, tippe } = aufbau(2000);
    await tippe('Hauptstraße', 300);
    await vi.advanceTimersByTimeAsync(5000);
    expect(gefragt.length).toBeLessThanOrEqual(3);
    expect(gezeigt[0]).toMatch(/überholt/);
    expect(gezeigt.at(-1)).toBe('Antwort auf Hauptstraße');
  });

  it('fragt denselben Text nicht noch einmal', async () => {
    const { gefragt, nachfragen } = aufbau(100);
    nachfragen.frage('Hau');
    await vi.advanceTimersByTimeAsync(1000);
    expect(gefragt).toEqual(['Hau']);
  });

  it('zeigt nach dem Verwerfen nichts mehr und fragt danach wieder', async () => {
    const { gefragt, gezeigt, nachfragen } = aufbau(1000);
    nachfragen.frage('Hau');
    await vi.advanceTimersByTimeAsync(500);
    nachfragen.verwirf();
    await vi.advanceTimersByTimeAsync(2000);
    expect(gezeigt).toEqual([]);
    nachfragen.frage('Weg');
    await vi.advanceTimersByTimeAsync(2000);
    expect(gefragt).toEqual(['Hau', 'Weg']);
    expect(gezeigt).toEqual(['Antwort auf Weg']);
  });

  it('wartet nicht ewig auf eine hängende Antwort', async () => {
    const { gefragt, gezeigt, nachfragen } = aufbau(30_000);
    nachfragen.frage('Hau');
    await vi.advanceTimersByTimeAsync(6000);
    nachfragen.frage('Haupt');
    await vi.advanceTimersByTimeAsync(31_000);
    expect(gefragt).toEqual(['Hau', 'Haupt']);
    expect(gezeigt).toEqual(['Antwort auf Haupt']);
  });
});
