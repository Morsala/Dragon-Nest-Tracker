import fs from 'node:fs';
import path from 'node:path';
import { computeSourceStamp, ROOT } from './stamp.mjs';

// Пишется после vite build: dist к этому моменту уже пересобран.
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const info = {
  stamp: computeSourceStamp(),
  version: typeof pkg.version === 'string' ? pkg.version : '',
  builtAt: new Date().toISOString(),
};

fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'dist', 'build.json'), `${JSON.stringify(info, null, 2)}\n`, 'utf8');
console.log(`Сборка ${info.version || 'без версии'}, отпечаток ${info.stamp}`);
