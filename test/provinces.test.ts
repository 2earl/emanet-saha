import { describe, expect, it } from 'vitest';
import geo from '../public/provinces.json';
import { PROVINCES } from '../src/provinces';

describe('the province borders app.js reads', () => {
  it('are the 81 provinces, named as everywhere else, with their source credited', () => {
    const provinces = geo.provinces as unknown as [string, number[][]][];
    expect(provinces.map(([name]) => name).sort()).toEqual([...PROVINCES].sort());
    for (const [, rings] of provinces) {
      expect(rings.length).toBeGreaterThan(0);
      for (const ring of rings) expect(ring.length % 2).toBe(0);
    }
    expect(geo.source).toContain('OpenStreetMap contributors');
  });
});
