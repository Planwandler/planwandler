import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { merkeArbeit, wurdeAbgebrochen } from '../web/abbruch.ts';

describe('Abbruch durch den Browser', () => {
  let eintraege: Map<string, string>;
  beforeEach(() => {
    eintraege = new Map();
    vi.stubGlobal('sessionStorage', {
      getItem: (name: string) => eintraege.get(name) ?? null,
      setItem: (name: string, wert: string) => void eintraege.set(name, wert),
      removeItem: (name: string) => void eintraege.delete(name),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('fällt auf, wenn die Arbeit nie zu Ende ging', () => {
    merkeArbeit(true);
    expect(wurdeAbgebrochen()).toBe(true);
  });

  it('wird nur einmal gemeldet', () => {
    merkeArbeit(true);
    wurdeAbgebrochen();
    expect(wurdeAbgebrochen()).toBe(false);
  });

  it('liegt nicht vor, wenn die Arbeit fertig wurde oder nie begann', () => {
    expect(wurdeAbgebrochen()).toBe(false);
    merkeArbeit(true);
    merkeArbeit(false);
    expect(wurdeAbgebrochen()).toBe(false);
  });

  it('stört nicht, wenn der Browser das Merken verbietet', () => {
    const verbiete = (): never => { throw new DOMException('Access is denied', 'SecurityError'); };
    vi.stubGlobal('sessionStorage', { getItem: verbiete, setItem: verbiete, removeItem: verbiete });
    expect(() => merkeArbeit(true)).not.toThrow();
    expect(wurdeAbgebrochen()).toBe(false);
  });
});
