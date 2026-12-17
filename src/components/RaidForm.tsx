import { useEffect, useMemo, useState } from 'react';
import { api } from '../api/client';
import { useApp } from '../store';
import { useToast } from '../toast';
import { gameDateKey, gameParts, nextGameTime } from '../../shared/gameTime';
import { Button, Field, Input, Modal } from './ui';
import { IconSelect } from './IconSelect';
import { naturalCompare } from '../../shared/sort';
import type { Character, Raid } from '../../shared/types';

interface RaidFormProps {
  open: boolean;
  raid: Raid | null;
  defaultDate: string | null;
  onClose: () => void;
  onSaved: () => void;
}

export function RaidForm({ open, raid, defaultDate, onClose, onSaved }: RaidFormProps) {
  const { state } = useApp();
  const notify = useToast();

  const [characterId, setCharacterId] = useState('');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [server, setServer] = useState('');
  const [channel, setChannel] = useState('');
  const [saving, setSaving] = useState(false);

  const characterGroups = useMemo(() => {
    const groups: { id: string; title: string; characters: Character[] }[] = state.accounts.map(
      (account) => ({
        id: account.id,
        title: account.title,
        characters: state.characters.filter(
          (character) =>
            character.accountId === account.id &&
            (!character.archived || character.id === raid?.characterId),
        ),
      }),
    );
    const orphans = state.characters.filter(
      (character) =>
        !state.accounts.some((account) => account.id === character.accountId) &&
        (!character.archived || character.id === raid?.characterId),
    );
    if (orphans.length > 0) {
      groups.push({ id: '__none__', title: 'Без аккаунта', characters: orphans });
    }
    return groups.filter((group) => group.characters.length > 0);
  }, [state.accounts, state.characters, raid?.characterId]);

  const servers = useMemo(
    () =>
      [...new Set(state.discordPlaces.map((place) => place.server).filter(Boolean))].sort(
        naturalCompare,
      ),
    [state.discordPlaces],
  );

  const channels = useMemo(() => {
    const forServer = state.discordPlaces
      .filter((place) => !server || place.server.toLowerCase() === server.trim().toLowerCase())
      .map((place) => place.channel)
      .filter(Boolean);
    const source = forServer.length > 0 ? forServer : state.discordPlaces.map((place) => place.channel);
    return [...new Set(source.filter(Boolean))].sort(naturalCompare);
  }, [state.discordPlaces, server]);

  useEffect(() => {
    if (!open) return;
    if (raid) {
      const parts = gameParts(raid.startsAt);
      setCharacterId(raid.characterId);
      setTitle(raid.title);
      setDate(parts.dateKey);
      setTime(parts.time);
      setServer(raid.discordServer);
      setChannel(raid.discordChannel);
    } else {
      setCharacterId(characterGroups[0]?.characters[0]?.id ?? '');
      setTitle('');
      setDate(defaultDate ?? gameDateKey());
      setTime(nextGameTime());
      setServer('');
      setChannel('');
    }
    // Форму заполняем только в момент открытия.
  }, [open, raid, defaultDate]);

  const valid = characterId !== '' && title.trim() !== '' && date !== '' && time !== '';
  const selectGroups = useMemo(
    () =>
      characterGroups.map((group) => ({
        label: group.title,
        options: group.characters.map((character) => ({
          value: character.id,
          label: `${character.name}${character.professionName ? ` · ${character.professionName}` : ''}`,
          professionName: character.professionName,
        })),
      })),
    [characterGroups],
  );

  const save = async () => {
    if (!valid) return;
    setSaving(true);
    try {
      const payload = {
        characterId,
        title: title.trim(),
        date,
        time,
        discordServer: server.trim(),
        discordChannel: channel.trim(),
      };
      if (raid) {
        await api.updateRaid(raid.id, payload);
        notify('Заход обновлён');
      } else {
        await api.createRaid(payload);
        notify('Заход добавлен в календарь');
      }
      onSaved();
      onClose();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось сохранить заход', 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!raid) return;
    if (!window.confirm(`Удалить заход «${raid.title}»?`)) return;
    setSaving(true);
    try {
      await api.deleteRaid(raid.id);
      notify('Заход удалён');
      onSaved();
      onClose();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось удалить заход', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={raid ? 'Заход' : 'Новый заход'}
      onClose={onClose}
      width="lg"
      footer={
        <>
          {raid ? (
            <Button variant="danger" onClick={remove} disabled={saving} className="mr-auto">
              Удалить
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onClose}>
            Отмена
          </Button>
          <Button variant="primary" onClick={save} disabled={!valid || saving}>
            {saving ? 'Сохраняем…' : 'Сохранить'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Персонаж">
          <IconSelect
            ariaLabel="Персонаж"
            iconSize={22}
            value={characterId}
            onChange={setCharacterId}
            groups={selectGroups}
          />
        </Field>

        <Field
          label="Название захода"
          hint="Например, ХБДН. Ранее использованные названия предлагаются при вводе."
        >
          <Input
            list="raid-title-options"
            value={title}
            maxLength={80}
            placeholder="ХБДН"
            onChange={(event) => setTitle(event.target.value)}
          />
          <datalist id="raid-title-options">
            {state.raidTitles.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Дата (игровая)">
            <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>
          <Field label="Время начала (МСК)" hint="Время завершения не указывается.">
            <Input type="time" value={time} onChange={(event) => setTime(event.target.value)} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Сервер Discord" hint="Например, Додики.">
            <Input
              list="raid-server-options"
              value={server}
              maxLength={80}
              placeholder="Додики"
              onChange={(event) => setServer(event.target.value)}
            />
            <datalist id="raid-server-options">
              {servers.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </Field>
          <Field label="Канал Discord" hint="Например, Костяной дракон.">
            <Input
              list="raid-channel-options"
              value={channel}
              maxLength={80}
              placeholder="Костяной дракон"
              onChange={(event) => setChannel(event.target.value)}
            />
            <datalist id="raid-channel-options">
              {channels.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </Field>
        </div>

        <p className="text-xs text-muted">
          Название захода и место в Discord запоминаются после первого сохранения и предлагаются в
          следующих заходах.
        </p>
      </div>
    </Modal>
  );
}
