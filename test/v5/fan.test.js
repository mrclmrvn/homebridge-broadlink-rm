const { test } = require('node:test');
const assert = require('node:assert/strict');
const { FanAccessory } = require('../../dist/accessories/fan');

function setup(config = {}, savedState) {
  const controls = new Map();
  const service = {
    setCharacteristic() { return this; },
    getCharacteristic(key) {
      if (!controls.has(key)) controls.set(key, {
        onGet(fn) { this.get = fn; return this; },
        onSet(fn) { this.set = fn; return this; },
        setProps(props) { this.props = props; return this; },
      });
      return controls.get(key);
    },
    updateCharacteristic(key, value) { this.getCharacteristic(key).value = value; },
    testCharacteristic(key) { return controls.has(key); },
    removeCharacteristic(characteristic) {
      for (const [key, value] of controls) if (value === characteristic) controls.delete(key);
    },
  };
  const sent = [];
  const device = { host: 'test', macAddress: 'test', async sendData(code) { sent.push(code); } };
  const Characteristic = Object.fromEntries(['Manufacturer', 'Model', 'SerialNumber', 'FirmwareRevision', 'Active', 'RotationSpeed', 'RotationDirection', 'SwingMode'].map(key => [key, key]));
  Characteristic.RotationDirection = { CLOCKWISE: 0 };
  Characteristic.SwingMode = { SWING_ENABLED: 1 };
  const platform = { updateAccessoryContext() {},
    Service: { AccessoryInformation: 'info', Fanv2: 'fan' }, Characteristic,
    log: { debug() {}, warn() {}, error() {} },
    deviceManager: { getDevice: () => device },
  };
  const accessory = { UUID: 'test', context: { broadlinkRMState: savedState, config: { type: 'fan', data: {
    on: 'on', off: 'off', fanSpeed33: 'low', fanSpeed66: 'medium', fanSpeed99: 'high',
    clockwise: 'cw', counterClockwise: 'ccw', swingToggle: 'swing',
  }, ...config } }, getService: () => service };
  new FanAccessory(platform, accessory);
  return { controls, sent, device, C: Characteristic, context: accessory.context };
}

test('three-speed fan selects nearest configured speed and switches off at zero', async () => {
  const { controls, sent } = setup({ speedSteps: 3 });
  const speed = controls.get('RotationSpeed');
  assert.equal(speed.props.minStep, 33);
  await speed.set(70);
  assert.deepEqual(sent, ['on', 'medium']);
  assert.equal(speed.get(), 66);
  await speed.set(65);
  assert.equal(sent.length, 2);
  await speed.set(100);
  await speed.set(0);
  assert.deepEqual(sent, ['on', 'medium', 'high', 'off']);
  assert.equal(speed.get(), 0);
  assert.equal(controls.get('Active').get(), 0);
});

test('failed power or speed transmission does not commit the failed state', async () => {
  const { controls, device } = setup();
  device.sendData = async () => { throw new Error('offline'); };
  await assert.rejects(controls.get('Active').set(1), /offline/);
  assert.equal(controls.get('Active').get(), 0);
  device.sendData = async code => { if (code === 'medium') throw new Error('timeout'); };
  await assert.rejects(controls.get('RotationSpeed').set(66), /timeout/);
  assert.equal(controls.get('RotationSpeed').get(), 0);
  assert.equal(controls.get('Active').get(), 1);
});

test('direction and swing preserve legacy code names and suppress duplicate toggles', async () => {
  const { controls, sent, C } = setup();
  await controls.get(C.RotationDirection).set(1);
  await controls.get(C.RotationDirection).set(0);
  await controls.get(C.SwingMode).set(1);
  await controls.get(C.SwingMode).set(1);
  await controls.get(C.SwingMode).set(0);
  assert.deepEqual(sent, ['ccw', 'cw', 'swing', 'swing']);
});

test('optional controls can be hidden and invalid speed configurations fail clearly', async () => {
  const { controls, C } = setup({ hideSwingMode: true, showRotationDirection: false, data: {} });
  assert.equal(controls.has(C.SwingMode), false);
  assert.equal(controls.has(C.RotationDirection), false);
  await assert.rejects(controls.get('RotationSpeed').set(50), /No fanSpeedXX/);
  await assert.rejects(controls.get('RotationSpeed').set(NaN), /between 0 and 100/);
});

const directionalConfig = {
  defaultFanSpeed: 50,
  data: { off: 'off' },
  fanSpeedByDirection: {
    clockwise: { fanSpeed50: 'cw50', fanSpeed100: 'cw100' },
    counterClockwise: { fanSpeed40: 'ccw40', fanSpeed100: { data: 'ccw100' } },
  },
};

test('direction-aware fan starts and changes speed and direction with combined codes', async () => {
  const { controls, sent, C } = setup(directionalConfig);
  const speed = controls.get('RotationSpeed');
  const direction = controls.get(C.RotationDirection);
  const active = controls.get('Active');
  await direction.set(1);
  assert.deepEqual(sent, []);
  await active.set(1);
  assert.equal(speed.get(), 40);
  await direction.set(0);
  assert.equal(speed.get(), 50);
  await speed.set(51);
  await speed.set(0);
  await speed.set(100);
  assert.deepEqual(sent, ['ccw40', 'cw50', 'off', 'cw100']);
  assert.equal(active.get(), 1);
});

test('direction-aware fan retains both settings after a failed combined send', async () => {
  const { controls, device, C } = setup(directionalConfig);
  const speed = controls.get('RotationSpeed');
  const direction = controls.get(C.RotationDirection);
  await speed.set(50);
  device.sendData = async () => { throw new Error('offline'); };
  await assert.rejects(direction.set(1), /offline/);
  assert.equal(direction.get(), 0);
  assert.equal(speed.get(), 50);
});

test('direction-aware fan requires valid code maps for both directions', () => {
  assert.throws(() => setup({ fanSpeedByDirection: { clockwise: {} } }), /requires at least one speed code/);
  assert.throws(() => setup({ ...directionalConfig, fanSpeedByDirection: {
    ...directionalConfig.fanSpeedByDirection, counterClockwise: { fanSpeed0: 'ccw' },
  } }), /fanSpeed1 through fanSpeed100/);
});

test('direction-aware fan restores its last speed and direction without sending on startup', async () => {
  const first = setup(directionalConfig);
  await first.controls.get(first.C.RotationDirection).set(1);
  await first.controls.get('RotationSpeed').set(100);
  assert.deepEqual(first.sent, ['ccw100']);

  const restarted = setup(directionalConfig, first.context.broadlinkRMState);
  assert.deepEqual(restarted.sent, []);
  assert.equal(restarted.controls.get(restarted.C.RotationDirection).get(), 1);
  assert.equal(restarted.controls.get('RotationSpeed').get(), 100);
  await restarted.controls.get('RotationSpeed').set(40);
  assert.deepEqual(restarted.sent, ['ccw40']);
});

test('a hidden fan speed control stays hidden during power, direction, and swing changes', async () => {
  const { controls, sent, C } = setup({ ...directionalConfig, hideRotationSpeed: true,
    data: { off: 'off', swingToggle: 'swing' } });
  assert.equal(controls.has('RotationSpeed'), false);
  await controls.get('Active').set(1);
  await controls.get(C.RotationDirection).set(1);
  await controls.get(C.SwingMode).set(1);
  await controls.get('Active').set(0);
  assert.deepEqual(sent, ['cw50', 'ccw40', 'swing', 'off']);
  assert.equal(controls.has('RotationSpeed'), false);
});

test('hidden fan speed does not reappear when applying cycle defaults', async () => {
  const { controls, sent } = setup({ hideRotationSpeed: true, speedCycle: true, speedSteps: 3,
    alwaysResetToDefaults: true, defaultFanSpeed: 66, data: { on: 'on', off: 'off', fanSpeed: 'cycle' } });
  await controls.get('Active').set(1);
  assert.deepEqual(sent, ['on', 'cycle']);
  assert.equal(controls.has('RotationSpeed'), false);
});

test('a cycle fan reports its reset speed while off and still accepts speed changes', async () => {
  const { controls, sent } = setup({ speedCycle: true, speedSteps: 3, speedCycleInterval: 0,
    alwaysResetToDefaults: true, defaultSpeedStep: 1, defaultFanSpeed: 33,
    data: { on: 'on', off: 'off', fanSpeed: 'cycle' } });
  const power = controls.get('Active');
  const speed = controls.get('RotationSpeed');

  assert.equal(power.get(), 0);
  assert.equal(speed.get(), 33);
  assert.equal(speed.value, 33);
  assert.deepEqual(sent, []);

  await power.set(1);
  await speed.set(99);
  assert.equal(speed.get(), 99);

  await power.set(0);
  assert.equal(power.get(), 0);
  assert.equal(speed.get(), 33);
  assert.equal(speed.value, 33);
  assert.deepEqual(sent, ['on', 'cycle', 'cycle', 'off']);

  await power.set(1);
  await speed.set(33);
  assert.equal(power.get(), 1);
  assert.deepEqual(sent, ['on', 'cycle', 'cycle', 'off', 'on']);
});
