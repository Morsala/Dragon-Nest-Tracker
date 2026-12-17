import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { APP_ROOT } from '../runtime';

const SECRETS_DIR = path.resolve(APP_ROOT, '.secrets');
const KEY_FILE = path.join(SECRETS_DIR, 'key');

/** Формат: iv.tag.ciphertext, каждый кусок в base64. */
export function encryptWithKey(key: Buffer, plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString('base64'), tag.toString('base64'), ciphertext.toString('base64')].join('.');
}

export function decryptWithKey(key: Buffer, payload: string): string {
  const [ivB64, tagB64, ctB64] = payload.split('.');
  if (!ivB64 || !tagB64 || !ctB64) throw new Error('Повреждённое хранилище пароля');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(ctB64, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

let cachedKey: Buffer | null = null;

export function getKey(): Buffer {
  if (cachedKey) return cachedKey;
  fs.mkdirSync(SECRETS_DIR, { recursive: true });
  if (!fs.existsSync(KEY_FILE)) {
    fs.writeFileSync(KEY_FILE, randomBytes(32).toString('hex'), { encoding: 'utf8', mode: 0o600 });
  }
  const key = Buffer.from(fs.readFileSync(KEY_FILE, 'utf8').trim(), 'hex');
  if (key.length !== 32) throw new Error('Файл .secrets/key повреждён');
  cachedKey = key;
  return key;
}

export function encryptSecret(plain: string): string {
  return encryptWithKey(getKey(), plain);
}

export function decryptSecret(payload: string): string {
  return decryptWithKey(getKey(), payload);
}
