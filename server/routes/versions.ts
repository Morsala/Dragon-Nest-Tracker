import { Router } from 'express';
import { APP_VERSION } from '../../shared/changelog';
import { CURRENT_SCHEMA_VERSION } from '../storage/migrations';
import { backupsPath, createDataBackup, dataPath, listDataBackups } from '../storage/db';

export const versionsRouter = Router();

versionsRouter.get('/', (_req, res) => {
  res.json({
    appVersion: APP_VERSION,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    dataPath: dataPath(),
    backupsPath: backupsPath(),
    backups: listDataBackups(),
  });
});

versionsRouter.post('/backup', (_req, res) => {
  const backup = createDataBackup('manual');
  if (!backup) {
    return res.status(404).json({ error: 'Файл данных ещё не создан' });
  }
  res.json({ backup, backups: listDataBackups() });
});
