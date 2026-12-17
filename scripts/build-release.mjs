import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const BUILD_DIR = path.join(ROOT, 'build', 'release');
const RELEASE_DIR = path.join(ROOT, 'release');
const SEA_FUSE = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} завершилась с кодом ${result.status ?? 'unknown'}`);
  }
}

function runNpm(args) {
  const npmCli = process.env.npm_execpath;
  if (npmCli && fs.existsSync(npmCli)) {
    run(process.execPath, [npmCli, ...args], { cwd: ROOT });
    return;
  }
  run('npm', args, { cwd: ROOT, shell: process.platform === 'win32' });
}

function readmeText(version) {
  return `New Dragon Nest — личная база
Версия ${version}
============================================================

СОСТАВ ПАПКИ
  app.exe    — приложение целиком (сервер, интерфейс и среда Node.js внутри).
  dist\\      — собранный интерфейс, включая иконки профессий. Не удаляйте её.
  README.txt — этот файл.

Node.js и npm на компьютере НЕ требуются.

ЗАПУСК
  1. Запустите app.exe двойным щелчком.
  2. Откроется окно консоли — его нельзя закрывать, пока вы работаете
     с приложением (это и есть работающий сервер). Свернуть можно.
  3. Браузер откроет страницу http://127.0.0.1:3001.
     Если браузер не открылся, откройте этот адрес вручную.

  Приложение слушает только 127.0.0.1 (только этот компьютер), в интернет
  ничего не отправляет, работает полностью офлайн.

ГДЕ ЛЕЖАТ ДАННЫЕ
  Рядом с app.exe, в папке, из которой он запущен:
    data\\db.json        — все аккаунты, персонажи, золото, трекеры, заходы;
    data\\backups\\       — автоматические резервные копии (последние 30);
    .secrets\\key         — ключ шифрования паролей.

  При первом запуске на новом компьютере папка data\\ и пустая база
  создаются автоматически. Для переноса или резервной копии сохраняйте
  папки data\\ и .secrets\\ вместе: без .secrets\\key пароли не расшифровать.

ПОВТОРНЫЙ ЗАПУСК
  - Приложение уже запущено, вкладка открыта: появится предупреждение,
    что приложение уже работает; вторая копия не запускается.
  - Приложение запущено, вкладка закрыта: просто откроется страница
    в браузере, новый сервер не поднимается.

ОБНОВЛЕНИЕ НА НОВУЮ ВЕРСИЮ
  1. Закройте окно консоли старого приложения (или запустите новый app.exe —
     он сам спросит, остановить ли запущенную версию и запустить новую).
  2. Распакуйте новую версию поверх старой папки или замените app.exe и
     папку dist\\ на новые.
  3. Папки data\\ и .secrets\\ НЕ удаляйте и не заменяйте — в архиве релиза
     их нет, поэтому распаковка поверх старой папки существующие данные
     не перезаписывает. Все записи и пароли сохранятся.
  4. Запустите app.exe. Если страница была открыта в браузере, после
     перезапуска сервера она сама перезагрузится на новой версии.

  Перед миграцией формы данных приложение автоматически делает резервную
  копию в data\\backups\\.

ПРЕДУПРЕЖДЕНИЕ WINDOWS DEFENDER SMARTSCREEN
  При первом запуске Windows может показать синее окно «Система Windows
  защитила ваш компьютер» и не дать запустить app.exe.

  Почему так происходит: app.exe — самописный файл, у которого нет платной
  цифровой подписи Authenticode и ещё нет репутации в облаке Microsoft.
  SmartScreen срабатывает на отсутствие подписи и известности файла, а не
  на обнаруженный вирус. То же самое происходит с большинством небольших
  сборок, распространяемых без сертификата.

  Почему этот файл безопасен:
    - он собран из исходников этого проекта командой npm run build:release
      на этом же компьютере (Node.js SEA: исходный код сервера упакован
      внутрь копии node.exe, никаких сторонних загрузчиков и автозапуска);
    - приложение слушает только адрес 127.0.0.1, не имеет доступа в интернет,
      не содержит рекламы, аналитики и телеметрии;
    - все данные хранятся только в папках data\\ и .secrets\\ рядом с app.exe;
    - содержимое можно перепроверить, заново собрав релиз из исходников
      проекта или отсканировав app.exe антивирусом.

  Как запустить: в окне SmartScreen нажмите «Подробнее», затем
  «Выполнить в любом случае».
`;
}

/**
 * Упаковывает элементы папки release в ZIP через встроенные сборки .NET
 * из PowerShell. Имена внутри архива всегда с прямыми слешами `/`, а
 * элементы лежат в корне архива (без вложенной папки `release`).
 */
function compressRelease(items, zipPath) {
  const quote = (value) => `'${value.replaceAll("'", "''")}'`;
  const lines = [
    "$ErrorActionPreference = 'Stop'",
    "$ProgressPreference = 'SilentlyContinue'",
    'Add-Type -AssemblyName System.IO.Compression',
    'Add-Type -AssemblyName System.IO.Compression.FileSystem',
    `$zip = [System.IO.Compression.ZipFile]::Open(${quote(zipPath)}, [System.IO.Compression.ZipArchiveMode]::Create)`,
    'try {',
  ];
  for (const item of items) {
    const stat = fs.statSync(item);
    const name = path.basename(item);
    if (stat.isDirectory()) {
      const prefix = `${name}/`;
      lines.push(`$root = ${quote(item)}`);
      lines.push('Get-ChildItem -LiteralPath $root -Recurse -File | ForEach-Object {');
      lines.push("  $rel = $_.FullName.Substring($root.Length + 1).Replace('\\', '/')");
      lines.push(
        `  [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, ${quote(prefix)} + $rel, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null`,
      );
      lines.push('}');
    } else {
      lines.push(
        `[System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, ${quote(item)}, ${quote(name)}, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null`,
      );
    }
  }
  lines.push('} finally { $zip.Dispose() }');

  const encoded = Buffer.from(lines.join('\n'), 'utf16le').toString('base64');
  run('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded]);
  if (!fs.existsSync(zipPath) || fs.statSync(zipPath).size === 0) {
    throw new Error('Не удалось создать ZIP-архив релиза');
  }
}

async function main() {
  console.log('1/5 Собираем фронтенд и проверяем типы…');
  runNpm(['run', 'build']);
  if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) {
    throw new Error('После сборки не найден dist/index.html');
  }

  console.log('2/5 Собираем сервер в один файл…');
  fs.rmSync(BUILD_DIR, { recursive: true, force: true });
  fs.mkdirSync(BUILD_DIR, { recursive: true });

  const serverBundle = path.join(BUILD_DIR, 'server.cjs');
  await build({
    entryPoints: [path.join(ROOT, 'server', 'main.ts')],
    outfile: serverBundle,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'warning',
  });

  const seaConfigPath = path.join(BUILD_DIR, 'sea-config.json');
  const blobPath = path.join(BUILD_DIR, 'sea-prep.blob');
  fs.writeFileSync(
    seaConfigPath,
    `${JSON.stringify(
      {
        main: 'server.cjs',
        output: 'sea-prep.blob',
        disableExperimentalSEAWarning: true,
        useSnapshot: false,
        useCodeCache: false,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
  run(process.execPath, ['--experimental-sea-config', 'sea-config.json'], { cwd: BUILD_DIR });
  if (!fs.existsSync(blobPath)) throw new Error('Node.js SEA не создал sea-prep.blob');

  console.log('3/5 Собираем release/app.exe…');
  fs.rmSync(RELEASE_DIR, { recursive: true, force: true });
  fs.mkdirSync(RELEASE_DIR, { recursive: true });

  const exePath = path.join(RELEASE_DIR, 'app.exe');
  fs.copyFileSync(process.execPath, exePath);
  fs.chmodSync(exePath, 0o755);

  const postjectCli = path.join(ROOT, 'node_modules', 'postject', 'dist', 'cli.js');
  run(process.execPath, [
    postjectCli,
    exePath,
    'NODE_SEA_BLOB',
    blobPath,
    '--sentinel-fuse',
    SEA_FUSE,
  ]);

  console.log('4/5 Копируем dist и пишем README.txt…');
  fs.cpSync(path.join(ROOT, 'dist'), path.join(RELEASE_DIR, 'dist'), { recursive: true });
  if (!fs.existsSync(path.join(RELEASE_DIR, 'dist', 'icons', 'classes'))) {
    throw new Error('В release/dist не найдена папка icons/classes');
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const version = typeof pkg.version === 'string' ? pkg.version : '0.0.0';
  // BOM помогает старым версиям Блокнота Windows правильно открыть кириллицу.
  fs.writeFileSync(path.join(RELEASE_DIR, 'README.txt'), `\uFEFF${readmeText(version)}`, 'utf8');

  console.log('5/5 Упаковываем release в ZIP-архив…');
  // Старые архивы в release/ не должны оставаться рядом с новой версией.
  for (const entry of fs.readdirSync(RELEASE_DIR)) {
    if (entry.toLowerCase().endsWith('.zip')) {
      fs.rmSync(path.join(RELEASE_DIR, entry), { force: true });
    }
  }
  const zipName = `App-v${version}-win.zip`;
  const zipPath = path.join(RELEASE_DIR, zipName);
  compressRelease([exePath, path.join(RELEASE_DIR, 'dist'), path.join(RELEASE_DIR, 'README.txt')], zipPath);

  fs.rmSync(path.join(ROOT, 'build'), { recursive: true, force: true });

  const sizeMb = (fs.statSync(exePath).size / (1024 * 1024)).toFixed(1);
  const zipMb = (fs.statSync(zipPath).size / (1024 * 1024)).toFixed(1);
  console.log('');
  console.log(`Готово: release/app.exe (${sizeMb} МБ), release/dist, release/README.txt`);
  console.log(`Архив: release/${zipName} (${zipMb} МБ)`);
  console.log('Node.js для запуска release/app.exe не требуется.');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
