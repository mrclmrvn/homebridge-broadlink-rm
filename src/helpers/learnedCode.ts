import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface LearnIrRequest {
  name: string;
  host?: string;
  action?: 'start' | 'stop';
  requestedAt: number;
}

export type LearnIrStatus = 'ready' | 'failed';

function scopedFile(storagePath: string, scope: string, prefix: string): string {
  const scopeHash = createHash('sha256').update(scope).digest('hex');
  return join(storagePath, 'broadlink-rm-state', `${prefix}-${scopeHash}.json`);
}

/** Persist the latest captured IR code for the separate Homebridge UI process. */
export function publishLearnedCode(storagePath: string, scope: string, code: string): void {
  const directory = join(storagePath, 'broadlink-rm-state');
  const file = scopedFile(storagePath, scope, 'latest-learned-ir-code');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temporary = `${file}.${process.pid}-${randomBytes(6).toString('hex')}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify({ code, capturedAt: Date.now() }), { mode: 0o600, flag: 'wx' });
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, { force: true });
  }
}

/** Publish learning readiness for the separate Homebridge config UI process. */
export function publishLearnIrStatus(storagePath: string, scope: string, status: LearnIrStatus): void {
  const directory = join(storagePath, 'broadlink-rm-state');
  const file = scopedFile(storagePath, scope, 'learn-ir-status');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temporary = `${file}.${process.pid}-${randomBytes(6).toString('hex')}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify({ status, statusAt: Date.now() }), { mode: 0o600, flag: 'wx' });
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, { force: true });
  }
}

/** Queue a short-lived request for the runtime platform to start its IR learner. */
export function queueLearnIrRequest(storagePath: string, scope: string, name: string, host?: string): number {
  if (!storagePath || typeof scope !== 'string' || !scope || scope.length > 512
    || typeof name !== 'string' || !name.trim() || name.length > 128
    || host !== undefined && (typeof host !== 'string' || host.length > 128)) {
    throw new Error('Invalid IR learning request');
  }
  const directory = join(storagePath, 'broadlink-rm-state');
  const file = scopedFile(storagePath, scope, 'learn-ir-request');
  const requestedAt = Date.now();
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temporary = `${file}.${process.pid}-${randomBytes(6).toString('hex')}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify({ name: name.trim(), host, requestedAt }), { mode: 0o600, flag: 'wx' });
    renameSync(temporary, file);
    return requestedAt;
  } finally {
    rmSync(temporary, { force: true });
  }
}

/** Queue cancellation of the active UI learning session. */
export function queueStopLearnIrRequest(storagePath: string, scope: string, name: string, host?: string): void {
  if (!storagePath || typeof scope !== 'string' || !scope || scope.length > 512
    || typeof name !== 'string' || !name.trim() || name.length > 128
    || host !== undefined && (typeof host !== 'string' || host.length > 128)) {
    throw new Error('Invalid IR learning stop request');
  }
  const directory = join(storagePath, 'broadlink-rm-state');
  const file = scopedFile(storagePath, scope, 'learn-ir-request');
  const temporary = `${file}.${process.pid}-${randomBytes(6).toString('hex')}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify({ action: 'stop', name: name.trim(), host, requestedAt: Date.now() }), { mode: 0o600, flag: 'wx' });
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, { force: true });
  }
}

/** Atomically claim a pending request so only one runtime poll handles it. */
export function consumeLearnIrRequest(storagePath: string, scope: string, now = Date.now()): LearnIrRequest | undefined {
  const file = scopedFile(storagePath, scope, 'learn-ir-request');
  const claimed = `${file}.${process.pid}.processing`;
  try { renameSync(file, claimed); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw error; }
  try {
    const value = JSON.parse(readFileSync(claimed, 'utf8')) as Partial<LearnIrRequest>;
    if (typeof value.name !== 'string' || !value.name.trim()
      || value.action !== undefined && !['start', 'stop'].includes(value.action)
      || value.host !== undefined && typeof value.host !== 'string'
      || typeof value.requestedAt !== 'number' || !Number.isFinite(value.requestedAt)
      || now - value.requestedAt < 0 || now - value.requestedAt > 30_000) return undefined;
    return { name: value.name, host: value.host, action: value.action || 'start', requestedAt: value.requestedAt };
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  } finally {
    rmSync(claimed, { force: true });
  }
}
