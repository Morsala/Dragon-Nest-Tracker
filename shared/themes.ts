import type { ThemeName } from './types';

/** Все темы сайта в порядке переключения кнопкой «Тема». */
export const THEMES: { id: ThemeName; label: string }[] = [
  { id: 'dark', label: 'Тёмная' },
  { id: 'light', label: 'Светлая' },
  { id: 'sepia', label: 'Бумажная' },
  { id: 'amethyst', label: 'Глубокий аметист' },
  { id: 'matcha', label: 'Зелёный чай' },
  { id: 'cyber', label: 'Ночной неон' },
];

export function themeLabel(theme: ThemeName): string {
  return THEMES.find((item) => item.id === theme)?.label ?? theme;
}

/** Следующая тема по кругу: после последней снова первая. */
export function nextTheme(current: ThemeName): ThemeName {
  const index = THEMES.findIndex((item) => item.id === current);
  if (index < 0) return THEMES[0].id;
  return THEMES[(index + 1) % THEMES.length].id;
}
