import { Router } from 'express';
import { settingsInput } from '../../shared/schemas';
import { db, mutate } from '../storage/db';

export const settingsRouter = Router();

settingsRouter.get('/', (_req, res) => {
  res.json({ settings: db().settings });
});

settingsRouter.put('/', (req, res) => {
  const parsed = settingsInput.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
  }
  mutate((s) => {
    if (parsed.data.theme !== undefined) s.settings.theme = parsed.data.theme;
    if (parsed.data.clipboardClearSeconds !== undefined) {
      s.settings.clipboardClearSeconds = parsed.data.clipboardClearSeconds;
    }
    if (parsed.data.uiScale !== undefined) s.settings.uiScale = parsed.data.uiScale;
    if (parsed.data.demoMode !== undefined) s.settings.demoMode = parsed.data.demoMode;
  });
  res.json({ settings: db().settings });
});
