import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { gameIso, gameParts } from '../../shared/gameTime';
import { raidInput, raidUpdate } from '../../shared/schemas';
import type { Raid, Store } from '../../shared/types';
import { db, mutate } from '../storage/db';

export const raidsRouter = Router();

function rememberTitle(store: Store, title: string): void {
  const exists = store.raidTitles.some((item) => item.toLowerCase() === title.toLowerCase());
  if (!exists) store.raidTitles.push(title);
}

function rememberPlace(store: Store, server: string, channel: string): void {
  if (!server && !channel) return;
  const exists = store.discordPlaces.some(
    (place) =>
      place.server.toLowerCase() === server.toLowerCase() &&
      place.channel.toLowerCase() === channel.toLowerCase(),
  );
  if (!exists) store.discordPlaces.push({ server, channel });
}

function byStart(a: Raid, b: Raid): number {
  return a.startsAt < b.startsAt ? -1 : a.startsAt > b.startsAt ? 1 : 0;
}

raidsRouter.get('/', (_req, res) => {
  res.json({ raids: [...db().raids].sort(byStart) });
});

raidsRouter.post('/', (req, res) => {
  const parsed = raidInput.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
  }
  const data = parsed.data;
  const character = db().characters.find((item) => item.id === data.characterId);
  if (!character) return res.status(400).json({ error: 'Персонаж не найден' });

  const raid: Raid = {
    id: randomUUID(),
    characterId: data.characterId,
    title: data.title,
    startsAt: gameIso(data.date, data.time),
    discordServer: data.discordServer,
    discordChannel: data.discordChannel,
    createdAt: new Date().toISOString(),
  };

  mutate((store) => {
    store.raids.push(raid);
    rememberTitle(store, raid.title);
    rememberPlace(store, raid.discordServer, raid.discordChannel);
  });

  res.status(201).json({ raid });
});

raidsRouter.put('/:id', (req, res) => {
  const parsed = raidUpdate.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
  }
  const existing = db().raids.find((item) => item.id === req.params.id);
  if (!existing) return res.status(404).json({ error: 'Заход не найден' });

  const data = parsed.data;
  if (data.characterId && !db().characters.some((item) => item.id === data.characterId)) {
    return res.status(400).json({ error: 'Персонаж не найден' });
  }

  const current = gameParts(existing.startsAt);
  const startsAt = gameIso(data.date ?? current.dateKey, data.time ?? current.time);

  mutate((store) => {
    const raid = store.raids.find((item) => item.id === req.params.id);
    if (!raid) return;
    if (data.characterId) raid.characterId = data.characterId;
    if (data.title) raid.title = data.title;
    if (data.discordServer !== undefined) raid.discordServer = data.discordServer;
    if (data.discordChannel !== undefined) raid.discordChannel = data.discordChannel;
    raid.startsAt = startsAt;
    rememberTitle(store, raid.title);
    rememberPlace(store, raid.discordServer, raid.discordChannel);
  });

  res.json({ raid: db().raids.find((item) => item.id === req.params.id) });
});

raidsRouter.delete('/:id', (req, res) => {
  const exists = db().raids.some((item) => item.id === req.params.id);
  if (!exists) return res.status(404).json({ error: 'Заход не найден' });
  mutate((store) => {
    store.raids = store.raids.filter((item) => item.id !== req.params.id);
  });
  res.json({ ok: true });
});
