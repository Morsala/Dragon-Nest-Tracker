import { describe, expect, it } from 'vitest';
import { naturalCompare } from '../shared/sort';

describe('естественная сортировка', () => {
  it('ставит числа по возрастанию, а не по алфавиту', () => {
    const names = ['kuliti10', 'kuliti2', 'kuliti1', 'kuliti11', 'kuliti3'];
    expect(names.sort(naturalCompare)).toEqual([
      'kuliti1',
      'kuliti2',
      'kuliti3',
      'kuliti10',
      'kuliti11',
    ]);
  });

  it('ставит test1…test12 по порядку чисел', () => {
    const names = ['test10', 'test2', 'test1', 'test11', 'test3', 'test12'];
    expect(names.sort(naturalCompare)).toEqual([
      'test1',
      'test2',
      'test3',
      'test10',
      'test11',
      'test12',
    ]);
  });

  it('сортирует кириллицу по алфавиту и учитывает регистр только при равенстве', () => {
    const names = ['Ясный', 'Артемида1', 'Артемида2', 'артемида10', 'Берсерк'];
    const sorted = [...names].sort(naturalCompare);
    expect(sorted.indexOf('Артемида1')).toBeLessThan(sorted.indexOf('Артемида2'));
    expect(sorted.indexOf('Артемида2')).toBeLessThan(sorted.indexOf('артемида10'));
    expect(sorted.indexOf('Берсерк')).toBeLessThan(sorted.indexOf('Ясный'));
  });

  it('возвращает 0 для одинаковых строк', () => {
    expect(naturalCompare('Альфа', 'Альфа')).toBe(0);
  });
});
