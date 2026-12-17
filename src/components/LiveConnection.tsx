import { useEffect } from 'react';

/**
 * Держит живое соединение с сервером. Когда сервер перезапускается
 * (новая версия или повторный запуск start.cmd), страница сама обновляется.
 */
export function LiveConnection() {
  useEffect(() => {
    let source: EventSource | null = null;
    let wasDisconnected = false;

    try {
      source = new EventSource('/api/events');
    } catch {
      return;
    }

    source.onopen = () => {
      if (wasDisconnected) window.location.reload();
    };
    source.onerror = () => {
      wasDisconnected = true;
    };

    return () => {
      source?.close();
    };
  }, []);

  return null;
}
