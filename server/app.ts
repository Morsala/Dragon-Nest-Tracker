import fs from 'node:fs';
import path from 'node:path';
import type { Server } from 'node:http';
import express from 'express';
import { dataPath, db } from './storage/db';
import { APP_ROOT } from './runtime';
import { naturalCompare } from '../shared/sort';
import { BUILD_INFO } from './buildInfo';
import { createEventsHub } from './events';
import { accountsRouter, toPublicAccount } from './routes/accounts';
import { charactersRouter } from './routes/characters';
import { goldRouter } from './routes/gold';
import { trackersRouter } from './routes/trackers';
import { settingsRouter } from './routes/settings';
import { raidsRouter } from './routes/raids';
import { backupRouter } from './routes/backup';
import { versionsRouter } from './routes/versions';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10mb' }));

const port = Number(process.env.PORT ?? 3001);
const events = createEventsHub(port);

app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});

app.get('/api/state', (_req, res) => {
  const store = db();
  const rank = new Map(store.accountOrder.map((id, index) => [id, index]));
  const accounts = [...store.accounts].sort((a, b) => {
    const diff = (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER);
    if (diff !== 0) return diff;
    return naturalCompare(a.title, b.title);
  });
  res.json({
    accounts: accounts.map(toPublicAccount),
    characters: store.characters,
    goldRows: store.goldRows,
    sourceNames: store.sourceNames,
    trackers: store.trackers,
    trackerProgress: store.trackerProgress,
    raids: store.raids,
    raidTitles: store.raidTitles,
    discordPlaces: store.discordPlaces,
    settings: store.settings,
  });
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    dataPath: dataPath(),
    buildStamp: BUILD_INFO?.stamp ?? null,
    appVersion: BUILD_INFO?.version ?? null,
    clients: events.pages(),
  });
});

app.use('/api', events.router);

app.use('/api/accounts', accountsRouter);
app.use('/api/characters', charactersRouter);
app.use('/api/gold', goldRouter);
app.use('/api/trackers', trackersRouter);
app.use('/api/raids', raidsRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/versions', versionsRouter);
app.use('/api', backupRouter);

// Production: отдаём собранный фронтенд с того же порта.
const distDir = path.resolve(APP_ROOT, 'dist');
if (fs.existsSync(path.join(distDir, 'index.html'))) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[server]', err instanceof Error ? err.message : err);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
});

/** Запускает HTTP-сервер на 127.0.0.1 и сообщает, когда он готов принимать запросы. */
export function startServer(): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = app.listen(port, '127.0.0.1', () => {
      console.log(`API: http://127.0.0.1:${port}`);
      console.log(`Данные: ${dataPath()}`);
      resolve(server);
    });
    server.once('error', reject);
  });
}
