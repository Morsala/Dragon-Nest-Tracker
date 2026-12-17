import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Router, type Response } from 'express';
import { BUILD_INFO } from './buildInfo';

/**
 * Файл в системном временном каталоге: сколько страниц сейчас открыто.
 * Нужен лаунчеру, когда сервер выключен, а страница в браузере осталась.
 */
function presenceFile(port: number): string {
  return path.join(os.tmpdir(), `new-dragon-nest-presence-${port}.json`);
}

function writePresence(port: number, pages: number): void {
  try {
    fs.writeFileSync(
      presenceFile(port),
      JSON.stringify({ pages, updatedAt: new Date().toISOString() }),
      'utf8',
    );
  } catch {
    // Подсказка для лаунчера вспомогательная: ошибка записи не ломает сервер.
  }
}

export interface EventsHub {
  router: Router;
  /** Сколько страниц приложения открыто в браузере. */
  pages: () => number;
}

/**
 * Живое соединение со страницей (Server-Sent Events).
 * Когда сервер перезапускается, страница переподключается и обновляет себя,
 * а лаунчер по числу подключений понимает, открыт ли сайт в браузере.
 */
export function createEventsHub(port: number): EventsHub {
  const router = Router();
  const clients = new Set<Response>();

  router.get('/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    res.write('retry: 2000\n\n');
    const hello = JSON.stringify({
      buildStamp: BUILD_INFO?.stamp ?? null,
      version: BUILD_INFO?.version ?? null,
    });
    res.write(`event: hello\ndata: ${hello}\n\n`);

    clients.add(res);
    writePresence(port, clients.size);

    const heartbeat = setInterval(() => {
      res.write(': ping\n\n');
    }, 25_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      clients.delete(res);
      writePresence(port, clients.size);
    });
  });

  return { router, pages: () => clients.size };
}
