import { randomUUID } from 'node:crypto';
import { Router, raw } from 'express';
import { currentPeriodKey } from '../../shared/period';
import { findCharacterClass, findProfession } from '../../shared/classes';
import { characterInput, characterUpdate, importApplyInput } from '../../shared/schemas';
import type { Character } from '../../shared/types';
import { db, mutate } from '../storage/db';
import { removeOrArchiveRow } from '../services/gold';
import { importCharacters } from '../services/import';
import { applyPendingImport, ImportApplyError } from '../services/importApply';
import { parseXlsx, XlsxError } from '../services/xlsx';

export const charactersRouter = Router();

type ProfessionResolution =
  | { ok: true; className: string; professionName: string }
  | { ok: false; error: string };

/** Проверяет пару «класс + профессия» по справочнику. Пустая пара допустима. */
function resolveProfession(className: string, professionName: string): ProfessionResolution {
  const cls = className.trim();
  const prof = professionName.trim();
  if (!cls && !prof) return { ok: true, className: '', professionName: '' };
  if (!prof) return { ok: false, error: 'Выберите профессию' };
  const profession = findProfession(prof);
  if (!profession) return { ok: false, error: 'Профессия не найдена в справочнике' };
  if (cls) {
    const characterClass = findCharacterClass(cls);
    if (!characterClass || characterClass.name !== profession.className) {
      return { ok: false, error: 'Профессия не относится к выбранному классу' };
    }
  }
  return { ok: true, className: profession.className, professionName: profession.name };
}

charactersRouter.post('/import', raw({ type: () => true, limit: '15mb' }), (req, res) => {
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
  const result = mutate((s) => importCharacters(s, rows));
  res.json(result);
});

charactersRouter.post('/import/apply', (req, res) => {
  const parsed = importApplyInput.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
  }
  try {
    const result = mutate((s) =>
      applyPendingImport(s, 'characters', parsed.data.token, parsed.data.items),
    );
    res.json(result);
  } catch (error) {
    if (error instanceof ImportApplyError) return res.status(409).json({ error: error.message });
    throw error;
  }
});

charactersRouter.post('/', (req, res) => {
  const parsed = characterInput.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
  }
  if (!db().accounts.some((a) => a.id === parsed.data.accountId)) {
    return res.status(400).json({ error: 'Аккаунт не найден' });
  }
  const resolved = resolveProfession(parsed.data.className, parsed.data.professionName);
  if (!resolved.ok) return res.status(400).json({ error: resolved.error });

  const character: Character = {
    id: randomUUID(),
    accountId: parsed.data.accountId,
    name: parsed.data.name,
    className: resolved.className,
    professionName: resolved.professionName,
    archived: false,
  };
  mutate((s) => {
    s.characters.push(character);
  });
  res.status(201).json({ character });
});

charactersRouter.put('/:id', (req, res) => {
  const parsed = characterUpdate.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
  }
  const current = db().characters.find((c) => c.id === req.params.id);
  if (!current) return res.status(404).json({ error: 'Персонаж не найден' });

  const data = parsed.data;
  let resolved: { className: string; professionName: string } | null = null;
  if (data.className !== undefined || data.professionName !== undefined) {
    const nextClass = data.className !== undefined ? data.className : current.className;
    const nextProfession =
      data.professionName !== undefined ? data.professionName : current.professionName;
    const result = resolveProfession(nextClass, nextProfession);
    if (!result.ok) return res.status(400).json({ error: result.error });
    resolved = { className: result.className, professionName: result.professionName };
  }

  mutate((s) => {
    const target = s.characters.find((c) => c.id === req.params.id);
    if (!target) return;
    if (data.accountId !== undefined) target.accountId = data.accountId;
    if (data.name !== undefined) target.name = data.name;
    if (resolved) {
      target.className = resolved.className;
      target.professionName = resolved.professionName;
    }
    if (data.archived !== undefined) target.archived = data.archived;

    // Текущая неделя показывает актуальное имя персонажа.
    const periodKey = currentPeriodKey();
    for (const entry of s.goldWeekEntries) {
      if (entry.characterId === target.id && entry.periodKey === periodKey) {
        entry.characterName = target.name;
      }
    }
  });
  res.json({ character: db().characters.find((c) => c.id === req.params.id) });
});

charactersRouter.delete('/:id', (req, res) => {
  const id = req.params.id;
  const character = db().characters.find((c) => c.id === id);
  if (!character) return res.status(404).json({ error: 'Персонаж не найден' });

  for (const row of db().goldRows.filter((r) => r.characterId === id && !r.archived)) {
    removeOrArchiveRow(row.id);
  }
  mutate((s) => {
    const target = s.characters.find((c) => c.id === id);
    if (target) target.archived = true;
  });
  res.json({ ok: true });
});
