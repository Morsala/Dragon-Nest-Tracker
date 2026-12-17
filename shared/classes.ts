/**
 * Справочник классов и профессий персонажей.
 * Иконки лежат в public/icons/classes и называются «Класс_Профессия.png».
 * Файл сгенерирован по списку файлов из этой папки.
 */

export interface ProfessionInfo {
  /** Название профессии (каноническое, как в имени файла). */
  name: string;
  /** Класс, которому принадлежит профессия. */
  className: string;
  /** Имя файла иконки в public/icons/classes. */
  icon: string;
}

export interface CharacterClassInfo {
  name: string;
  professions: ProfessionInfo[];
}

const CLASS_DEFINITIONS: { name: string; professions: string[] }[] = [
  { name: 'Артист', professions: ['Циркач'] },
  {
    name: 'Ассасин',
    professions: ['Жнец', 'Кровавый Фантом', 'Отступник', 'Палач', 'Пилигрим'],
  },
  { name: 'Вандар', professions: ['Возрожденный', 'Дуэлянт', 'Ловкач'] },
  {
    name: 'Воин',
    professions: [
      'Берсерк',
      'Гладиатор',
      'Грандмастер',
      'Джаггернаут',
      'Мастер Клинка',
      'Мистический Рыцарь',
      'Темный Мститель',
    ],
  },
  {
    name: 'Волшебница',
    professions: ['Ведьма', 'Криомант', 'Пиромант', 'Черная Мара', 'Чернокнижница'],
  },
  {
    name: 'Кали',
    professions: ['Асура', 'Древний Оракул', 'Медиум', 'Похитительница Душ', 'Фурия'],
  },
  {
    name: 'Клирик',
    professions: ['Архиеретик', 'Епископ', 'Инквизитор', 'Крестоносец', 'Хранитель'],
  },
  {
    name: 'Лансия',
    professions: ['Бестия', 'Вена Плага', 'Защитница', 'Лавина', 'Поджигательница'],
  },
  {
    name: 'Лучница',
    professions: [
      'Валькирия',
      'Повелительница Ветра',
      'Серебряный Ловец',
      'Следопыт',
      'Снайпер',
    ],
  },
  {
    name: 'Макина',
    professions: ['Биста Рейна', 'Вспышка', 'Дефенсио', 'Импактор', 'Руина'],
  },
  {
    name: 'Механик',
    professions: ['Бомбардир', 'Доктор', 'Изобретатель', 'Плазмотехник', 'Робототехник'],
  },
];

export const CHARACTER_CLASSES: CharacterClassInfo[] = CLASS_DEFINITIONS.map((group) => ({
  name: group.name,
  professions: group.professions.map((name) => ({
    name,
    className: group.name,
    icon: `${group.name}_${name}.png`,
  })),
}));

export const CHARACTER_PROFESSIONS: ProfessionInfo[] = CHARACTER_CLASSES.flatMap(
  (group) => group.professions,
);

const classByName = new Map(
  CHARACTER_CLASSES.map((group) => [group.name.trim().toLowerCase(), group]),
);
const professionByName = new Map(
  CHARACTER_PROFESSIONS.map((profession) => [profession.name.trim().toLowerCase(), profession]),
);

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

/** Находит класс по названию без учёта регистра и лишних пробелов. */
export function findCharacterClass(value: string): CharacterClassInfo | undefined {
  const key = normalize(value);
  return key ? classByName.get(key) : undefined;
}

/** Находит профессию по названию без учёта регистра и лишних пробелов. */
export function findProfession(value: string): ProfessionInfo | undefined {
  const key = normalize(value);
  return key ? professionByName.get(key) : undefined;
}

/** Профессии выбранного класса; для неизвестного класса — пустой список. */
export function professionsOfClass(className: string): ProfessionInfo[] {
  return findCharacterClass(className)?.professions ?? [];
}

/** URL иконки профессии (или пустая строка, если профессия неизвестна). */
export function professionIconUrl(professionName: string): string {
  const profession = findProfession(professionName);
  return profession ? encodeURI(`/icons/classes/${profession.icon}`) : '';
}
