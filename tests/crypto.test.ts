import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decryptWithKey, encryptWithKey } from '../server/crypto/vault';

describe('vault', () => {
  it('шифрует и расшифровывает пароль', () => {
    const key = randomBytes(32);
    const payload = encryptWithKey(key, 'SuperSecret#123');
    expect(payload).not.toContain('SuperSecret');
    expect(decryptWithKey(key, payload)).toBe('SuperSecret#123');
  });

  it('использует разный iv для одинаковых паролей', () => {
    const key = randomBytes(32);
    expect(encryptWithKey(key, 'same')).not.toBe(encryptWithKey(key, 'same'));
  });

  it('не расшифровывает подменённый шифротекст', () => {
    const key = randomBytes(32);
    const payload = encryptWithKey(key, 'secret');
    const [iv, tag, ct] = payload.split('.');
    const tampered = [iv, tag, Buffer.from(ct, 'base64').reverse().toString('base64')].join('.');
    expect(() => decryptWithKey(key, tampered)).toThrow();
  });

  it('не расшифровывает чужим ключом', () => {
    const payload = encryptWithKey(randomBytes(32), 'secret');
    expect(() => decryptWithKey(randomBytes(32), payload)).toThrow();
  });
});
