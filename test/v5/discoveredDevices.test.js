const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync, writeFileSync, readdirSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { fork } = require('node:child_process');
const cache = require('../../dist/helpers/discoveredDevices');
const discovery = require('../../dist/broadlink/discovery');
const { DeviceManager } = require('../../dist/deviceManager');
const { BroadlinkRMPlatform } = require('../../dist/platform');
const { createHomebridgeAPI } = require('./helpers/homebridgeRuntime');

function storage(t) {
  const root = mkdtempSync(join(tmpdir(), 'broadlink-device-picker-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

const log = { info() {}, warn() {}, error() {}, debug() {} };
const device = (host, macAddress = '01:02:03:04:05:06') => ({
  host, macAddress, devType: 0x520b, port: 80, close() { this.closed = true; }
});

test('successful discovery persists last-seen devices, updates moved IPs and retains missing devices', async t => {
  const root = storage(t), scope = 'plugin:bridge', other = 'plugin:other';
  let now = 1000;
  t.mock.method(Date, 'now', () => now);
  const manager = new DeviceManager(log, (devices, lastScan) => cache.updateDeviceCache(root, scope, { devices, lastScan }));
  t.after(() => manager.closeAll());
  let replies = [device('192.0.2.10'), device('192.0.2.20', '01:02:03:04:05:07'), device('169.254.1.1', '01:02:03:04:05:08')];
  t.mock.method(discovery, 'discoverDevices', async () => replies.map(item => ({ device: item })));
  assert.deepEqual(await manager.discover(), { count: 2 });
  let saved = cache.readDeviceCache(root, scope);
  assert.equal(saved.devices.length, 2);
  assert.equal(saved.devices[0].host, '192.0.2.10');
  assert.ok(saved.lastScan);
  now = 2000;
  replies = [device('192.0.2.11')];
  assert.deepEqual(await manager.discover(), { count: 1 });
  saved = cache.readDeviceCache(root, scope);
  assert.equal(saved.devices.length, 2);
  assert.equal(saved.devices[0].host, '192.0.2.11');
  assert.equal(saved.devices[1].host, '192.0.2.20');
  assert.equal(saved.devices[1].lastSeen, 1000);
  now = 3000;
  replies = [device('192.0.2.11')];
  await manager.discover();
  saved = cache.readDeviceCache(root, scope);
  assert.equal(saved.devices.length, 2);
  assert.equal(saved.devices[0].lastSeen, 3000);
  assert.deepEqual(cache.readDeviceCache(root, other), { devices: [] });
});

test('scan requests are scoped, claimed once and report results or disabled discovery', async t => {
  const root = storage(t), api = createHomebridgeAPI();
  t.mock.method(api.user, 'storagePath', () => root);
  const platform = new BroadlinkRMPlatform(log, { platform: 'BroadlinkRM', name: 'Room' }, api);
  t.after(() => api.emit('shutdown'));
  const scope = '@mrclmrvn/homebridge-broadlink-rm:Room';
  const first = cache.queueDeviceScan(root, scope), second = cache.queueDeviceScan(root, scope);
  const other = cache.queueDeviceScan(root, 'other');
  let count = 0;
  t.mock.method(platform.deviceManager, 'discover', async () => { count++; return { count: 2 }; });
  await platform.processDeviceUiRequests();
  assert.equal(count, 1);
  assert.deepEqual(cache.takeDeviceScanResult(root, scope, first), { count: 2 });
  assert.deepEqual(cache.takeDeviceScanResult(root, scope, second), { count: 2 });
  assert.deepEqual(cache.takeDeviceScanRequests(root, 'other'), [other]);
  assert.deepEqual(cache.takeDeviceScanRequests(root, scope), []);
  platform.config.disableDiscovery = true;
  const disabled = cache.queueDeviceScan(root, scope);
  await platform.processDeviceUiRequests();
  assert.match(cache.takeDeviceScanResult(root, scope, disabled).error, /disabled/i);
  assert.equal(count, 1);
});

test('scan failures do not erase cached devices and corrupt cache errors are explicit', async t => {
  const root = storage(t), scope = 'bridge';
  cache.updateDeviceCache(root, scope, { devices: [{ mac: '01:02:03:04:05:06', host: '192.0.2.10',
    devType: 0x520b, port: 80, lastSeen: 1 }] });
  const manager = new DeviceManager(log, (devices, lastScan) => cache.updateDeviceCache(root, scope, { devices, lastScan }));
  t.after(() => manager.closeAll());
  t.mock.method(discovery, 'discoverDevices', async () => { throw new Error('network error'); });
  assert.match((await manager.discover()).error, /network error/);
  assert.equal(cache.readDeviceCache(root, scope).devices.length, 1);
  const path = join(root, 'broadlink-rm-state', readdirSync(join(root, 'broadlink-rm-state'))[0]);
  writeFileSync(path, '{broken');
  assert.throws(() => cache.readDeviceCache(root, scope), SyntaxError);
});

test('UI server reads the cache and relays a scan to the running platform', async t => {
  const root = storage(t), api = createHomebridgeAPI();
  t.mock.method(api.user, 'storagePath', () => root);
  const platform = new BroadlinkRMPlatform(log, { platform: 'BroadlinkRM', name: 'Room' }, api);
  t.after(() => api.emit('shutdown'));
  const scope = '@mrclmrvn/homebridge-broadlink-rm:Room';
  const child = fork(join(__dirname, '../../homebridge-ui/server.js'), [], {
    env: { ...process.env, HOMEBRIDGE_STORAGE_PATH: root }, stdio: ['ignore', 'ignore', 'ignore', 'ipc']
  });
  t.after(() => { if (child.connected) child.disconnect(); });
  const receive = predicate => new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.off('message', onMessage); reject(new Error('UI server timed out')); }, 5000);
    const onMessage = message => {
      if (!predicate(message)) return;
      clearTimeout(timer);
      child.off('message', onMessage);
      resolve(message);
    };
    child.on('message', onMessage);
  });
  await receive(message => message.action === 'ready');
  t.mock.method(platform.deviceManager, 'discover', async () => {
    cache.updateDeviceCache(root, scope, { lastScan: Date.now(), devices: [
      { mac: '01:02:03:04:05:06', host: '192.0.2.10', devType: 0x520b, port: 80, lastSeen: Date.now() }
    ] });
    return { count: 1 };
  });
  const response = receive(message => message.payload?.requestId === 'scan');
  child.send({ action: 'request', path: '/scan-devices', requestId: 'scan', body: { scope } });
  const timer = setInterval(() => void platform.processDeviceUiRequests(), 25);
  try { assert.deepEqual((await response).payload.data, { count: 1 }); }
  finally { clearInterval(timer); }
  const cached = receive(message => message.payload?.requestId === 'cache');
  child.send({ action: 'request', path: '/discovered-devices', requestId: 'cache', body: { scope } });
  const value = (await cached).payload;
  assert.equal(value.success, true);
  assert.equal(value.data.devices[0].name, 'RM4 Pro');
  assert.equal(value.data.devices[0].host, '192.0.2.10');
});
