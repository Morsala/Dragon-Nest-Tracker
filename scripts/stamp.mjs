import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Корень проекта (каталог, где лежат package.json и start.cmd). */
export const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

/**
 * Что считается «версией приложения». Меняется содержимое любого из этих
 * файлов — значит, нужна пересборка и перезапуск.
 */
const SOURCE_ENTRIES = [
  'index.html',
  'package.json',
  'vite.config.ts',
  'tailwind.config.js',
  'postcss.config.js',
  'tsconfig.json',
  'tsconfig.server.json',
  'src',
  'shared',
  'server',
];

function collect(relative, files) {
  const full = path.join(ROOT, relative);
  if (!fs.existsSync(full)) return;
  const stat = fs.statSync(full);
  if (stat.isDirectory()) {
    for (const entry of fs.readdirSync(full).sort()) {
      if (entry.startsWith('.')) continue;
      collect(path.join(relative, entry), files);
    }
    return;
  }
  files.push(relative.split(path.sep).join('/'));
}

/**
 * Отпечаток исходников: SHA-256 по путям и содержимому файлов.
 * Одинаковые файлы дают одинаковый отпечаток на любой машине.
 */
export function computeSourceStamp() {
  const files = [];
  for (const entry of SOURCE_ENTRIES) collect(entry, files);
  files.sort();

  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(file);
    hash.update('\0');
    hash.update(fs.readFileSync(path.join(ROOT, file)));
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 16);
}

/** Информация о последней сборке: отпечаток, версия и время. */
export function readBuildInfo() {
  try {
    const raw = fs.readFileSync(path.join(ROOT, 'dist', 'build.json'), 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.stamp !== 'string') return null;
    return {
      stamp: parsed.stamp,
      version: typeof parsed.version === 'string' ? parsed.version : '',
      builtAt: typeof parsed.builtAt === 'string' ? parsed.builtAt : '',
    };
  } catch {
    return null;
  }
}
