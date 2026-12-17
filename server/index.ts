import { startServer } from './app';

startServer().catch((error: unknown) => {
  console.error('[server]', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
