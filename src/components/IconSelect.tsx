import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { ProfessionIcon } from './ProfessionIcon';

export interface IconOption {
  value: string;
  label: string;
  /** Название профессии из справочника — показывается иконка слева от текста. */
  professionName?: string;
}

export interface IconOptionGroup {
  label: string;
  options: IconOption[];
}

interface IconSelectProps {
  value: string;
  onChange: (value: string) => void;
  options?: IconOption[];
  groups?: IconOptionGroup[];
  /** Текст пустого значения; если задан, в списке есть пункт со сбросом выбора. */
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
  iconSize?: number;
}

interface MenuRect {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

/**
 * Выпадающий список с иконками профессий в каждом пункте.
 * Нативный <select> не умеет показывать картинки в option, поэтому список свой.
 */
export function IconSelect({
  value,
  onChange,
  options,
  groups,
  placeholder,
  disabled = false,
  className = '',
  ariaLabel,
  iconSize = 20,
}: IconSelectProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [rect, setRect] = useState<MenuRect | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const allOptions = useMemo<IconOption[]>(
    () => [...(options ?? []), ...(groups ?? []).flatMap((group) => group.options)],
    [options, groups],
  );

  // Все пункты в порядке отображения (включая пустой), чтобы клавиатура ходила по списку.
  const items = useMemo<IconOption[]>(() => {
    const list: IconOption[] = [];
    if (placeholder !== undefined) list.push({ value: '', label: placeholder });
    list.push(...(options ?? []));
    for (const group of groups ?? []) list.push(...group.options);
    return list;
  }, [placeholder, options, groups]);

  const selected = allOptions.find((option) => option.value === value);

  const updateRect = useCallback(() => {
    const element = buttonRef.current;
    if (!element) return;
    const box = element.getBoundingClientRect();
    const gap = 4;
    const spaceBelow = window.innerHeight - box.bottom - gap;
    const spaceAbove = box.top - gap;
    const openUp = spaceBelow < 180 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(320, openUp ? spaceAbove : spaceBelow));
    setRect(
      openUp
        ? {
            left: box.left,
            width: box.width,
            bottom: window.innerHeight - box.top + gap,
            maxHeight,
          }
        : {
            left: box.left,
            width: box.width,
            top: box.bottom + gap,
            maxHeight,
          },
    );
  }, []);

  const openMenu = useCallback(() => {
    if (disabled) return;
    updateRect();
    const index = items.findIndex((item) => item.value === value);
    setActiveIndex(index >= 0 ? index : 0);
    setOpen(true);
  }, [disabled, items, updateRect, value]);

  const choose = (item: IconOption | undefined) => {
    if (!item) return;
    onChange(item.value);
    setOpen(false);
    buttonRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    updateRect();

    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onWindowKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    const onScroll = (event: Event) => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      updateRect();
    };

    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onWindowKey);
    window.addEventListener('resize', updateRect);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onWindowKey);
      window.removeEventListener('resize', updateRect);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open, updateRect]);

  useEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    const node = menu?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    if (!menu || !node) return;
    const nodeRect = node.getBoundingClientRect();
    const menuBox = menu.getBoundingClientRect();
    if (nodeRect.top < menuBox.top) menu.scrollTop -= menuBox.top - nodeRect.top;
    else if (nodeRect.bottom > menuBox.bottom) menu.scrollTop += nodeRect.bottom - menuBox.bottom;
  }, [open, activeIndex]);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (!open) {
      if (
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'Enter' ||
        event.key === ' '
      ) {
        event.preventDefault();
        openMenu();
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => (items.length > 0 ? (index + 1) % items.length : 0));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) =>
        items.length > 0 ? (index - 1 + items.length) % items.length : 0,
      );
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(Math.max(0, items.length - 1));
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      choose(items[activeIndex]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  const renderOption = (item: IconOption, index: number) => {
    const isActive = index === activeIndex;
    const isSelected = item.value === value && (item.value !== '' || placeholder !== undefined);
    return (
      <button
        key={`${item.value}-${index}`}
        type="button"
        role="option"
        aria-selected={isSelected}
        data-index={index}
        onMouseEnter={() => setActiveIndex(index)}
        onClick={() => choose(item)}
        className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm ${
          isActive ? 'bg-panel2 text-main' : 'text-main'
        } ${isSelected ? 'font-medium' : ''}`}
      >
        {item.professionName ? (
          <ProfessionIcon professionName={item.professionName} size={iconSize} />
        ) : (
          <span className="inline-block shrink-0" style={{ width: iconSize, height: iconSize }} />
        )}
        <span className="min-w-0 flex-1 truncate">{item.label}</span>
        {isSelected ? <span className="shrink-0 text-accent">✓</span> : null}
      </button>
    );
  };

  let runningIndex = 0;

  return (
    <div className={`relative ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={onKeyDown}
        className="input flex w-full items-center justify-between gap-2 text-left disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span className="flex min-w-0 items-center gap-2">
          {selected?.professionName ? (
            <ProfessionIcon professionName={selected.professionName} size={iconSize} />
          ) : null}
          <span className={`truncate ${selected ? '' : 'text-muted'}`}>
            {selected ? selected.label : (placeholder ?? '')}
          </span>
        </span>
        <svg
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`h-3.5 w-3.5 shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        >
          <path d="M5 7.5l5 5 5-5" />
        </svg>
      </button>

      {open && rect ? (
        <div
          ref={menuRef}
          role="listbox"
          aria-label={ariaLabel}
          style={{
            position: 'fixed',
            left: rect.left,
            width: rect.width,
            top: rect.top,
            bottom: rect.bottom,
            maxHeight: rect.maxHeight,
          }}
          className="z-50 overflow-y-auto rounded-lg border border-line bg-panel py-1 shadow-2xl"
        >
          {placeholder !== undefined ? renderOption({ value: '', label: placeholder }, runningIndex++) : null}
          {(options ?? []).map((item) => renderOption(item, runningIndex++))}
          {(groups ?? []).map((group) => (
            <div key={group.label}>
              <div className="px-3 pb-1 pt-2 text-xs font-medium uppercase tracking-wide text-muted">
                {group.label}
              </div>
              {group.options.map((item) => renderOption(item, runningIndex++))}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
