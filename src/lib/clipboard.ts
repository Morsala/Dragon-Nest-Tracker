let clearTimer: number | null = null;

/**
 * Очищает буфер обмена через N секунд после копирования пароля.
 * Браузер может отказать, если вкладка не в фокусе — это не ошибка.
 */
export function scheduleClipboardClear(seconds: number): void {
  if (clearTimer !== null) window.clearTimeout(clearTimer);
  if (seconds <= 0) return;
  clearTimer = window.setTimeout(() => {
    navigator.clipboard.writeText('').catch(() => undefined);
    clearTimer = null;
  }, seconds * 1000);
}
