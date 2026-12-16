import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isIPv4 } from 'node:net';

export interface CachedDevice {
  mac: string;
  host: string;
  devType: number;
  port: number;
  lastSeen: number;
}

export interface DeviceCache {
  devices: CachedDevice[];
  lastScan?: number;
  runtimeSeen?: number;
  discoveryDisabled?: boolean;
}

function directory(storagePath: string): string {
  return join(storagePath, 'broadlink-rm-state');
}

function scopeHash(scope: string): string {
  if (typeof scope !== 'string' || !scope || scope.length > 512) throw new Error('Invalid device cache scope');
  return createHash('sha256').update(scope).digest('hex');
}

function file(storagePath: string, scope: string, suffix: string): string {
  return join(directory(storagePath), `devices-${scopeHash(scope)}-${suffix}.json`);
}

function readJson(path: string): unknown {
  try { return JSON.parse(readFileSync(path, 'utf8')); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = `${path}.${process.pid}-${randomBytes(6).toString('hex')}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify(value), { mode: 0o600, flag: 'wx' });
    renameSync(temporary, path);
  } finally {
    rmSync(temporary, { force: true });
  }
}

export function readDeviceCache(storagePath: string, scope: string): DeviceCache {
  const value = readJson(file(storagePath, scope, 'cache')) as DeviceCache | undefined;
  if (value === undefined) return { devices: [] };
  if (!value || !Array.isArray(value.devices) || value.devices.some(device =>
    !device || !/^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(device.mac)
    || !isIPv4(device.host) || !Number.isInteger(device.devType) || device.devType < 0 || device.devType > 65535
    || !Number.isInteger(device.port) || device.port < 1 || device.port > 65535 || !Number.isFinite(device.lastSeen))) {
    throw new Error('Invalid discovered device cache');
  }
  return value;
}

export function updateDeviceCache(storagePath: string, scope: string, update: {
  devices?: CachedDevice[]; lastScan?: number; runtimeSeen?: number; discoveryDisabled?: boolean;
}): void {
  const cache = readDeviceCache(storagePath, scope);
  const devices = new Map(cache.devices.map(device => [device.mac.toLowerCase(), device]));
  for (const device of update.devices || []) devices.set(device.mac.toLowerCase(), device);
  writeJson(file(storagePath, scope, 'cache'), { ...cache, ...update, devices: [...devices.values()] });
}

export function queueDeviceScan(storagePath: string, scope: string): string {
  const id = randomBytes(16).toString('hex');
  writeJson(file(storagePath, scope, `request-${id}`), { requestedAt: Date.now() });
  return id;
}

export function takeDeviceScanRequests(storagePath: string, scope: string): string[] {
  const prefix = `devices-${scopeHash(scope)}`;
  const requestPattern = new RegExp(`^${prefix}-request-([0-9a-f]{32})\\.json$`);
  const resultPattern = new RegExp(`^${prefix}-result-[0-9a-f]{32}\\.json$`);
  let names: string[];
  try { names = readdirSync(directory(storagePath)); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  const requests: string[] = [];
  for (const name of names) {
    if (resultPattern.test(name)) {
      const path = join(directory(storagePath), name);
      try { if (Date.now() - statSync(path).mtimeMs > 60000) rmSync(path, { force: true }); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
      continue;
    }
    const match = name.match(requestPattern);
    if (!match) continue;
    const path = join(directory(storagePath), name);
    const claimed = `${path}.${process.pid}.processing`;
    try { renameSync(path, claimed); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw error;
    }
    try {
      const request = readJson(claimed) as { requestedAt?: unknown } | undefined;
      if (typeof request?.requestedAt === 'number' && Date.now() - request.requestedAt >= 0
        && Date.now() - request.requestedAt <= 30000) requests.push(match[1]);
    } finally { rmSync(claimed, { force: true }); }
  }
  return requests;
}

function resultFile(storagePath: string, scope: string, id: string): string {
  if (!/^[0-9a-f]{32}$/.test(id)) throw new Error('Invalid scan request ID');
  return file(storagePath, scope, `result-${id}`);
}

export function publishDeviceScanResult(storagePath: string, scope: string, id: string, result: { count?: number; error?: string }): void {
  writeJson(resultFile(storagePath, scope, id), result);
}

export function takeDeviceScanResult(storagePath: string, scope: string, id: string): { count?: number; error?: string } | undefined {
  const path = resultFile(storagePath, scope, id);
  const result = readJson(path) as { count?: number; error?: string } | undefined;
  if (result !== undefined) rmSync(path, { force: true });
  return result;
}

export function removeDeviceScanRequest(storagePath: string, scope: string, id: string): void {
  if (!/^[0-9a-f]{32}$/.test(id)) throw new Error('Invalid scan request ID');
  rmSync(file(storagePath, scope, `request-${id}`), { force: true });
}
