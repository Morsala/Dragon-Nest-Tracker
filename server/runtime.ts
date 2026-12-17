import path from 'node:path';

/**
 * Каталог, относительно которого лежат `data/`, `.secrets/` и `dist/`.
 *
 * В обычном запуске (`npm start`, `start.cmd`) это текущий каталог проекта.
 * В собранном `app.exe` — каталог, где лежит сам исполняемый файл: так данные
 * остаются рядом с приложением, даже если ярлык запускает его из другого места.
 */
const EXE_NAME = path.basename(process.execPath).toLowerCase();
const RUNNING_AS_NODE = EXE_NAME === 'node' || EXE_NAME === 'node.exe';

export const APP_ROOT = RUNNING_AS_NODE ? process.cwd() : path.dirname(process.execPath);

/** Приложение запущено из собранного `.exe`, а не из исходников. */
export const IS_PACKAGED = !RUNNING_AS_NODE;
