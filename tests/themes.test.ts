import { describe, expect, it } from 'vitest';
import { nextTheme, THEMES } from '../shared/themes';

describe('переключение тем', () => {
  it('проходит по очереди через все темы и возвращается к первой', () => {
    const order = THEMES.map((item) => item.id);
    let current = order[0];
    const visited = [current];
    for (let step = 1; step < order.length; step += 1) {
      current = nextTheme(current);
      visited.push(current);
    }
    expect(visited).toEqual(order);
    expect(nextTheme(current)).toBe(order[0]);
  });

  it('в списке нет повторяющихся тем', () => {
    const ids = THEMES.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
