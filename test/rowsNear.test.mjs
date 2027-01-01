import { describe, expect, it } from 'vitest';
import { rowsNear } from '../src/components/ChapterList.jsx';

describe('which rows of the chapter list get their buttons (ADR 175)', () => {
  it('covers everything on the screen at every place of the scroll bar', () => {
    for (const [count, row, height] of [[500, 30, 800], [500, 33, 1400], [40, 30, 800], [3, 30, 90], [2000, 30, 1900]]) {
      for (let top = 0; top <= Math.max(0, count * row - height); top += 7) {
        const r = rowsNear(top, height, count * row, count);
        expect(r.from).toBeLessThanOrEqual(Math.floor(top / row));
        expect(r.to).toBeGreaterThanOrEqual(Math.min(count, Math.ceil((top + height) / row)));
        expect(r.to - r.from).toBeLessThan(height / row + 90);
      }
    }
  });
  it('gives the first rows their buttons while the list is not shown or empty', () => {
    expect(rowsNear(0, 0, 0, 500)).toEqual({ from: 0, to: 60 });
    expect(rowsNear(0, 800, 800, 0)).toEqual({ from: 0, to: 60 });
  });
});
