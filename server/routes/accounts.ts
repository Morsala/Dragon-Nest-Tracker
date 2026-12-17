import { randomUUID } from 'node:crypto';
import { Router, raw } from 'express';
import { accountInput, accountOrderInput, importApplyInput, passwordInput } from '../../shared/schemas';
import type { Account, PublicAccount } from '../../shared/types';
import { decryptSecret, encryptSecret } from '../crypto/vault';
import { importAccounts } from '../services/import';
import { applyPendingImport, ImportApplyError } from '../services/importApply';
import { parseXlsx, XlsxError } from '../services/xlsx';
import { db, mutate } from '../storage/db';

export const accountsRouter = Router();

export function toPublicAccount(account: Account): PublicAccount {
  const { passwordEnc, extraPasswordEnc, ...rest } = account;
  return {
    ...rest,
    hasPassword: Boolean(passwordEnc),
    hasExtraPassword: Boolean(extraPasswordEnc),
  };
}

accountsRouter.post('/import', raw({ type: () => true, limit: '15mb' }), (req, res) => {
  const body: unknown = req.body;
  if (!Buffer.isBuffer(body) || body.length === 0) {
    return res.status(400).json({ error: 'Выберите файл Excel (.xlsx)' });
  }
  let rows;
  try {
    rows = parseXlsx(body);
  } catch (error) {
    if (error instanceof XlsxError) return res.status(400).json({ error: error.message });
    return res.status(400).json({ error: 'Не удалось прочитать файл Excel' });
  }
  const result = mutate((s) => importAccounts(s, rows, encryptSecret));
  res.json(result);
});

accountsRouter.post('/import/apply', (req, res) => {
  const parsed = importApplyInput.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
  }
  try {
    const result = mutate((s) =>
      applyPendingImport(s, 'accounts', parsed.data.token, parsed.data.items),
    );
    res.json(result);
  } catch (error) {
    if (error instanceof ImportApplyError) return res.status(409).json({ error: error.message });
    throw error;
  }
});

accountsRouter.post('/', (req, res) => {
  const parsed = accountInput.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
  }
  const extra = parsed.data.extraPassword ?? '';
  const account: Account = {
    id: randomUUID(),
    title: parsed.data.title,
    email: parsed.data.email,
    extraPasswordEnc: extra ? encryptSecret(extra) : '',
    passwordEnc: '',
    passwordUpdatedAt: null,
    createdAt: new Date().toISOString(),
  };
  mutate((s) => {
    s.accounts.push(account);
    s.accountOrder.push(account.id);
  });
  res.status(201).json({ account: toPublicAccount(account) });
});

accountsRouter.put('/order', (req, res) => {
  const parsed = accountOrderInput.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректный порядок' });
  }
  const store = db();
  const known = new Set(store.accounts.map((account) => account.id));
  const ids = parsed.data.ids.filter((id, index, list) => known.has(id) && list.indexOf(id) === index);
  const missing = store.accounts.map((account) => account.id).filter((id) => !ids.includes(id));
  mutate((s) => {
    s.accountOrder = [...ids, ...missing];
  });
  res.json({ ok: true });
});

accountsRouter.put('/:id', (req, res) => {
  const parsed = accountInput.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
  }
  const account = db().accounts.find((a) => a.id === req.params.id);
  if (!account) return res.status(404).json({ error: 'Аккаунт не найден' });

  mutate((s) => {
    const target = s.accounts.find((a) => a.id === req.params.id);
    if (!target) return;
    target.title = parsed.data.title;
    target.email = parsed.data.email;
    if (parsed.data.extraPassword !== undefined) {
      target.extraPasswordEnc = parsed.data.extraPassword ? encryptSecret(parsed.data.extraPassword) : '';
    }
  });
  const updated = db().accounts.find((a) => a.id === req.params.id)!;
  res.json({ account: toPublicAccount(updated) });
});

accountsRouter.delete('/:id', (req, res) => {
  const accountId = req.params.id;
  if (!db().accounts.some((a) => a.id === accountId)) {
    return res.status(404).json({ error: 'Аккаунт не найден' });
  }
  mutate((s) => {
    const characterIds = s.characters.filter((c) => c.accountId === accountId).map((c) => c.id);
    const rowIds = new Set(s.goldRows.filter((r) => characterIds.includes(r.characterId)).map((r) => r.id));
    s.characters = s.characters.filter((c) => c.accountId !== accountId);
    s.goldRows = s.goldRows.filter((r) => !rowIds.has(r.id));
    // История золота остаётся: в снимках сохранены имя персонажа и источник.
    s.goldWeekEntries = s.goldWeekEntries.filter((e) => !rowIds.has(e.rowId) || e.done);
    s.trackerProgress = s.trackerProgress.filter((p) => !characterIds.includes(p.characterId));
    s.raids = s.raids.filter((r) => !characterIds.includes(r.characterId));
    s.trackers = s.trackers.map((t) => ({
      ...t,
      participantIds: t.participantIds.filter((id) => !characterIds.includes(id)),
    }));
    s.accounts = s.accounts.filter((a) => a.id !== accountId);
  });
  res.json({ ok: true });
});

accountsRouter.post('/:id/password', (req, res) => {
  const parsed = passwordInput.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректный пароль' });
  }
  const account = db().accounts.find((a) => a.id === req.params.id);
  if (!account) return res.status(404).json({ error: 'Аккаунт не найден' });

  mutate((s) => {
    const target = s.accounts.find((a) => a.id === req.params.id);
    if (!target) return;
    target.passwordEnc = encryptSecret(parsed.data.password);
    target.passwordUpdatedAt = new Date().toISOString();
  });
  res.json({ ok: true });
});

accountsRouter.post('/:id/password/copy', (req, res) => {
  if (db().settings.demoMode) {
    return res.status(403).json({ error: 'Включён режим демонстрации: пароли недоступны' });
  }
  const account = db().accounts.find((a) => a.id === req.params.id);
  if (!account) return res.status(404).json({ error: 'Аккаунт не найден' });
  if (!account.passwordEnc) return res.status(404).json({ error: 'Пароль не задан' });

  res.setHeader('Cache-Control', 'no-store');
  let password: string;
  try {
    password = decryptSecret(account.passwordEnc);
  } catch {
    return res.status(500).json({ error: 'Не удалось расшифровать пароль. Проверьте .secrets/key' });
  }
  // Секрет отдаётся ровно один раз и сразу уходит в буфер обмена на клиенте.
  res.json({ password });
});

accountsRouter.post('/:id/extra-password/reveal', (req, res) => {
  if (db().settings.demoMode) {
    return res.status(403).json({ error: 'Включён режим демонстрации: пароли недоступны' });
  }
  const account = db().accounts.find((a) => a.id === req.params.id);
  if (!account) return res.status(404).json({ error: 'Аккаунт не найден' });
  if (!account.extraPasswordEnc) return res.status(404).json({ error: 'Доп. пароль не задан' });

  res.setHeader('Cache-Control', 'no-store');
  let password: string;
  try {
    password = decryptSecret(account.extraPasswordEnc);
  } catch {
    return res.status(500).json({ error: 'Не удалось расшифровать доп. пароль. Проверьте .secrets/key' });
  }
  res.json({ password });
});
