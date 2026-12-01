import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Persist the latest captured IR code for the separate Homebridge UI process. */
export function publishLearnedCode(storagePath: string, scope: string, code: string): void {
  const directory = join(storagePath, 'broadlink-rm-state');
  const scopeHash = createHash('sha256').update(scope).digest('hex');
  const file = join(directory, `latest-learned-ir-code-${scopeHash}.json`);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temporary = `${file}.${process.pid}-${randomBytes(6).toString('hex')}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify({ code, capturedAt: Date.now() }), { mode: 0o600, flag: 'wx' });
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, { force: true });
  }
}
