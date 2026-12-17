import { Router } from 'express';
import { z } from 'zod';
import type { Store } from '../../shared/types';
import { gameDateKey, gameTimeKey } from '../../shared/gameTime';
import { dataPath, db, replaceStore } from '../storage/db';

export const backupRouter = Router();

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(csvCell).join(';')];
  for (const row of rows) lines.push(row.map(csvCell).join(';'));
  return `\uFEFF${lines.join('\r\n')}`;
}

backupRouter.get('/backup', (_req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="dragon-nest-backup.json"');
  res.send(JSON.stringify(db(), null, 2));
});

backupRouter.post('/restore', (req, res) => {
  const parsed = z
    .object({
      schemaVersion: z.number().int().nonnegative().optional(),
      accounts: z.array(z.any()),
      characters: z.array(z.any()),
      goldRows: z.array(z.any()),
      goldWeekEntries: z.array(z.any()),
      sourceNames: z.array(z.string()).optional(),
      trackers: z.array(z.any()),
      trackerProgress: z.array(z.any()),
      raids: z.array(z.any()).optional(),
      raidTitles: z.array(z.string()).optional(),
      discordPlaces: z.array(z.any()).optional(),
      classNames: z.array(z.string()).optional(),
      accountOrder: z.array(z.string()).optional(),
      settings: z.any().optional(),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({ error: 'Файл не похож на резервную копию' });
  }
  replaceStore(parsed.data as Store);
  res.json({ ok: true });
});

backupRouter.get('/export/:table.csv', (req, res) => {
  const store = db();
  let headers: string[] = [];
  let rows: unknown[][] = [];

  switch (req.params.table) {
    case 'accounts':
      headers = ['Логин', 'Почта', 'Доп. пароль задан', 'Основной пароль задан', 'Пароль обновлён'];
      rows = store.accounts.map((a) => [
        a.title,
        a.email,
        a.extraPasswordEnc ? 'да' : 'нет',
        a.passwordEnc ? 'да' : 'нет',
        a.passwordUpdatedAt ?? '',
      ]);
      break;
    case 'characters':
      headers = ['Аккаунт', 'Имя', 'Профессия', 'Архив'];
      rows = store.characters.map((c) => [
        store.accounts.find((a) => a.id === c.accountId)?.title ?? '',
        c.name,
        c.professionName,
        c.archived ? 'да' : 'нет',
      ]);
      break;
    case 'gold-rows':
      headers = ['Аккаунт', 'Персонаж', 'Источник', 'Золото', 'Этапов', 'Архив'];
      rows = store.goldRows.map((r) => {
        const character = store.characters.find((c) => c.id === r.characterId);
        return [
          store.accounts.find((a) => a.id === character?.accountId)?.title ?? '',
          character?.name ?? '',
          r.sourceName,
          r.amount,
          r.stages ?? 1,
          r.archived ? 'да' : 'нет',
        ];
      });
      break;
    case 'gold-history':
      headers = ['Неделя', 'Аккаунт', 'Персонаж', 'Источник', 'Золото', 'Этапы', 'Выполнено'];
      rows = store.goldWeekEntries.map((e) => {
        const character = store.characters.find((c) => c.id === e.characterId);
        return [
          e.periodKey,
          store.accounts.find((a) => a.id === character?.accountId)?.title ?? '',
          e.characterName,
          e.sourceName,
          e.amount,
          `${e.stage ?? (e.done ? (e.stages ?? 1) : 0)} из ${e.stages ?? 1}`,
          e.done ? 'да' : 'нет',
        ];
      });
      break;
    case 'trackers':
      headers = ['Трекер', 'Начало', 'Конец', 'Заданий', 'Участников', 'Архив'];
      rows = store.trackers.map((t) => [
        t.title,
        t.startsAt,
        t.endsAt,
        t.tasks.length,
        t.participantIds.length,
        t.archived ? 'да' : 'нет',
      ]);
      break;
    case 'raids':
      headers = ['Дата', 'Время', 'Заход', 'Аккаунт', 'Персонаж', 'Сервер Discord', 'Канал Discord'];
      rows = [...store.raids]
        .sort((a, b) => (a.startsAt < b.startsAt ? -1 : 1))
        .map((r) => {
          const character = store.characters.find((c) => c.id === r.characterId);
          return [
            gameDateKey(new Date(r.startsAt)),
            gameTimeKey(new Date(r.startsAt)),
            r.title,
            store.accounts.find((a) => a.id === character?.accountId)?.title ?? '',
            character?.name ?? '',
            r.discordServer,
            r.discordChannel,
          ];
        });
      break;
    default:
      return res.status(404).json({ error: 'Неизвестная таблица' });
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${req.params.table}.csv"`);
  res.send(toCsv(headers, rows));
});

backupRouter.get('/info', (_req, res) => {
  res.json({ dataPath: dataPath() });
});
