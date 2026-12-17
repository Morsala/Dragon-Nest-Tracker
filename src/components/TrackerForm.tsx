import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useApp } from '../store';
import { useToast } from '../toast';
import { Button, Field, Input, Modal } from './ui';
import { ProfessionIcon } from './ProfessionIcon';
import type { Tracker } from '../../shared/types';

interface FormState {
  title: string;
  startsAt: string;
  endsAt: string;
  goalCount: string;
  participantIds: string[];
}

const MAX_GOALS = 50;

function toDateInput(value: string): string {
  if (!value) return '';
  return value.slice(0, 10);
}

export function TrackerForm({
  open,
  tracker,
  onClose,
  onSaved,
}: {
  open: boolean;
  tracker: Tracker | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { state } = useApp();
  const notify = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FormState>({
    title: '',
    startsAt: '',
    endsAt: '',
    goalCount: '1',
    participantIds: [],
  });

  useEffect(() => {
    if (!open) return;
    if (tracker) {
      setForm({
        title: tracker.title,
        startsAt: toDateInput(tracker.startsAt),
        endsAt: toDateInput(tracker.endsAt),
        goalCount: String(Math.max(1, tracker.tasks.length)),
        participantIds: [...tracker.participantIds],
      });
    } else {
      setForm({
        title: '',
        startsAt: '',
        endsAt: '',
        goalCount: '1',
        participantIds: state.characters.filter((character) => !character.archived).map((c) => c.id),
      });
    }
  }, [open, tracker, state.characters]);

  const toggleParticipant = (id: string) => {
    setForm((prev) => ({
      ...prev,
      participantIds: prev.participantIds.includes(id)
        ? prev.participantIds.filter((item) => item !== id)
        : [...prev.participantIds, id],
    }));
  };

  const toggleAccount = (characterIds: string[], select: boolean) => {
    setForm((prev) => {
      const next = new Set(prev.participantIds);
      for (const id of characterIds) {
        if (select) next.add(id);
        else next.delete(id);
      }
      return { ...prev, participantIds: [...next] };
    });
  };

  const submit = async () => {
    if (!form.title.trim()) {
      notify('Укажите название трекера', 'error');
      return;
    }
    const goalCount = Number(form.goalCount);
    if (!Number.isInteger(goalCount) || goalCount < 1 || goalCount > MAX_GOALS) {
      notify(`Количество целей — целое число от 1 до ${MAX_GOALS}`, 'error');
      return;
    }

    const tasks = Array.from({ length: goalCount }, (_, index) => ({
      id: tracker?.tasks[index]?.id,
      title: `Цель ${index + 1}`,
      target: 1,
    }));

    const payload = {
      title: form.title.trim(),
      startsAt: form.startsAt,
      endsAt: form.endsAt,
      tasks,
      participantIds: form.participantIds,
    };

    setSaving(true);
    try {
      if (tracker) await api.updateTracker(tracker.id, payload);
      else await api.createTracker(payload);
      onSaved();
      notify(tracker ? 'Трекер обновлён' : 'Трекер создан');
      onClose();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось сохранить трекер', 'error');
    } finally {
      setSaving(false);
    }
  };

  const charactersByAccount = state.accounts
    .map((account) => ({
      account,
      characters: state.characters.filter(
        (character) => character.accountId === account.id && !character.archived,
      ),
    }))
    .filter((group) => group.characters.length > 0);

  const allCharacterIds = charactersByAccount.flatMap((group) =>
    group.characters.map((character) => character.id),
  );
  const selectedAllCount = allCharacterIds.filter((id) => form.participantIds.includes(id)).length;
  const allSelected = allCharacterIds.length > 0 && selectedAllCount === allCharacterIds.length;
  const someSelected = selectedAllCount > 0 && !allSelected;

  const toggleAll = (select: boolean) => {
    setForm((prev) => {
      const next = new Set(prev.participantIds);
      for (const id of allCharacterIds) {
        if (select) next.add(id);
        else next.delete(id);
      }
      return { ...prev, participantIds: [...next] };
    });
  };

  return (
    <Modal
      open={open}
      title={tracker ? 'Редактировать трекер' : 'Новый трекер'}
      onClose={onClose}
      width="lg"
      footer={
        <>
          <Button onClick={onClose}>Отмена</Button>
          <Button variant="primary" onClick={submit} disabled={saving}>
            Сохранить
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Название">
          <Input
            value={form.title}
            onChange={(event) => setForm({ ...form, title: event.target.value })}
            placeholder="Зимний ивент"
            autoFocus
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Начало">
            <Input
              type="date"
              value={form.startsAt}
              onChange={(event) => setForm({ ...form, startsAt: event.target.value })}
            />
          </Field>
          <Field label="Конец">
            <Input
              type="date"
              value={form.endsAt}
              onChange={(event) => setForm({ ...form, endsAt: event.target.value })}
            />
          </Field>
          <Field label="Количество целей">
            <Input
              type="number"
              min={1}
              max={MAX_GOALS}
              step={1}
              value={form.goalCount}
              onChange={(event) => setForm({ ...form, goalCount: event.target.value })}
              placeholder="5"
            />
          </Field>
        </div>

        <div>
          <div className="mb-1 flex items-center gap-2">
            <input
              type="checkbox"
              aria-label="Отметить или снять всех персонажей"
              title="Отметить или снять всех персонажей"
              checked={allSelected}
              disabled={allCharacterIds.length === 0}
              ref={(element) => {
                if (element) element.indeterminate = someSelected;
              }}
              onChange={(event) => toggleAll(event.target.checked)}
            />
            <span className="text-xs uppercase tracking-wide text-muted">Участники</span>
          </div>
          {charactersByAccount.length === 0 ? (
            <p className="text-sm text-muted">Сначала добавьте персонажей.</p>
          ) : (
            <div className="space-y-3">
              {charactersByAccount.map((group) => {
                const characterIds = group.characters.map((character) => character.id);
                const selectedCount = characterIds.filter((id) => form.participantIds.includes(id)).length;
                const allSelected = selectedCount === characterIds.length;
                const someSelected = selectedCount > 0 && !allSelected;
                return (
                  <div key={group.account.id}>
                    <label className="flex w-fit cursor-pointer items-center gap-2 text-xs font-medium tracking-wide text-muted hover:text-main">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        ref={(element) => {
                          if (element) element.indeterminate = someSelected;
                        }}
                        onChange={(event) => toggleAccount(characterIds, event.target.checked)}
                      />
                      {group.account.title}
                    </label>
                    <div className="mt-1 flex flex-wrap gap-3 pl-6">
                      {group.characters.map((character) => (
                        <label key={character.id} className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={form.participantIds.includes(character.id)}
                            onChange={() => toggleParticipant(character.id)}
                          />
                          <ProfessionIcon professionName={character.professionName} size={18} />
                          {character.name}
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
