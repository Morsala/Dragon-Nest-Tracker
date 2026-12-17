/**
 * Сортировка по алфавиту с учётом чисел внутри названий:
 * kuliti1, kuliti2, kuliti10 (а не kuliti1, kuliti10, kuliti2).
 */
const collator = new Intl.Collator('ru', { numeric: true });

export function naturalCompare(a: string, b: string): number {
  const result = collator.compare(a, b);
  if (result !== 0) return result;
  // При полном совпадении с учётом регистра сохраняем предсказуемый порядок.
  return a < b ? -1 : a > b ? 1 : 0;
}
