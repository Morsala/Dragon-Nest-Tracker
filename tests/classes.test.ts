import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CHARACTER_CLASSES,
  CHARACTER_PROFESSIONS,
  findCharacterClass,
  findProfession,
  professionIconUrl,
  professionsOfClass,
} from '../shared/classes';

describe('справочник классов и профессий', () => {
  it('содержит ровно те классы и профессии, для которых есть иконки', () => {
    const dir = join(process.cwd(), 'public', 'icons', 'classes');
    const files = readdirSync(dir)
      .filter((file) => file.toLowerCase().endsWith('.png'))
      .sort();
    expect(CHARACTER_PROFESSIONS.map((profession) => profession.icon).sort()).toEqual(files);
    expect(new Set(CHARACTER_PROFESSIONS.map((item) => item.name)).size).toBe(files.length);
    expect(CHARACTER_PROFESSIONS.every((item) => findCharacterClass(item.className))).toBe(true);
  });

  it('ищет классы и профессии без учёта регистра и пробелов', () => {
    expect(findCharacterClass('  воин ')?.name).toBe('Воин');
    expect(findProfession('  ЕПИСКОП ')?.className).toBe('Клирик');
    expect(findProfession('Лунный страж')).toBeUndefined();
    expect(professionsOfClass('Воин').map((item) => item.name)).toContain('Мастер Клинка');
    expect(professionsOfClass('Неизвестно')).toEqual([]);
  });

  it('строит URL иконки профессии с кодированием кириллицы и пробелов', () => {
    const url = professionIconUrl('Мастер Клинка');
    expect(url).toBe(
      `/icons/classes/${encodeURIComponent('Воин_Мастер Клинка')}.png`.replace('%2F', '/'),
    );
    expect(url.startsWith('/icons/classes/')).toBe(true);
    expect(url).not.toContain(' ');
    expect(professionIconUrl('Неизвестно')).toBe('');
  });

  it('даёт список классов для выпадающего списка', () => {
    expect(CHARACTER_CLASSES.map((item) => item.name)).toEqual([
      'Артист',
      'Ассасин',
      'Вандар',
      'Воин',
      'Волшебница',
      'Кали',
      'Клирик',
      'Лансия',
      'Лучница',
      'Макина',
      'Механик',
    ]);
  });
});
