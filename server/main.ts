import { IS_PACKAGED } from './runtime';

async function main(): Promise<void> {
  if (IS_PACKAGED) {
    const { runPackagedApp } = await import('./packagedLauncher');
    await runPackagedApp();
    return;
  }
  await import('./index');
}

main().catch((error: unknown) => {
  console.error('[server]', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
