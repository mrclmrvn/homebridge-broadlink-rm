const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { hap, createHomebridgeAPI } = require('./helpers/homebridgeRuntime');
const { createAccessoryInstance } = require('../../dist/accessories');

// Real Homebridge API, real HAP classes and real fakegato-history: no mocked Service or history recorder.
const dir = fs.mkdtempSync(join(tmpdir(), 'heatercooler-history-'));
const api = createHomebridgeAPI();
Object.defineProperty(api, 'user', { value: { storagePath: () => dir }, configurable: true });
after(() => { api.globalFakeGatoTimer?.stop(); fs.rmSync(dir, { recursive: true, force: true }); });

const strip = ({ time, ...rest }) => rest;
const flush = () => new Promise(resolve => setImmediate(resolve));

function rig(t, name) {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const state = { temperature: 24, humidity: 50, fail: false };
  const device = { host: '192.0.2.10', devType: 0x520b, async sendData() {},
    async checkSensors() {
      if (state.fail) throw new Error('offline');
      const reading = { temperature: state.temperature };
      if (state.humidity !== undefined) reading.humidity = state.humidity;
      return reading;
    } };
  const warnings = [];
  const platform = { api, Service: hap.Service, Characteristic: hap.Characteristic,
    log: { debug() {}, info() {}, error() {}, warn: message => warnings.push(message) },
    updateAccessoryContext() {}, deviceManager: { getDevice: () => device } };
  const accessory = new hap.Accessory(name, hap.uuid.generate(name));
  accessory.context = { config: { name, type: 'heater-cooler', sensorPollInterval: 0, data: { cool: { on: 'on', off: 'off' } } } };
  const instance = createAccessoryInstance(platform, accessory);
  t.after(() => instance.dispose());
  const service = accessory.getService(hap.Service.HeaterCooler);
  const humidity = service.getCharacteristic(hap.Characteristic.CurrentRelativeHumidity);
  const temperature = service.getCharacteristic(hap.Characteristic.CurrentTemperature);
  const changes = [];
  humidity.on('change', event => changes.push(event.newValue));
  return {
    humidity, temperature, changes, warnings,
    entries: () => instance.historyService.history.filter(entry => typeof entry === 'object' && entry.temp !== undefined),
    async drain() { await flush(); api.globalFakeGatoTimer.executeCallbacks(); },
    // One poll followed by one fakegato aggregation tick; resolves to the poll's error, if any.
    async cycle(patch = {}) {
      Object.assign(state, patch); now += 60000;
      let error;
      try { await instance.poll(); } catch (caught) { error = caught; }
      api.globalFakeGatoTimer.executeCallbacks();
      return error;
    },
  };
}

test('fakegato default aggregation repeats the previous humidity (library behaviour)', () => {
  const FakeGato = require('fakegato-history')(api);
  const accessory = new hap.Accessory('Library default', hap.uuid.generate('library default'));
  const history = new FakeGato('room', accessory, {});
  const timer = api.globalFakeGatoTimer;
  const stamp = () => Math.round(Date.now() / 1000);
  history.addEntry({ time: stamp(), temp: 26, humidity: 60 }); timer.executeCallbacks();
  history.addEntry({ time: stamp(), temp: 27 }); timer.executeCallbacks();
  assert.deepEqual(strip(history.history.at(-1)), { temp: 27, humidity: 60 });
});

test('Eve history: a humidity outage records temperature only and a total outage records nothing', async t => {
  const r = rig(t, 'AC history');
  await r.drain();
  await r.cycle({ temperature: 24, humidity: 61 });
  assert.deepEqual(strip(r.entries().at(-1)), { temp: 24, humidity: 61 });
  await r.cycle({ temperature: 25, humidity: undefined });
  assert.deepEqual(strip(r.entries().at(-1)), { temp: 25 }, 'stale humidity must not be repeated');
  const before = r.entries().length;
  assert.ok(await r.cycle({ fail: true }));
  assert.equal(r.entries().length, before, 'no entry may be invented during a device-wide outage');
  await r.cycle({ fail: false, temperature: 26, humidity: 58 });
  assert.deepEqual(strip(r.entries().at(-1)), { temp: 26, humidity: 58 });
});

test('HAP: a failed humidity poll fails reads but is never pushed to subscribers', async t => {
  const r = rig(t, 'AC hap');
  await r.drain();
  await r.cycle({ humidity: 61 });
  assert.equal(r.humidity.value, 61);
  r.changes.length = 0;
  await r.cycle({ humidity: undefined });
  assert.equal(r.humidity.statusCode, -70402);
  assert.deepEqual(r.changes, [], 'HAP emits no change event for an error');
  assert.equal(r.humidity.value, 61, 'HAP keeps the last value');
  await assert.rejects(r.humidity.handleGetRequest(), 'a fresh read must fail');
  await r.cycle({ humidity: 58 });
  assert.equal(r.humidity.statusCode, 0);
  assert.deepEqual(r.changes, [58]);
});

test('a device-wide failure surfaces humidity as well as temperature', async t => {
  const r = rig(t, 'AC both');
  await r.drain();
  await r.cycle({ humidity: 61 });
  assert.ok(await r.cycle({ fail: true }));
  assert.equal(r.humidity.statusCode, -70402);
  assert.equal(r.temperature.statusCode, -70402);
  assert.ok(r.warnings.some(message => /humidity unavailable/.test(message)));
});

test('heater-cooler removes the stale HumiditySensor service and keeps live humidity', t => {
  const name = 'AC stale humidity';
  const accessory = new hap.Accessory(name, hap.uuid.generate(name));
  accessory.addService(hap.Service.HumiditySensor, name);
  accessory.context = { config: { name, type: 'heater-cooler', sensorPollInterval: 0, data: { cool: { on: 'on', off: 'off' } } } };
  const platform = { api, Service: hap.Service, Characteristic: hap.Characteristic,
    log: { debug() {}, info() {}, warn() {}, error() {} },
    updateAccessoryContext() {}, deviceManager: { getDevice: () => undefined } };
  const instance = createAccessoryInstance(platform, accessory);
  t.after(() => instance.dispose());
  assert.equal(accessory.getService(hap.Service.HumiditySensor), undefined);
  const service = accessory.getService(hap.Service.HeaterCooler);
  assert.equal(service.testCharacteristic(hap.Characteristic.CurrentRelativeHumidity), true);
});
