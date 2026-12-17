/**
 * Скрывает примерно половину адреса почты: часть локальной части и часть
 * домена заменяются на «•••». Домен верхнего уровня остаётся, чтобы адрес
 * оставался узнаваемым.
 *
 * morsik@mail.ru ❯ mor•••@ma•••.ru
 */
export function maskEmail(email: string): string {
  const trimmed = email.trim();
  if (!trimmed) return '';

  const at = trimmed.lastIndexOf('@');
  if (at <= 0 || at === trimmed.length - 1) {
    const visible = trimmed.slice(0, Math.max(1, Math.ceil(trimmed.length / 2)));
    return `${visible}•••`;
  }

  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);

  const localVisible = local.slice(0, Math.max(1, Math.ceil(local.length / 2)));

  const dot = domain.lastIndexOf('.');
  const name = dot > 0 ? domain.slice(0, dot) : domain;
  const tld = dot > 0 ? domain.slice(dot) : '';
  const nameVisible = name.slice(0, Math.max(1, Math.ceil(name.length / 2)));

  return `${localVisible}•••@${nameVisible}•••${tld}`;
}
