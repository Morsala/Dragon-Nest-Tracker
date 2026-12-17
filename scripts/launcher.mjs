import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { computeSourceStamp, readBuildInfo, ROOT } from './stamp.mjs';

const PORT = 3001;
const APP_URL = `http://127.0.0.1:${PORT}`;
const TITLE = 'New Dragon Nest';
const PRESENCE_FILE = path.join(os.tmpdir(), `new-dragon-nest-presence-${PORT}.json`);

const args = new Set(process.argv.slice(2));
/** Страница уже открыта: не открываем новую вкладку, она обновится сама. */
const pageAlreadyOpen = args.has('--page-open');
/** Пользователь уже подтвердил обновление в прошлом окне. */
const alreadyConfirmed = args.has('--confirmed');

process.title = TITLE;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function say(message) {
  console.log(message);
}

function hold() {
  // Окно, запущенное напрямую (без start.cmd), не должно закрываться с ошибкой.
  if (!process.stdin.isTTY) return;
  say('');
  spawnSync('cmd', ['/c', 'pause'], { stdio: 'inherit' });
}

async function fetchHealth() {
  try {
    const response = await fetch(`${APP_URL}/api/health`, { signal: AbortSignal.timeout(1500) });
    if (!response.ok) return null;
    const data = await response.json();
    return data && data.ok === true ? data : null;
  } catch {
    return null;
  }
}

/** PID процесса, который слушает порт 3001 (наш сервер). */
function findServerPid() {
  const result = spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8' });
  if (!result.stdout) return null;
  for (const line of result.stdout.split(/\r?\n/)) {
    if (!line.includes(`:${PORT}`)) continue;
    const parts = line.trim().split(/\s+/);
    const state = parts[parts.length - 2];
    if (state !== 'LISTENING') continue;
    const pid = Number(parts[parts.length - 1]);
    if (Number.isInteger(pid) && pid > 0) return pid;
  }
  return null;
}

/** Сервер записывает в файл, открыта ли страница в браузере (для запуска при выключенном сервере). */
function presencePages() {
  try {
    const raw = fs.readFileSync(PRESENCE_FILE, 'utf8');
    const data = JSON.parse(raw);
    return Number(data.pages) || 0;
  } catch {
    return 0;
  }
}

/** Окно с сообщением. Возвращает true, если нажали «Да». */
function popup(text, options = {}) {
  const { yesNo = false, icon = 64 } = options;
  const buttons = yesNo ? 4 : 0;
  const escaped = text.replaceAll("'", "''");
  const script = [
    '$ws = New-Object -ComObject WScript.Shell',
    `exit $ws.Popup('${escaped}', 0, '${TITLE}', ${buttons + icon})`,
  ].join('; ');
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const result = spawnSync(
    'powershell',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
    { stdio: 'ignore' },
  );
  return result.status === 6;
}

function openBrowser() {
  const child = spawn('cmd.exe', ['/c', 'start', '', APP_URL], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();
}

function runNpm(npmArgs, title) {
  say(title);
  const result = spawnSync('npm', npmArgs, { cwd: ROOT, stdio: 'inherit', shell: true });
  return result.status ?? 1;
}

function dependenciesOutdated() {
  const modules = path.join(ROOT, 'node_modules');
  if (!fs.existsSync(modules)) return true;
  const lock = path.join(ROOT, 'package-lock.json');
  const installedLock = path.join(modules, '.package-lock.json');
  if (!fs.existsSync(lock) || !fs.existsSync(installedLock)) return false;
  return fs.statSync(lock).mtimeMs > fs.statSync(installedLock).mtimeMs;
}

async function waitForPortFree(timeoutMs) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (!findServerPid() && !(await fetchHealth())) return true;
    await sleep(300);
  }
  return false;
}

/** Новое окно консоли: сборка и запуск после подтверждённого обновления. */
function launchUpdatedConsole(pageOpen) {
  const node = process.execPath;
  const launcher = path.join(ROOT, 'scripts', 'launcher.mjs');
  const quoted = (value) => `'${value.replaceAll("'", "''")}'`;
  const launcherArgs = [quoted(`"${launcher}"`), quoted('--confirmed')];
  if (pageOpen) launcherArgs.push(quoted('--page-open'));

  const script = [
    `Start-Process -FilePath ${quoted(node)}`,
    `-ArgumentList @(${launcherArgs.join(', ')})`,
    `-WorkingDirectory ${quoted(ROOT)}`,
  ].join(' ');
  spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { stdio: 'ignore' });
}

/** Запускает сервер в этом окне и держит его до остановки. */
async function runServer() {
  const pageHint = pageAlreadyOpen || presencePages() > 0;
  const child = spawn('npm', ['start'], { cwd: ROOT, stdio: 'inherit', shell: true });
  const finished = new Promise((resolve) => {
    child.on('exit', (code) => resolve(code ?? 0));
  });

  const health = await (async () => {
    const started = Date.now();
    while (Date.now() - started < 60_000) {
      if (child.exitCode !== null) return null;
      const current = await fetchHealth();
      if (current) return current;
      await sleep(400);
    }
    return null;
  })();
  if (!health) {
    if (child.exitCode === null) say('Сервер не ответил за 60 секунд. Проверьте сообщения выше.');
    return finished;
  }

  if (!pageAlreadyOpen) {
    if (!pageHint) {
      openBrowser();
    } else {
      // Страница была открыта: даём ей переподключиться и обновиться самой.
      const connected = await (async () => {
        const started = Date.now();
        while (Date.now() - started < 12_000) {
          const current = await fetchHealth();
          if ((current?.clients ?? 0) > 0) return true;
          await sleep(500);
        }
        return false;
      })();
      if (!connected) openBrowser();
    }
  }

  return finished;
}

async function main() {
  say(TITLE);
  say('Проверяем версию и состояние приложения…');

  const health = await fetchHealth();
  const dist = readBuildInfo();
  const distReady = fs.existsSync(path.join(ROOT, 'dist', 'index.html'));
  const sourceStamp = computeSourceStamp();
  const distStamp = dist?.stamp ?? null;
  const serverStamp = typeof health?.buildStamp === 'string' ? health.buildStamp : null;

  if (health) {
    const outdated = !distReady || distStamp !== sourceStamp || serverStamp !== sourceStamp;

    if (!outdated) {
      if ((health.clients ?? 0) > 0) {
        popup('Приложение уже запущено, страница открыта в браузере.', { icon: 48 });
        return 0;
      }
      say('Приложение уже запущено. Открываем страницу в браузере.');
      openBrowser();
      return 0;
    }

    if (!alreadyConfirmed) {
      const confirmed = popup(
        'Доступна новая версия приложения.\n\nОбновить сейчас? Текущая сессия будет закрыта, затем запустится сборка.',
        { yesNo: true, icon: 32 },
      );
      if (!confirmed) {
        say('Обновление отменено.');
        return 0;
      }
    }

    const pid = findServerPid();
    if (pid) {
      say('Останавливаем прошлую сессию…');
      spawnSync('taskkill', ['/PID', String(pid), '/F', '/T'], { stdio: 'ignore' });
    }
    if (!(await waitForPortFree(10_000))) {
      popup('Не удалось остановить прошлую сессию. Закройте окно приложения вручную и запустите start.cmd снова.', {
        icon: 48,
      });
      return 1;
    }

    say('Открываем новое окно для сборки и запуска…');
    launchUpdatedConsole((health.clients ?? 0) > 0);
    return 0;
  }

  if (findServerPid()) {
    popup(`Порт ${PORT} занят другим приложением. Освободите его и запустите start.cmd снова.`, { icon: 48 });
    return 1;
  }

  if (dependenciesOutdated()) {
    if (runNpm(['install', '--no-fund', '--no-audit'], 'Устанавливаем зависимости…') !== 0) {
      say('Не удалось установить зависимости.');
      hold();
      return 1;
    }
  }

  if (!distReady || distStamp !== sourceStamp) {
    if (runNpm(['run', 'build'], 'Собираем приложение…') !== 0) {
      say('Сборка завершилась с ошибкой. Данные в data/ не изменялись.');
      hold();
      return 1;
    }
  }

  return runServer();
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    hold();
    process.exitCode = 1;
  });
