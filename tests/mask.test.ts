import { describe, expect, it } from 'vitest';
import { maskEmail } from '../src/lib/mask';

describe('maskEmail', () => {
  it('скрывает половину локальной части и домена', () => {
    expect(maskEmail('morsik@mail.ru')).toBe('mor•••@ma•••.ru');
    expect(maskEmail('ab@cd.com')).toBe('a•••@c•••.com');
  });

  it('не показывает полный адрес', () => {
    const email = 'very-long-mailbox@example.org';
    const masked = maskEmail(email);
    expect(masked).not.toBe(email);
    expect(masked).not.toContain('long-mailbox');
    expect(masked).not.toContain('example');
    expect(masked.endsWith('.org')).toBe(true);
  });

  it('обрабатывает пустую строку и строку без @', () => {
    expect(maskEmail('')).toBe('');
    expect(maskEmail('   ')).toBe('');
    expect(maskEmail('secretlogin')).toBe('secret•••');
  });
});
