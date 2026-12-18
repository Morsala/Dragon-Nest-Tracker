import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useApp } from '../store';
import { useToast } from '../toast';
import { scheduleClipboardClear } from '../lib/clipboard';
import { fmtDate } from '../lib/format';
import { maskEmail } from '../lib/mask';
import { naturalCompare } from '../../shared/sort';
import { Button, Empty, Field, IconButton, Input, Modal, PageHeader } from '../components/ui';
import { ImportModal } from '../components/ImportModal';
import type { PublicAccount } from '../../shared/types';

function EyeIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M10.7 5.1A10.9 10.9 0 0 1 12 5c7 0 10 7 10 7a13.2 13.2 0 0 1-1.7 2.7" />
      <path d="M6.6 6.6A13.5 13.5 0 0 0 2 12s3 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
      <path d="M2 2l20 20" />
    </svg>
  );
}

interface AccountForm {
  title: string;
  email: string;
  extraPassword: string;
}

const emptyForm: AccountForm = { title: '', email: '', extraPassword: '' };

function generatePassword(length = 16): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => chars[byte % chars.length]).join('');
}

export function Accounts() {
  const { state, reload } = useApp();
  const notify = useToast();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PublicAccount | null>(null);
  const [form, setForm] = useState<AccountForm>(emptyForm);
  const [removeExtra, setRemoveExtra] = useState(false);
  const [saving, setSaving] = useState(false);

  const [passwordAccount, setPasswordAccount] = useState<PublicAccount | null>(null);
  const [password, setPassword] = useState('');
  const [passwordRepeat, setPasswordRepeat] = useState('');
  const [search, setSearch] = useState('');

  const [extraRevealed, setExtraRevealed] = useState<{ id: string; value: string } | null>(null);
  const [extraBusyId, setExtraBusyId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const characterCount = useMemo(() => {
    const map = new Map<string, number>();
    for (const character of state.characters) {
      if (character.archived) continue;
      map.set(character.accountId, (map.get(character.accountId) ?? 0) + 1);
    }
    return map;
  }, [state.characters]);

  const visible = state.accounts
    .filter((account) => {
      const query = search.trim().toLowerCase();
      if (!query) return true;
      return (
        account.title.toLowerCase().includes(query) ||
        account.email.toLowerCase().includes(query)
      );
    })
    .sort((a, b) => naturalCompare(a.title, b.title));

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setRemoveExtra(false);
    setFormOpen(true);
  };

  const openEdit = (account: PublicAccount) => {
    setEditing(account);
    setForm({ title: account.title, email: account.email, extraPassword: '' });
    setRemoveExtra(false);
    setFormOpen(true);
  };

  const submitForm = async () => {
    if (!form.title.trim()) {
      notify('Укажите логин', 'error');
      return;
    }
    const extra = form.extraPassword.trim();
    if (extra && !/^\d{4}$/.test(extra)) {
      notify('Доп. пароль — ровно 4 цифры', 'error');
      return;
    }
    if (removeExtra && extra) {
      notify('Оставьте поле доп. пароля пустым или снимите удаление', 'error');
      return;
    }

    const payload: { title: string; email: string; extraPassword?: string } = {
      title: form.title.trim(),
      email: form.email.trim(),
    };
    if (editing) {
      if (removeExtra) payload.extraPassword = '';
      else if (extra) payload.extraPassword = extra;
    } else if (extra) {
      payload.extraPassword = extra;
    }

    setSaving(true);
    try {
      if (editing) await api.updateAccount(editing.id, payload);
      else await api.createAccount(payload);
      setFormOpen(false);
      setExtraRevealed(null);
      await reload();
      notify(editing ? 'Аккаунт обновлён' : 'Аккаунт добавлен');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось сохранить', 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (account: PublicAccount) => {
    const confirmed = window.confirm(
      `Удалить аккаунт «${account.title}» вместе с персонажами, строками золота и заходами? История недель сохранится.`,
    );
    if (!confirmed) return;
    try {
      await api.deleteAccount(account.id);
      if (extraRevealed?.id === account.id) setExtraRevealed(null);
      await reload();
      notify('Аккаунт удалён');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось удалить', 'error');
    }
  };

  const copyLogin = async (account: PublicAccount) => {
    try {
      await navigator.clipboard.writeText(account.title);
      notify('Логин скопирован');
    } catch {
      notify(
        'Браузер не разрешил доступ к буферу обмена. Разрешите копирование для localhost и попробуйте снова.',
        'error',
      );
    }
  };

  const copyEmail = async (account: PublicAccount) => {
    if (!account.email) return;
    try {
      await navigator.clipboard.writeText(account.email);
      notify('Адрес почты скопирован');
    } catch {
      notify(
        'Браузер не разрешил доступ к буферу обмена. Разрешите копирование для localhost и попробуйте снова.',
        'error',
      );
    }
  };

  const toggleExtra = async (account: PublicAccount) => {
    if (extraRevealed?.id === account.id) {
      setExtraRevealed(null);
      return;
    }
    if (!account.hasExtraPassword) return;
    setExtraBusyId(account.id);
    try {
      const result = await api.revealExtraPassword(account.id);
      setExtraRevealed({ id: account.id, value: result.password });
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось получить доп. пароль', 'error');
    } finally {
      setExtraBusyId(null);
    }
  };

  const copyPassword = async (account: PublicAccount) => {
    try {
      const result = await api.copyPassword(account.id);
      try {
        await navigator.clipboard.writeText(result.password);
      } catch {
        throw new Error(
          'Браузер не разрешил доступ к буферу обмена. Разрешите копирование для localhost и попробуйте снова.',
        );
      }
      scheduleClipboardClear(state.settings.clipboardClearSeconds);
      notify(
        state.settings.clipboardClearSeconds > 0
          ? `Пароль скопирован. Буфер очистится через ${state.settings.clipboardClearSeconds} с`
          : 'Пароль скопирован',
      );
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось скопировать пароль', 'error');
    }
  };

  const openPassword = (account: PublicAccount) => {
    setPasswordAccount(account);
    setPassword('');
    setPasswordRepeat('');
  };

  const submitPassword = async () => {
    if (!passwordAccount) return;
    if (!password) {
      notify('Введите новый пароль', 'error');
      return;
    }
    if (password !== passwordRepeat) {
      notify('Пароли не совпадают', 'error');
      return;
    }
    try {
      await api.setPassword(passwordAccount.id, password);
      setPasswordAccount(null);
      setPassword('');
      setPasswordRepeat('');
      await reload();
      notify('Пароль обновлён');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось сохранить пароль', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Аккаунты"
        subtitle="Основные пароли хранятся зашифрованными. Посмотреть их нельзя — только скопировать или заменить."
        actions={
          <>
            <Input
              placeholder="Поиск…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="w-48"
            />
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              Импорт из Excel
            </Button>
            <Button variant="primary" onClick={openCreate}>
              Добавить аккаунт
            </Button>
          </>
        }
      />

      {visible.length === 0 ? (
        <Empty
          title={state.accounts.length === 0 ? 'Аккаунтов пока нет' : 'Ничего не найдено'}
          hint={
            state.accounts.length === 0
              ? 'Начни с добавления аккаунта, затем добавь его персонажей.'
              : 'Попробуй изменить запрос.'
          }
          action={
            state.accounts.length === 0 ? (
              <Button variant="primary" onClick={openCreate}>
                Добавить аккаунт
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="table-wrap">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className="th">Логин</th>
                <th className="th">Почта</th>
                <th className="th">Доп. пароль</th>
                <th className="th">Персонажи</th>
                <th className="th">Основной пароль</th>
                <th className="th w-32 text-center">Действия</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((account) => {
                const revealed = extraRevealed?.id === account.id;
                return (
                  <tr key={account.id} className="hover:bg-panel2/40">
                    <td className="td">
                      <div className="flex items-center gap-2">
                        <div className="font-medium">{account.title}</div>
                        <IconButton
                          onClick={() => copyLogin(account)}
                          title="Скопировать логин"
                          aria-label="Скопировать логин"
                        >
                          ⧉
                        </IconButton>
                      </div>
                    </td>
                    <td className="td">
                      {account.email ? (
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm" title="Полный адрес скрыт">
                            {maskEmail(account.email)}
                          </span>
                          <IconButton
                            onClick={() => copyEmail(account)}
                            title="Скопировать адрес почты"
                            aria-label="Скопировать адрес почты"
                          >
                            ⧉
                          </IconButton>
                        </div>
                      ) : (
                        <span className="text-xs text-muted">не указана</span>
                      )}
                    </td>
                    <td className="td">
                      {account.hasExtraPassword ? (
                        <div className="flex items-center gap-2">
                          <span className="font-mono tracking-widest">
                            {revealed ? extraRevealed.value : '••••'}
                          </span>
                          <IconButton
                            disabled={state.settings.demoMode || extraBusyId === account.id}
                            onClick={() => toggleExtra(account)}
                            title={
                              state.settings.demoMode
                                ? 'Недоступно в режиме демонстрации'
                                : revealed
                                  ? 'Скрыть доп. пароль'
                                  : 'Показать доп. пароль'
                            }
                            aria-label={revealed ? 'Скрыть доп. пароль' : 'Показать доп. пароль'}
                          >
                            {revealed ? <EyeOffIcon /> : <EyeIcon />}
                          </IconButton>
                        </div>
                      ) : (
                        <span className="text-xs text-muted">не задан</span>
                      )}
                    </td>
                    <td className="td">
                      <Link className="text-accent2 hover:underline" to="/characters">
                        {characterCount.get(account.id) ?? 0}
                      </Link>
                    </td>
                    <td className="td relative">
                      {account.hasPassword ? (
                        <>
                          <div className="flex min-h-[3.75rem] items-center gap-2">
                            <span className="font-mono tracking-widest text-muted">••••••</span>
                            <IconButton
                              disabled={state.settings.demoMode}
                              onClick={() => copyPassword(account)}
                              title={
                                state.settings.demoMode
                                  ? 'Недоступно в режиме демонстрации'
                                  : 'Скопировать пароль'
                              }
                              aria-label="Скопировать пароль"
                            >
                              ⧉
                            </IconButton>
                          </div>
                          <div className="absolute bottom-1.5 left-3 whitespace-nowrap text-[11px] leading-4 text-muted">
                            изменён {fmtDate(account.passwordUpdatedAt)}
                          </div>
                        </>
                      ) : (
                        <span className="text-xs text-muted">не задан</span>
                      )}
                    </td>
                    <td className="td">
                      <div className="flex items-center justify-center gap-1">
                        <IconButton
                          variant="ghost"
                          disabled={state.settings.demoMode}
                          onClick={() => openPassword(account)}
                          title={
                            state.settings.demoMode
                              ? 'Недоступно в режиме демонстрации'
                              : account.hasPassword
                                ? 'Заменить пароль'
                                : 'Задать пароль'
                          }
                          aria-label={account.hasPassword ? 'Заменить пароль' : 'Задать пароль'}
                        >
                          🔐︎
                        </IconButton>
                        <IconButton
                          variant="ghost"
                          onClick={() => openEdit(account)}
                          title="Изменить запись"
                          aria-label="Изменить запись"
                        >
                          ✎
                        </IconButton>
                        <IconButton
                          variant="ghost"
                          className="text-danger"
                          onClick={() => remove(account)}
                          title="Удалить запись"
                          aria-label="Удалить запись"
                        >
                          ✖
                        </IconButton>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={formOpen}
        title={editing ? 'Редактировать аккаунт' : 'Новый аккаунт'}
        onClose={() => setFormOpen(false)}
        footer={
          <>
            <Button onClick={() => setFormOpen(false)}>Отмена</Button>
            <Button variant="primary" onClick={submitForm} disabled={saving}>
              Сохранить
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Логин" hint="Он же название аккаунта в списках.">
            <Input
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              placeholder="morsik"
              autoFocus
              autoComplete="off"
            />
          </Field>
          <Field label="Адрес почты" hint="В общем списке показывается частично; скопировать можно кнопкой.">
            <Input
              type="email"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
              placeholder="name@example.com"
              autoComplete="off"
            />
          </Field>
          <Field
            label="Доп. пароль"
            hint={
              editing
                ? editing.hasExtraPassword
                  ? removeExtra
                    ? 'Доп. пароль будет удалён при сохранении.'
                    : 'Оставьте пустым, чтобы не менять. Новые 4 цифры заменят текущий.'
                  : '4 цифры. Необязательно.'
                : '4 цифры. Необязательно.'
            }
          >
            <Input
              value={form.extraPassword}
              onChange={(event) => setForm({ ...form, extraPassword: event.target.value.replace(/\D/g, '').slice(0, 4) })}
              inputMode="numeric"
              maxLength={4}
              placeholder="••••"
              autoComplete="off"
              disabled={removeExtra}
            />
          </Field>
          {editing && editing.hasExtraPassword ? (
            <label className="flex items-center gap-2 text-xs text-muted">
              <input
                type="checkbox"
                checked={removeExtra}
                onChange={(event) => {
                  setRemoveExtra(event.target.checked);
                  if (event.target.checked) setForm({ ...form, extraPassword: '' });
                }}
              />
              Удалить доп. пароль
            </label>
          ) : null}
          {!editing ? (
            <p className="text-xs text-muted">
              Основной пароль задаётся отдельно после создания аккаунта — так он не попадёт в форму.
            </p>
          ) : null}
        </div>
      </Modal>

      <ImportModal
        open={importOpen}
        kind="accounts"
        onClose={() => setImportOpen(false)}
        onImport={async (file) => {
          const result = await api.importAccounts(file);
          setExtraRevealed(null);
          await reload();
          return result;
        }}
        onApply={(token, items) => api.applyAccountImport(token, items)}
        onApplied={reload}
      />

      <Modal
        open={passwordAccount !== null}
        title={passwordAccount?.hasPassword ? 'Заменить пароль' : 'Задать пароль'}
        onClose={() => setPasswordAccount(null)}
        footer={
          <>
            <Button onClick={() => setPasswordAccount(null)}>Отмена</Button>
            <Button variant="primary" onClick={submitPassword}>
              Сохранить
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-muted">
            Текущий пароль не отображается и не запрашивается. Новый пароль заменит старый.
          </p>
          <Field label="Новый пароль">
            <Input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              name=""
              autoFocus
            />
          </Field>
          <Field label="Повторите пароль">
            <Input
              type="password"
              value={passwordRepeat}
              onChange={(event) => setPasswordRepeat(event.target.value)}
              autoComplete="new-password"
            />
          </Field>
          <Button
            variant="secondary"
            onClick={() => {
              const generated = generatePassword();
              setPassword(generated);
              setPasswordRepeat(generated);
            }}
          >
            Сгенерировать
          </Button>
        </div>
      </Modal>
    </div>
  );
}
