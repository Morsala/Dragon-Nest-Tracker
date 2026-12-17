import { useMemo, useState } from 'react';
import { api } from '../api/client';
import { useApp } from '../store';
import { useToast } from '../toast';
import { Badge, Button, Empty, Field, Input, Modal, PageHeader, Select } from '../components/ui';
import { ImportModal } from '../components/ImportModal';
import { IconSelect } from '../components/IconSelect';
import { ProfessionIcon } from '../components/ProfessionIcon';
import { CHARACTER_CLASSES, professionsOfClass } from '../../shared/classes';
import { naturalCompare } from '../../shared/sort';
import type { Character } from '../../shared/types';

interface CharacterForm {
  accountId: string;
  name: string;
  className: string;
  professionName: string;
}

export function Characters() {
  const { state, reload } = useApp();
  const notify = useToast();

  const [filterAccount, setFilterAccount] = useState('');
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Character | null>(null);
  const [form, setForm] = useState<CharacterForm>({
    accountId: '',
    name: '',
    className: '',
    professionName: '',
  });
  const [saving, setSaving] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const accountTitle = useMemo(
    () => new Map(state.accounts.map((account) => [account.id, account.title])),
    [state.accounts],
  );

  const rows = state.characters
    .filter((character) => (showArchived ? true : !character.archived))
    .filter((character) => (filterAccount ? character.accountId === filterAccount : true))
    .filter((character) => {
      const query = search.trim().toLowerCase();
      if (!query) return true;
      return (
        character.name.toLowerCase().includes(query) ||
        character.professionName.toLowerCase().includes(query) ||
        character.className.toLowerCase().includes(query)
      );
    })
    .sort((a, b) => naturalCompare(a.name, b.name));

  const openCreate = () => {
    if (state.accounts.length === 0) {
      notify('Сначала добавьте аккаунт', 'error');
      return;
    }
    setEditing(null);
    setForm({
      accountId: state.accounts[0].id,
      name: '',
      className: '',
      professionName: '',
    });
    setFormOpen(true);
  };

  const openEdit = (character: Character) => {
    setEditing(character);
    setForm({
      accountId: character.accountId,
      name: character.name,
      className: character.className,
      professionName: character.professionName,
    });
    setFormOpen(true);
  };

  const submit = async () => {
    if (!form.name.trim()) {
      notify('Укажите имя персонажа', 'error');
      return;
    }
    if (form.className && !form.professionName) {
      notify('Выберите профессию для класса', 'error');
      return;
    }
    const payload = {
      accountId: form.accountId,
      name: form.name.trim(),
      className: form.className,
      professionName: form.professionName,
    };
    setSaving(true);
    try {
      if (editing) await api.updateCharacter(editing.id, payload);
      else await api.createCharacter(payload);
      setFormOpen(false);
      await reload();
      notify(editing ? 'Персонаж обновлён' : 'Персонаж добавлен');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось сохранить', 'error');
    } finally {
      setSaving(false);
    }
  };

  const archive = async (character: Character) => {
    const confirmed = window.confirm(
      `Отправить «${character.name}» в архив? Строки золота тоже уйдут в архив.`,
    );
    if (!confirmed) return;
    try {
      await api.archiveCharacter(character.id);
      await reload();
      notify('Персонаж в архиве');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось архивировать', 'error');
    }
  };

  const restore = async (character: Character) => {
    try {
      await api.updateCharacter(character.id, { archived: false });
      await reload();
      notify('Персонаж возвращён из архива');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось вернуть', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Персонажи"
        subtitle="Персонажи привязаны к аккаунтам и участвуют в строках золота, заходах и трекерах."
        actions={
          <>
            <Input
              className="w-44"
              placeholder="Поиск…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <Select className="w-44" value={filterAccount} onChange={(event) => setFilterAccount(event.target.value)}>
              <option value="">Все аккаунты</option>
              {state.accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.title}
                </option>
              ))}
            </Select>
            <label className="flex items-center gap-2 text-xs text-muted">
              <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />
              архив
            </label>
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              Импорт из Excel
            </Button>
            <Button variant="primary" onClick={openCreate}>
              Добавить персонажа
            </Button>
          </>
        }
      />

      {rows.length === 0 ? (
        <Empty
          title={state.characters.length === 0 ? 'Персонажей пока нет' : 'Ничего не найдено'}
          hint={
            state.characters.length === 0
              ? 'Добавь персонажей — они понадобятся для золота, заходов и трекеров.'
              : 'Измени фильтры или включи показ архива.'
          }
          action={
            state.characters.length === 0 ? (
              <Button variant="primary" onClick={openCreate}>
                Добавить персонажа
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="table-wrap">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className="th">Имя</th>
                <th className="th">Профессия</th>
                <th className="th">Аккаунт</th>
                <th className="th">Статус</th>
                <th className="th w-40">Действия</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((character) => (
                <tr key={character.id} className="hover:bg-panel2/40">
                  <td className="td">
                    <div className="flex items-center gap-2 font-medium">
                      <ProfessionIcon professionName={character.professionName} size={22} />
                      <span>{character.name}</span>
                    </div>
                  </td>
                  <td className="td text-muted">
                    {character.professionName ? (
                      <span className="flex items-center gap-2">
                        <ProfessionIcon professionName={character.professionName} size={26} />
                        <span>{character.professionName}</span>
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="td text-muted">{accountTitle.get(character.accountId) ?? '—'}</td>
                  <td className="td">
                    {character.archived ? <Badge tone="warn">архив</Badge> : <Badge tone="ok">активен</Badge>}
                  </td>
                  <td className="td">
                    <div className="flex flex-wrap gap-1">
                      <Button variant="ghost" onClick={() => openEdit(character)}>
                        Изменить
                      </Button>
                      {character.archived ? (
                        <Button variant="ghost" onClick={() => restore(character)}>
                          Вернуть
                        </Button>
                      ) : (
                        <Button variant="ghost" className="text-danger" onClick={() => archive(character)}>
                          В архив
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ImportModal
        open={importOpen}
        kind="characters"
        onClose={() => setImportOpen(false)}
        onImport={async (file) => {
          const result = await api.importCharacters(file);
          await reload();
          return result;
        }}
        onApply={(token, items) => api.applyCharacterImport(token, items)}
        onApplied={reload}
      />

      <Modal
        open={formOpen}
        title={editing ? 'Редактировать персонажа' : 'Новый персонаж'}
        onClose={() => setFormOpen(false)}
        footer={
          <>
            <Button onClick={() => setFormOpen(false)}>Отмена</Button>
            <Button variant="primary" onClick={submit} disabled={saving}>
              Сохранить
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Аккаунт">
            <Select value={form.accountId} onChange={(event) => setForm({ ...form, accountId: event.target.value })}>
              {state.accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Имя">
            <Input
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              autoFocus
              autoComplete="off"
            />
          </Field>
          <Field label="Класс">
            <Select
              value={form.className}
              onChange={(event) => {
                const className = event.target.value;
                setForm((prev) => ({
                  ...prev,
                  className,
                  professionName: professionsOfClass(className).some(
                    (profession) => profession.name === prev.professionName,
                  )
                    ? prev.professionName
                    : '',
                }));
              }}
            >
              <option value="">Не выбран</option>
              {CHARACTER_CLASSES.map((characterClass) => (
                <option key={characterClass.name} value={characterClass.name}>
                  {characterClass.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Профессия" hint="Профессия выбирается из списка профессий выбранного класса.">
            <IconSelect
              value={form.professionName}
              disabled={!form.className}
              placeholder={form.className ? 'Выберите профессию' : 'Сначала выберите класс'}
              ariaLabel="Профессия"
              iconSize={22}
              onChange={(professionName) => setForm({ ...form, professionName })}
              options={professionsOfClass(form.className).map((profession) => ({
                value: profession.name,
                label: profession.name,
                professionName: profession.name,
              }))}
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
