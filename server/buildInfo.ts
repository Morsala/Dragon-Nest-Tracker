import fs from 'node:fs';
import path from 'node:path';
import { APP_ROOT } from './runtime';

export interface BuildInfo {
  stamp: string;
  version: string;
  builtAt: string;
}

/**
 * Сведения о последней сборке (пишет `scripts/build-stamp.mjs`).
 * Читаются один раз при старте сервера: по отпечатку лаунчер понимает,
 * соответствует ли запущенный сервер текущим исходникам.
 */
export const BUILD_INFO: BuildInfo | null = (() => {
  try {
    const raw = fs.readFileSync(path.resolve(APP_ROOT, 'dist', 'build.json'), 'utf8');
    const parsed = JSON.parse(raw) as Partial<BuildInfo>;
    if (typeof parsed.stamp !== 'string') return null;
    return {
      stamp: parsed.stamp,
      version: typeof parsed.version === 'string' ? parsed.version : '',
      builtAt: typeof parsed.builtAt === 'string' ? parsed.builtAt : '',
    };
  } catch {
    return null;
  }
})();
