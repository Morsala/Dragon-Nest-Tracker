import { z } from 'zod';
import { WEEK_RE } from './period';
import { isValidDateKey, isValidTimeKey } from './gameTime';

export const accountInput = z.object({
  title: z.string().trim().min(1, 'Укажите логин').max(80),
  email: z
    .string()
    .trim()
    .max(160)
    .refine((value) => value === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), 'Некорректный адрес почты')
    .default(''),
  // Отсутствует — не менять; пустая строка — удалить; 4 цифры — задать/заменить.
  extraPassword: z
    .string()
    .trim()
    .refine((value) => value === '' || /^\d{4}$/.test(value), 'Доп. пароль — ровно 4 цифры')
    .optional(),
});

export const accountOrderInput = z.object({
  ids: z.array(z.string().min(1).max(200)).min(1).max(2000),
});

export const passwordInput = z.object({
  password: z.string().min(1, 'Пароль не может быть пустым').max(200),
});

export const characterInput = z.object({
  accountId: z.string().min(1),
  name: z.string().trim().min(1, 'Укажите имя').max(60),
  className: z.string().trim().max(60).default(''),
  professionName: z.string().trim().max(60).default(''),
});

export const characterUpdate = characterInput.partial().extend({
  archived: z.boolean().optional(),
});

export const goldRowInput = z.object({
  characterId: z.string().min(1),
  sourceName: z.string().trim().min(1, 'Укажите источник').max(80),
  amount: z.number().int().min(0).max(1_000_000_000),
  // 1 — обычная отметка; больше 1 — поэтапный трекер.
  stages: z.number().int().min(1).max(100).default(1),
});

export const goldRowUpdate = goldRowInput.partial();

export const goldToggleInput = z.object({
  periodKey: z.string().regex(WEEK_RE),
  rowId: z.string().min(1),
});

export const goldStageInput = z.object({
  periodKey: z.string().regex(WEEK_RE),
  rowId: z.string().min(1),
  stage: z.number().int().min(0).max(100),
});

export const trackerTaskInput = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(1, 'Укажите задание').max(120),
  target: z.number().int().min(1).max(100).default(1),
});

export const trackerInput = z.object({
  title: z.string().trim().min(1, 'Укажите название').max(120),
  startsAt: z.string().max(20).default(''),
  endsAt: z.string().max(20).default(''),
  tasks: z.array(trackerTaskInput).min(1, 'Добавьте хотя бы одно задание').max(50),
  participantIds: z.array(z.string()).max(500).default([]),
});

export const trackerUpdate = trackerInput.partial().extend({
  archived: z.boolean().optional(),
});

export const trackerProgressInput = z.object({
  characterId: z.string().min(1),
  taskId: z.string().min(1),
  count: z.number().int().min(0).max(1000),
});

export const raidInput = z.object({
  characterId: z.string().min(1, 'Выберите персонажа'),
  title: z.string().trim().min(1, 'Укажите название захода').max(80),
  date: z.string().refine(isValidDateKey, 'Некорректная дата'),
  time: z.string().refine(isValidTimeKey, 'Некорректное время'),
  discordServer: z.string().trim().max(80).default(''),
  discordChannel: z.string().trim().max(80).default(''),
});

export const raidUpdate = raidInput.partial();

export const importApplyInput = z.object({
  token: z.string().min(1).max(200),
  items: z
    .array(
      z.object({
        row: z.number().int().positive(),
        targetId: z.string().min(1).max(200),
        fields: z.array(z.string().min(1).max(40)).min(1).max(10),
        className: z.string().trim().max(60).optional(),
        professionName: z.string().trim().max(60).optional(),
      }),
    )
    .min(1)
    .max(2000),
});

export const settingsInput = z.object({
  theme: z.enum(['dark', 'light', 'sepia', 'amethyst', 'matcha', 'cyber']).optional(),
  clipboardClearSeconds: z.number().int().min(0).max(300).optional(),
  uiScale: z.number().int().min(75).max(150).optional(),
  demoMode: z.boolean().optional(),
});
