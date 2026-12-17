import type {
  AppState,
  Character,
  DataBackupInfo,
  GoldStats,
  GoldWeekEntry,
  ImportApplyItem,
  ImportApplyResult,
  ImportResult,
  PublicAccount,
  Raid,
  Settings,
  Tracker,
  VersionInfo,
  WeekSummary,
} from '../../shared/types';

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!response.ok) {
    const body: { error?: string } = await response.json().catch(() => ({}));
    throw new ApiError(body.error ?? `Ошибка ${response.status}`, response.status);
  }
  return (await response.json()) as T;
}

function body(method: string, payload?: unknown): RequestInit {
  return { method, body: payload === undefined ? undefined : JSON.stringify(payload) };
}

async function uploadFile<T>(path: string, file: File): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: file,
  });
  if (!response.ok) {
    const errorBody: { error?: string } = await response.json().catch(() => ({}));
    throw new ApiError(errorBody.error ?? `Ошибка ${response.status}`, response.status);
  }
  return (await response.json()) as T;
}

export interface WeekResponse {
  periodKey: string;
  entries: GoldWeekEntry[];
  summary: WeekSummary;
  editable: boolean;
}

export const api = {
  state: () => request<AppState>('/state'),

  importAccounts: (file: File) => uploadFile<ImportResult>('/accounts/import', file),
  applyAccountImport: (token: string, items: ImportApplyItem[]) =>
    request<ImportApplyResult>('/accounts/import/apply', body('POST', { token, items })),
  createAccount: (input: unknown) => request<{ account: PublicAccount }>('/accounts', body('POST', input)),
  updateAccount: (id: string, input: unknown) => request<{ account: PublicAccount }>(`/accounts/${id}`, body('PUT', input)),
  deleteAccount: (id: string) => request<{ ok: true }>(`/accounts/${id}`, body('DELETE')),
  reorderAccounts: (ids: string[]) => request<{ ok: true }>('/accounts/order', body('PUT', { ids })),
  setPassword: (id: string, password: string) => request<{ ok: true }>(`/accounts/${id}/password`, body('POST', { password })),
  copyPassword: (id: string) => request<{ password: string }>(`/accounts/${id}/password/copy`, { method: 'POST' }),
  revealExtraPassword: (id: string) =>
    request<{ password: string }>(`/accounts/${id}/extra-password/reveal`, { method: 'POST' }),

  importCharacters: (file: File) => uploadFile<ImportResult>('/characters/import', file),
  applyCharacterImport: (token: string, items: ImportApplyItem[]) =>
    request<ImportApplyResult>('/characters/import/apply', body('POST', { token, items })),
  createCharacter: (input: unknown) => request<{ character: Character }>('/characters', body('POST', input)),
  updateCharacter: (id: string, input: unknown) => request<{ character: Character }>(`/characters/${id}`, body('PUT', input)),
  archiveCharacter: (id: string) => request<{ ok: true }>(`/characters/${id}`, body('DELETE')),

  goldWeek: (periodKey: string) => request<WeekResponse>(`/gold/week/${periodKey}`),
  goldHistory: () => request<{ weeks: WeekSummary[] }>('/gold/history'),
  goldStats: () => request<{ stats: GoldStats }>('/gold/stats'),
  createGoldRow: (input: unknown) => request<{ row: unknown }>('/gold/rows', body('POST', input)),
  updateGoldRow: (id: string, input: unknown) => request<{ row: unknown }>(`/gold/rows/${id}`, body('PUT', input)),
  deleteGoldRow: (id: string) => request<{ ok: true; archived: boolean }>(`/gold/rows/${id}`, body('DELETE')),
  toggleGold: (periodKey: string, rowId: string) =>
    request<{ done: boolean; stage: number; stages: number }>('/gold/toggle', body('POST', { periodKey, rowId })),
  setGoldStage: (periodKey: string, rowId: string, stage: number) =>
    request<{ stage: number; stages: number; done: boolean }>('/gold/stage', body('POST', { periodKey, rowId, stage })),

  createTracker: (input: unknown) => request<{ tracker: Tracker }>('/trackers', body('POST', input)),
  updateTracker: (id: string, input: unknown) => request<{ tracker: Tracker }>(`/trackers/${id}`, body('PUT', input)),
  deleteTracker: (id: string) => request<{ ok: true }>(`/trackers/${id}`, body('DELETE')),
  cloneTracker: (id: string) => request<{ tracker: Tracker }>(`/trackers/${id}/clone`, body('POST')),
  setTrackerProgress: (id: string, characterId: string, taskId: string, count: number) =>
    request<{ ok: true; count: number }>(`/trackers/${id}/progress`, body('POST', { characterId, taskId, count })),

  createRaid: (input: unknown) => request<{ raid: Raid }>('/raids', body('POST', input)),
  updateRaid: (id: string, input: unknown) => request<{ raid: Raid }>(`/raids/${id}`, body('PUT', input)),
  deleteRaid: (id: string) => request<{ ok: true }>(`/raids/${id}`, body('DELETE')),

  saveSettings: (input: Partial<Settings>) => request<{ settings: Settings }>('/settings', body('PUT', input)),
  restore: (payload: unknown) => request<{ ok: true }>('/restore', body('POST', payload)),
  info: () => request<{ dataPath: string }>('/info'),

  versions: () => request<VersionInfo>('/versions'),
  createBackup: () => request<{ backup: DataBackupInfo; backups: DataBackupInfo[] }>('/versions/backup', { method: 'POST' }),
};
