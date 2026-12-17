const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const schema = require('../../config.schema.json');
const fields = schema.schema.properties.accessories.items.properties;

function visible(field, type, index = 0) {
  const condition = fields[field].condition;
  if (!condition) return true;
  const accessories = [{ type: 'garage-door-opener' }, { type: 'fan' }];
  accessories[index] = { type };
  return new Function('model', 'arrayIndices', condition.functionBody)({ accessories }, [index]);
}

async function loadConfigEditor(config, commandEditorFactory, initialLatestLearnedCode = { code: '', capturedAt: 0 }, deviceRequest, updateConfig, diffEditorFactory = () => ({ setValues() {}, layout() {}, dispose() {} })) {
  const script = readFileSync(require.resolve('../../homebridge-ui/public/plugin-config.js'), 'utf8');
  const elements = new Map();
  let staged;
  let canSave = false;
  let latestLearnedCode = initialLatestLearnedCode;
  let refreshLearnedCode;
  let lastLearnRequestAt = 0;
  let stopLearnRequests = 0;
  let positionObserver;
  let nextTimerId = 0;
  const timers = new Map();

  function element() {
    const classes = new Set();
    return {
      dataset: {}, validity: {}, options: [], children: [], style: {}, classList: {
        toggle(name, force) {
          const enabled = force ?? !classes.has(name);
          if (enabled) classes.add(name);
          else classes.delete(name);
          return enabled;
        },
        add(name) { classes.add(name); },
        remove(name) { classes.delete(name); },
        contains(name) { return classes.has(name); }
      },
      add(option) { this.options.push(option); },
      replaceChildren(...children) { this.options.length = 0; this.children = children; },
      addEventListener(event, listener) {
        if (event === 'close') this.onclose = listener;
        else this[event] = listener;
      },
      setAttribute(name, value) { this[name] = value; },
      removeAttribute(name) { delete this[name]; },
      focus() {},
      remove() { this.removed = true; },
      showModal() { this.open = true; },
      close() { this.open = false; this.onclose?.(); },
      append(...children) {
        this.children ??= [];
        for (const child of children) {
          this.children.push(child);
          child.parentElement = this;
          if (child.id) elements.set(child.id, child);
        }
      },
      insertBefore(child) { this.append(child); },
      dispatchEvent(event) {
        if (this.name === 'host' && event.type === 'input') elements.get('accessory-settings').input({ target: this });
      },
    };
  }

  for (const id of [
    'platform-fields', 'accessory-tabs', 'add-accessory', 'settings-tab', 'data-tab', 'settings-panel', 'data-panel',
    'accessory-settings', 'accessory-fields', 'config-status', 'review-config-changes', 'config-changes',
    'close-config-changes', 'config-changes-status', 'config-changes-editor', 'config-changes-fallback',
    'config-changes-before', 'config-changes-after', 'command-data', 'command-editor',
    'command-wrap-lines', 'delete-accessory', 'cancel-accessory', 'accessory-confirmation',
    'accessory-confirmation-message', 'confirm-accessory-action', 'dismiss-accessory-action', 'field-disabled',
    'batch-capture-panel', 'single-accessory-data', 'learned-code-panel', 'learned-code-editor', 'learned-code', 'learned-code-status',
    'learn-code-count', 'learn-capture-until-finished', 'learn-batch-status', 'clear-learned-code', 'copy-learned-code', 'learn-ir-code', 'stop-learn-capture',
    'latest-learned-ir-code', 'latest-learned-ir-status', 'clear-latest-learned-ir-code',
    'copy-latest-learned-ir-code', 'learn-latest-ir-code', 'batch-capture-hint'
  ]) elements.set(id, element());
  elements.get('learn-code-count').value = '2';
  elements.get('config-changes-editor').hidden = true;
  elements.get('learned-code').value = '';
  elements.get('clear-learned-code').disabled = true;
  elements.get('copy-learned-code').disabled = true;
  elements.get('command-data').name = 'data';
  elements.get('command-data').dataset.kind = 'json';
  elements.get('field-disabled').name = 'disabled';
  elements.get('field-disabled').type = 'checkbox';

  await runInNewContext(script, {
    document: { getElementById: id => elements.get(id), createElement: element, documentElement: {} },
    window: { addEventListener() {} },
    Event: function Event(type) { this.type = type; },
    IntersectionObserver: class {
      constructor(callback) { this.callback = callback; positionObserver = this; }
      observe() {}
      unobserve() {}
      disconnect() { this.disconnected = true; }
    },
    createBroadlinkCommandEditor: commandEditorFactory,
    createBroadlinkDiffEditor: diffEditorFactory,
    setInterval(callback) { refreshLearnedCode = callback; return 1; },
    clearInterval() {},
    setTimeout(callback, delay) { const id = ++nextTimerId; timers.set(id, { callback, delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
    Option: function Option(text, value) { this.text = text; this.value = String(value); },
    homebridge: {
      getPluginConfig: async () => structuredClone(config),
      getPluginConfigSchema: async () => schema,
      request: async (path, payload) => {
        if (deviceRequest && ['/discovered-devices', '/scan-devices'].includes(path)) return deviceRequest(path, payload);
        if (path === '/start-learn-ir') {
          lastLearnRequestAt = Date.now();
          return { queued: true, requestedAt: lastLearnRequestAt };
        }
        if (path === '/stop-learn-ir') {
          stopLearnRequests++;
          return { queued: true };
        }
        return latestLearnedCode;
      },
      disableSaveButton: () => { canSave = false; },
      enableSaveButton: () => { canSave = true; },
      updatePluginConfig: async blocks => {
        if (updateConfig) await updateConfig(blocks);
        staged = structuredClone(blocks);
      }
    }
  });

  return {
    elements, get staged() { return staged; }, get canSave() { return canSave; }, refreshLearnedCode,
    setLatestLearnedCode(value) { latestLearnedCode = value; },
    get lastLearnRequestAt() { return lastLearnRequestAt; },
    get stopLearnRequests() { return stopLearnRequests; },
    setVisibleBounds(rect) { positionObserver.callback([{ isIntersecting: true, intersectionRect: rect }]); },
    get positionObserverDisconnected() { return positionObserver.disconnected; },
    runTimer(delay) {
      const entry = [...timers.entries()].find(([, timer]) => timer.delay === delay);
      if (!entry) throw new Error(`No timer scheduled for ${delay}ms`);
      timers.delete(entry[0]);
      entry[1].callback();
    }
  };
}

test('review shows staged JSON changes with sensitive values masked', async () => {
  let editorValues;
  const diffEditorFactory = (host, before, after) => {
    editorValues = [before, after];
    return {
      setValues(original, modified) { editorValues = [original, modified]; },
      layout() {},
      dispose() {}
    };
  };
  const harness = await loadConfigEditor([{
    platform: 'BroadlinkRM', hideLearnButton: true, hideScanFrequencyButton: true,
    accessories: [{
      name: 'Fan', type: 'fan', mqttPassword: 'old-password', mqttUsername: 'old-username',
      mqttURL: 'mqtt://old-user:old-password@example.test',
      custom: { accessToken: 'nested-secret' }
    }]
  }], undefined, undefined, undefined, undefined, diffEditorFactory);
  const { elements } = harness;
  const review = elements.get('review-config-changes');
  const panel = elements.get('config-changes');
  const before = elements.get('config-changes-before');
  const after = elements.get('config-changes-after');
  assert.equal(review.disabled, true);
  const form = elements.get('accessory-settings');
  const name = elements.get('field-name');
  name.value = 'Updated Fan';
  form.input({ target: name });
  await new Promise(setImmediate);
  assert.equal(review.disabled, false);
  review.click();
  await new Promise(setImmediate);
  assert.equal(panel.open, true);
  harness.setVisibleBounds({ x: 0, y: 600, width: 800, height: 500 });
  assert.equal(panel.style.top, '600px');
  assert.equal(panel.style.height, '500px');
  harness.runTimer(250);
  harness.setVisibleBounds({ x: 0, y: 700, width: 800, height: 400 });
  assert.equal(panel.style.top, '700px');
  assert.equal(panel.style.height, '400px');
  assert.equal(elements.get('config-changes-status').textContent, 'Changes are highlighted in the comparison.');
  assert.equal(elements.get('config-changes-editor').hidden, false);
  assert.equal(elements.get('config-changes-fallback').hidden, true);
  for (const [name, value] of [
    ['mqttPassword', 'new-password'],
    ['mqttUsername', 'new-username'],
    ['mqttURL', 'mqtt://new-user:new-password@example.test?token=query-secret']
  ]) {
    const control = elements.get('field-' + name);
    control.value = value;
    form.input({ target: control });
    await new Promise(setImmediate);
  }
  const original = JSON.parse(before.textContent)[0].accessories[0];
  const modified = JSON.parse(after.textContent)[0].accessories[0];
  assert.equal(original.name, 'Fan');
  assert.equal(modified.name, 'Updated Fan');
  assert.equal(original.mqttPassword, '[redacted]');
  assert.equal(modified.mqttPassword, '[redacted: changed]');
  assert.equal(original.mqttUsername, '[redacted]');
  assert.equal(modified.mqttUsername, '[redacted: changed]');
  assert.equal(original.mqttURL, '[redacted URL]');
  assert.equal(modified.mqttURL, '[redacted URL: changed]');
  assert.deepEqual(editorValues, [before.textContent, after.textContent]);
  assert.doesNotMatch(before.textContent + after.textContent, /old-password|new-password|old-user|new-user|query-secret|nested-secret/);
  const platformSetting = elements.get('platform-hideWelcomeMessage');
  platformSetting.checked = true;
  platformSetting.change();
  await new Promise(setImmediate);
  assert.equal(JSON.parse(after.textContent)[0].hideWelcomeMessage, true);
  elements.get('delete-accessory').click();
  elements.get('confirm-accessory-action').click();
  await new Promise(setImmediate);
  assert.equal(JSON.parse(after.textContent)[0].accessories, undefined);
  assert.doesNotMatch(before.textContent + after.textContent, /old-password|nested-secret/);
  elements.get('close-config-changes').click();
  assert.equal(panel.open, false);
  assert.equal(harness.positionObserverDisconnected, true);
  review.click();
  panel.keydown({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(panel.open, false);
});

test('review excludes edits until staging succeeds and reports reversions', async () => {
  let release;
  let fail = true;
  const { elements } = await loadConfigEditor([{
    platform: 'BroadlinkRM', hideLearnButton: true, hideScanFrequencyButton: true,
    accessories: [{ name: 'Fan', type: 'fan' }]
  }], undefined, undefined, undefined, () => {
    if (fail) throw new Error('staging failed');
    return new Promise(resolve => { release = resolve; });
  });
  const review = elements.get('review-config-changes');
  assert.equal(review.disabled, true);
  const name = elements.get('field-name');
  name.value = 'Updated Fan';
  elements.get('accessory-settings').input({ target: name });
  await new Promise(setImmediate);
  assert.equal(review.disabled, true);
  assert.match(elements.get('config-status').textContent, /Unable to apply changes/);
  fail = false;
  elements.get('accessory-settings').input({ target: name });
  await new Promise(setImmediate);
  assert.equal(review.disabled, true);
  release();
  await new Promise(setImmediate);
  assert.equal(review.disabled, false);
  review.click();
  assert.match(elements.get('config-changes-after').textContent, /Updated Fan/);
  fail = true;
  name.value = 'Not staged';
  elements.get('accessory-settings').input({ target: name });
  await new Promise(setImmediate);
  assert.doesNotMatch(elements.get('config-changes-after').textContent, /Not staged/);
  assert.match(elements.get('config-status').textContent, /Unable to apply changes/);
  fail = false;
  name.value = 'Fan';
  elements.get('accessory-settings').input({ target: name });
  await new Promise(setImmediate);
  release();
  await new Promise(setImmediate);
  assert.equal(review.disabled, true);
  assert.equal(elements.get('config-changes-status').textContent, 'No pending changes.');
});

test('review ignores object key order after an edit is reverted', async () => {
  const { elements } = await loadConfigEditor([{
    platform: 'BroadlinkRM', hideLearnButton: true, hideScanFrequencyButton: true,
    accessories: [{ host: '192.0.2.1', name: 'Fan', type: 'fan' }]
  }]);
  const host = elements.get('field-host');
  host.value = '';
  elements.get('accessory-settings').input({ target: host });
  await new Promise(setImmediate);
  assert.equal(elements.get('review-config-changes').disabled, false);
  host.value = '192.0.2.1';
  elements.get('accessory-settings').input({ target: host });
  await new Promise(setImmediate);
  assert.equal(elements.get('review-config-changes').disabled, true);
});

test('review includes automatically staged default accessories', async () => {
  const { elements } = await loadConfigEditor([{ platform: 'BroadlinkRM' }]);
  assert.equal(elements.get('review-config-changes').disabled, false);
  elements.get('review-config-changes').click();
  assert.match(elements.get('config-changes-after').textContent, /"type": "learn-code"/);
});

test('review reports an unavailable diff editor and shows masked JSON', async () => {
  const { elements } = await loadConfigEditor([{
    platform: 'BroadlinkRM', hideLearnButton: true, hideScanFrequencyButton: true,
    accessories: [{ name: 'Fan', type: 'fan', mqttPassword: 'secret-value' }]
  }], undefined, undefined, undefined, undefined, null);
  const name = elements.get('field-name');
  name.value = 'Updated Fan';
  elements.get('accessory-settings').input({ target: name });
  await new Promise(setImmediate);
  elements.get('review-config-changes').click();
  await new Promise(setImmediate);
  assert.equal(elements.get('config-changes-editor').hidden, true);
  assert.equal(elements.get('config-changes-fallback').hidden, false);
  assert.match(elements.get('config-changes-status').textContent, /Highlighted diff unavailable/);
  assert.match(elements.get('config-changes-before').textContent, /\[redacted\]/);
  assert.doesNotMatch(elements.get('config-changes-before').textContent, /secret-value/);
});

test('device picker confirms host changes and stages the selected MAC or IP', async () => {
  const cache = { runtimeSeen: Date.now(), devices: [
    { name: 'RM4 Pro', mac: '01:02:03:04:05:06', host: '192.0.2.10', lastSeen: Date.now() }
  ] };
  const harness = await loadConfigEditor([{
    platform: 'BroadlinkRM', name: 'Living room', hideLearnButton: true, hideScanFrequencyButton: true,
    accessories: [{ name: 'Fan', type: 'fan', host: '192.0.2.5' }]
  }], undefined, undefined, async () => cache);
  await new Promise(setImmediate);
  const { elements } = harness;
  const select = elements.get('discovered-device');
  const field = elements.get('discovered-device-field');
  const format = elements.get('discovered-device-format');
  assert.equal(field.hidden, false);
  assert.equal(field.children[0].textContent, 'Discovered Broadlink device');
  assert.equal(field.parentElement, elements.get('field-host').parentElement.parentElement);
  assert.equal(select.parentElement, format.parentElement);
  assert.equal(format.value, 'mac');
  const buttons = field.children.find(item => item.children?.some(child => child.textContent === 'Use selected device'));
  assert.equal(buttons.children.some(child => child.textContent === 'Scan for devices'), false);
  const apply = buttons.children.find(item => item.textContent === 'Use selected device');
  select.value = cache.devices[0].mac;
  select.change();
  apply.click();
  assert.match(elements.get('accessory-confirmation-message').textContent, /HomeKit identity/);
  assert.equal(elements.get('field-host').value, '192.0.2.5');
  elements.get('confirm-accessory-action').click();
  await new Promise(setImmediate);
  assert.equal(harness.staged[0].accessories[0].host, '01:02:03:04:05:06');
  format.value = 'host';
  format.change();
  apply.click();
  elements.get('confirm-accessory-action').click();
  await new Promise(setImmediate);
  assert.equal(harness.staged[0].accessories[0].host, '192.0.2.10');
});

test('device picker options match the selected address type and preserve the selected device', async () => {
  const devices = [
    { name: 'RM4 Mini', mac: '01:02:03:04:05:06', host: '192.0.2.10', lastSeen: Date.now() },
    { name: 'RM4 Pro', mac: '01:02:03:04:05:07', host: '192.0.2.11', lastSeen: Date.now() }
  ];
  const harness = await loadConfigEditor([{
    platform: 'BroadlinkRM', hideLearnButton: true, hideScanFrequencyButton: true,
    accessories: [{ name: 'Fan', type: 'fan' }]
  }], undefined, undefined, async () => ({ devices, runtimeSeen: Date.now() }));
  await new Promise(setImmediate);
  const select = harness.elements.get('discovered-device');
  const field = harness.elements.get('discovered-device-field');
  const format = harness.elements.get('discovered-device-format');
  const details = harness.elements.get('discovered-device-details');
  assert.equal(field.children[0].textContent, 'Discovered Broadlink devices');
  assert.equal(select.options[0].text, 'Devices');
  assert.equal(select.options[0].value, '');
  const buttons = field.children.find(item => item.children?.some(child => child.textContent === 'Use selected device'));
  const apply = buttons.children[0];
  assert.equal(details.textContent, 'Select a discovered device');
  assert.equal(field.children.indexOf(details), field.children.indexOf(select.parentElement) + 1);
  for (const [index, device] of devices.entries()) {
    assert.equal(select.options[index + 1].text, device.mac);
  }
  assert.equal(apply.disabled, true);
  format.value = 'host';
  format.change();
  assert.equal(select.value, '');
  assert.equal(select.options[0].text, 'Devices');
  assert.equal(apply.disabled, true);
  for (const [index, device] of devices.entries()) {
    assert.equal(select.options[index + 1].text, device.host);
  }
  select.value = devices[1].mac;
  select.change();
  assert.equal(details.textContent, `RM4 Pro — last seen ${new Date(devices[1].lastSeen).toLocaleString()}`);
  format.value = 'mac';
  format.change();
  assert.equal(select.value, devices[1].mac);
  assert.equal(apply.disabled, false);
  assert.equal(select.options[2].text, devices[1].mac);
  assert.match(details.textContent, /^RM4 Pro — last seen /);
  format.value = 'host';
  format.change();
  assert.equal(select.value, devices[1].mac);
  assert.equal(select.options[2].text, devices[1].host);
  select.value = devices[0].mac;
  select.change();
  assert.equal(details.textContent, `RM4 Mini — last seen ${new Date(devices[0].lastSeen).toLocaleString()}`);
  select.value = '';
  select.change();
  assert.equal(details.textContent, 'Select a discovered device');
  assert.equal(apply.disabled, true);
  select.value = devices[1].mac;
  select.change();
  apply.click();
  harness.elements.get('confirm-accessory-action').click();
  await new Promise(setImmediate);
  assert.equal(harness.staged[0].accessories[0].host, devices[1].host);
});

test('device picker stays hidden for an empty cache or ambiguous platform scopes', async () => {
  let requests = 0;
  const block = { platform: 'BroadlinkRM', name: 'Same', disableDiscovery: true, hideLearnButton: true,
    hideScanFrequencyButton: true, accessories: [{ name: 'Fan', type: 'fan' }] };
  const harness = await loadConfigEditor([block], undefined, undefined, async () => {
    requests++; return { devices: [], runtimeSeen: Date.now(), discoveryDisabled: true };
  });
  await new Promise(setImmediate);
  assert.equal(harness.elements.get('discovered-device-field').hidden, true);
  assert.equal(harness.elements.get('discovered-device').children[0].text, 'Devices');
  const ambiguous = await loadConfigEditor([block, { ...block, accessories: [] }], undefined, undefined, async () => { requests++; });
  await new Promise(setImmediate);
  assert.equal(ambiguous.elements.get('discovered-device-field').hidden, true);
  assert.match(ambiguous.elements.get('discovered-device-error').textContent, /unique/);
  assert.equal(requests, 1);
});

test('switching platform blocks updates picker visibility for each cache', async () => {
  const harness = await loadConfigEditor([
    { platform: 'BroadlinkRM', name: 'Room 1', hideLearnButton: true, hideScanFrequencyButton: true,
      accessories: [{ name: 'Fan', type: 'fan' }] },
    { platform: 'BroadlinkRM', name: 'Room 2', accessories: [{ name: 'Light', type: 'light' }] },
    { platform: 'BroadlinkRM', name: 'Room 3', accessories: [{ name: 'Switch', type: 'switch' }] }
  ], undefined, undefined, async (path, payload) => ({
    devices: payload.scope.endsWith(':Room 1')
      ? [
        { name: 'RM', host: '192.0.2.10', mac: '01:02:03:04:05:06', lastSeen: Date.now() },
        { name: 'RM2', host: '192.0.2.11', mac: '01:02:03:04:05:07', lastSeen: Date.now() }
      ]
      : payload.scope.endsWith(':Room 2')
        ? [{ name: 'RM', host: '192.0.2.10', mac: '01:02:03:04:05:06', lastSeen: Date.now() }]
        : [], runtimeSeen: Date.now()
  }));
  await new Promise(setImmediate);
  const { elements } = harness;
  const field = elements.get('discovered-device-field');
  assert.equal(field.hidden, false);
  assert.equal(field.children[0].textContent, 'Discovered Broadlink devices');
  elements.get('accessory-tab-1').click();
  await new Promise(setImmediate);
  assert.equal(field.hidden, false);
  assert.equal(field.children[0].textContent, 'Discovered Broadlink device');
  elements.get('accessory-tab-2').click();
  await new Promise(setImmediate);
  assert.equal(field.hidden, true);
  elements.get('accessory-tab-0').click();
  await new Promise(setImmediate);
  assert.equal(field.hidden, false);
});

test('device picker reports cache errors and preserves manual entry', async () => {
  const harness = await loadConfigEditor([{
    platform: 'BroadlinkRM', hideLearnButton: true, hideScanFrequencyButton: true,
    accessories: [{ name: 'Fan', type: 'fan' }]
  }], undefined, undefined, async () => { throw new Error('Bridge is unavailable'); });
  await new Promise(setImmediate);
  const { elements } = harness;
  assert.equal(elements.get('discovered-device-field').hidden, true);
  assert.match(elements.get('discovered-device-error').textContent, /Bridge is unavailable/);
  const host = elements.get('field-host');
  host.value = '192.0.2.42';
  elements.get('accessory-settings').input({ target: host });
  await new Promise(setImmediate);
  assert.equal(harness.staged[0].accessories[0].host, '192.0.2.42');
});

test('learned-code field starts empty and clears on accessory changes', async () => {
  const harness = await loadConfigEditor([{
    platform: 'BroadlinkRM',
    hideLearnButton: true,
    hideScanFrequencyButton: true,
    accessories: [
      { name: 'Switch', type: 'switch' },
      { name: 'Other Switch', type: 'switch' },
      { name: 'Learn', type: 'learn-code' }
    ]
  }], undefined, { code: 'OLD_CODE', capturedAt: Date.now() - 1000 });
  const { elements } = harness;
  const learnedCode = elements.get('latest-learned-ir-code');
  const copyButton = elements.get('copy-latest-learned-ir-code');

  await new Promise(setImmediate);
  assert.equal(learnedCode.value, '');
  assert.equal(copyButton.disabled, true);

  await new Promise(resolve => setTimeout(resolve, 5));
  harness.setLatestLearnedCode({ code: 'NEW_CODE', capturedAt: Date.now() });
  harness.refreshLearnedCode();
  await new Promise(setImmediate);
  assert.equal(learnedCode.value, 'NEW_CODE');
  assert.equal(copyButton.disabled, false);

  elements.get('accessory-tab-1').click();
  assert.equal(learnedCode.value, '');
  assert.equal(copyButton.disabled, true);
  await new Promise(setImmediate);
  assert.equal(learnedCode.value, '');
});

test('clear button removes the learned code and does not restore it on refresh', async () => {
  const harness = await loadConfigEditor([{
    platform: 'BroadlinkRM',
    accessories: [
      { name: 'Switch', type: 'switch' },
      { name: 'Learn', type: 'learn-code' }
    ]
  }]);
  const { elements } = harness;
  const learnedCode = elements.get('latest-learned-ir-code');
  const clearButton = elements.get('clear-latest-learned-ir-code');
  const copyButton = elements.get('copy-latest-learned-ir-code');

  // Ensure the capture timestamp is strictly newer than the editor's initial
  // cutoff even on Windows runners with coarse wall-clock resolution.
  await new Promise(resolve => setTimeout(resolve, 25));
  harness.setLatestLearnedCode({ code: 'CAPTURED_HEX', capturedAt: Date.now() });
  harness.refreshLearnedCode();
  await new Promise(setImmediate);
  assert.equal(learnedCode.value, 'CAPTURED_HEX');
  assert.equal(clearButton.disabled, false);
  assert.equal(copyButton.disabled, false);

  await clearButton.click();
  assert.equal(learnedCode.value, '');
  assert.equal(clearButton.disabled, true);
  assert.equal(copyButton.disabled, true);

  harness.refreshLearnedCode();
  await new Promise(setImmediate);
  assert.equal(learnedCode.value, '');
  assert.equal(copyButton.disabled, true);
});

test('regular accessories retain the single-code Learn control', async () => {
  const harness = await loadConfigEditor([{
    platform: 'BroadlinkRM',
    accessories: [
      { name: 'Switch', type: 'switch' },
      { name: 'Learn', type: 'learn-code' }
    ]
  }]);
  const { elements } = harness;
  const learn = elements.get('learn-latest-ir-code');
  const latestCode = elements.get('latest-learned-ir-code');
  assert.equal(learn.disabled, false);
  assert.equal(elements.get('learned-code-panel').hidden, false);
  assert.equal(elements.get('batch-capture-panel').hidden, true);

  await learn.click();
  assert.ok(harness.lastLearnRequestAt > 0);
  harness.setLatestLearnedCode({ code: '', capturedAt: 0, status: 'ready', statusAt: harness.lastLearnRequestAt });
  await harness.refreshLearnedCode();
  await new Promise(setImmediate);
  assert.match(elements.get('latest-learned-ir-status').textContent, /Press a button/);

  await new Promise(resolve => setTimeout(resolve, 5));
  harness.setLatestLearnedCode({
    code: 'SINGLE_HEX', capturedAt: Date.now(), status: 'ready', statusAt: harness.lastLearnRequestAt
  });
  await harness.refreshLearnedCode();
  await new Promise(setImmediate);
  assert.equal(latestCode.value, 'SINGLE_HEX');
  assert.equal(elements.get('copy-latest-learned-ir-code').disabled, false);
});

test('batch capture shows readiness and captured codes throughout the sequence', async () => {
  const harness = await loadConfigEditor([{
    platform: 'BroadlinkRM',
    accessories: [
      { name: 'Switch', type: 'switch' },
      { name: 'Learn', type: 'learn-code' }
    ]
  }]);
  const { elements } = harness;
  elements.get('accessory-tab-1').click();
  elements.get('data-tab').click();
  const count = elements.get('learn-code-count');
  const start = elements.get('learn-ir-code');
  const learnedCode = elements.get('learned-code');
  count.value = '3';

  await start.click();
  assert.ok(harness.lastLearnRequestAt > 0, elements.get('learned-code-status').textContent);
  assert.equal(elements.get('learn-batch-status').dataset.state, 'started');
  assert.match(elements.get('learn-batch-status').textContent, /Preparing · code 1 of 3/);
  assert.equal(learnedCode.hidden, false);
  assert.equal(learnedCode.value, '');
  assert.equal(elements.get('stop-learn-capture').hidden, false);
  assert.equal(start.textContent, 'Capturing…');
  assert.equal(start.classList.contains('learn-capture-active'), true);

  harness.setLatestLearnedCode({ code: '', capturedAt: 0, status: 'ready', statusAt: harness.lastLearnRequestAt });
  await harness.refreshLearnedCode();
  await new Promise(setImmediate);
  assert.equal(elements.get('learn-batch-status').dataset.state, 'ready');
  assert.match(elements.get('learn-batch-status').textContent, /Press remote · code 1 of 3/);

  for (let index = 0; index < 3; index++) {
    await new Promise(resolve => setTimeout(resolve, 5));
    const capturedAt = Date.now();
    harness.setLatestLearnedCode({
      code: `260${index + 1}`,
      capturedAt,
      status: 'ready',
      statusAt: harness.lastLearnRequestAt
    });
    await harness.refreshLearnedCode();
    await new Promise(setImmediate);
    assert.equal(learnedCode.value, Array.from({ length: index + 1 }, (_, codeIndex) => `260${codeIndex + 1}`).join('\n'));
    assert.equal(elements.get('learn-batch-status').textContent,
      index === 2 ? 'Batch complete' : `Captured ${index + 1} · preparing next`);

    if (index < 2) {
      harness.runTimer(650);
      await new Promise(setImmediate);
      harness.setLatestLearnedCode({
        code: `260${index + 1}`,
        capturedAt,
        status: 'ready',
        statusAt: harness.lastLearnRequestAt
      });
      await harness.refreshLearnedCode();
      await new Promise(setImmediate);
      assert.equal(elements.get('learn-batch-status').dataset.state, 'ready');
    }
  }

  assert.equal(elements.get('stop-learn-capture').hidden, true);
  assert.equal(start.classList.contains('learn-capture-active'), false);
  assert.equal(learnedCode.hidden, false);
  assert.equal(learnedCode.value, '2601\n2602\n2603');
  assert.equal(elements.get('copy-learned-code').disabled, false);
  assert.equal(elements.get('learn-batch-status').textContent, 'Batch complete');

  elements.get('settings-tab').click();
  elements.get('data-tab').click();
  assert.equal(learnedCode.value, '2601\n2602\n2603');
  elements.get('accessory-tab-0').click();
  elements.get('accessory-tab-1').click();
  assert.equal(learnedCode.value, '2601\n2602\n2603');
  await elements.get('clear-learned-code').click();
  await new Promise(setImmediate);
  assert.equal(learnedCode.value, '');
  assert.equal(learnedCode.hidden, false);
  assert.equal(elements.get('learned-code-editor').hidden, true);
  assert.equal(elements.get('clear-learned-code').disabled, true);
  assert.equal(elements.get('copy-learned-code').disabled, true);
});

test('IR learning times out after 30 seconds without a code and queues runtime cancellation', async () => {
  const harness = await loadConfigEditor([{
    platform: 'BroadlinkRM',
    accessories: [
      { name: 'Switch', type: 'switch' },
      { name: 'Learn', type: 'learn-code' }
    ]
  }]);
  const { elements } = harness;
  elements.get('accessory-tab-1').click();
  elements.get('data-tab').click();
  const start = elements.get('learn-ir-code');
  elements.get('learn-code-count').value = '2';

  await start.click();
  harness.setLatestLearnedCode({ code: '', capturedAt: 0, status: 'ready', statusAt: harness.lastLearnRequestAt });
  await harness.refreshLearnedCode();
  await new Promise(setImmediate);
  assert.equal(elements.get('learn-batch-status').dataset.state, 'ready');

  await new Promise(resolve => setTimeout(resolve, 5));
  const capturedAt = Date.now();
  harness.setLatestLearnedCode({
    code: '2601', capturedAt, status: 'ready', statusAt: harness.lastLearnRequestAt
  });
  await harness.refreshLearnedCode();
  await new Promise(setImmediate);
  assert.equal(elements.get('learned-code').value, '2601');

  harness.runTimer(650);
  await new Promise(setImmediate);
  harness.setLatestLearnedCode({ code: '', capturedAt: 0, status: 'ready', statusAt: harness.lastLearnRequestAt });
  await harness.refreshLearnedCode();
  await new Promise(setImmediate);
  assert.equal(elements.get('learn-batch-status').dataset.state, 'ready');

  harness.runTimer(30_000);
  await new Promise(setImmediate);
  assert.equal(harness.stopLearnRequests, 1);
  assert.equal(start.disabled, false);
  assert.equal(elements.get('learned-code').hidden, false);
  assert.equal(elements.get('learned-code').value, '2601');
  assert.equal(elements.get('learn-batch-status').textContent, 'Batch stopped');
  assert.match(elements.get('learned-code-status').textContent, /No code received for 30 seconds/);

  await start.click();
  assert.equal(elements.get('learned-code').value, '');
  assert.match(elements.get('learned-code-status').textContent, /Waiting for the RM to prepare code 1 of 2/);
  await elements.get('stop-learn-capture').click();
});

test('batch capture can be stopped immediately while keeping captured codes', async () => {
  const harness = await loadConfigEditor([{
    platform: 'BroadlinkRM',
    accessories: [{ name: 'Learn', type: 'learn-code' }]
  }]);
  const { elements } = harness;
  elements.get('data-tab').click();
  const start = elements.get('learn-ir-code');
  const stop = elements.get('stop-learn-capture');
  elements.get('learn-code-count').value = '3';

  await start.click();
  assert.equal(elements.get('learned-code').hidden, false);
  harness.setLatestLearnedCode({ code: '', capturedAt: 0, status: 'ready', statusAt: harness.lastLearnRequestAt });
  await harness.refreshLearnedCode();
  await new Promise(setImmediate);
  await new Promise(resolve => setTimeout(resolve, 5));
  const capturedAt = Date.now();
  harness.setLatestLearnedCode({
    code: '2601', capturedAt, status: 'ready', statusAt: harness.lastLearnRequestAt
  });
  await harness.refreshLearnedCode();
  await new Promise(setImmediate);
  assert.equal(elements.get('learned-code').value, '2601');

  harness.runTimer(650);
  await new Promise(setImmediate);
  assert.equal(stop.hidden, false);
  await stop.click();

  assert.equal(harness.stopLearnRequests, 1);
  assert.equal(stop.hidden, true);
  assert.equal(start.disabled, false);
  assert.equal(elements.get('learned-code').hidden, false);
  assert.equal(elements.get('learned-code').value, '2601');
  assert.equal(elements.get('learn-batch-status').textContent, 'Batch stopped');
  assert.match(elements.get('learned-code-status').textContent, /Stopped after 1 of 3/);
});

test('captured codes use the themed read-only Monaco editor with numbered unwrapped lines', async () => {
  let learnedEditorOptions;
  const harness = await loadConfigEditor([{
    platform: 'BroadlinkRM',
    accessories: [{ name: 'Learn', type: 'learn-code' }]
  }], (host, value, darkMode, options) => {
    if (options?.ariaLabel === 'Captured IR hex codes') learnedEditorOptions = options;
    let currentValue = value;
    return {
      getValue: () => currentValue,
      setValue: nextValue => { currentValue = nextValue; },
      updateOptions() {},
      onDidChangeModelContent() {},
      layout() {}
    };
  });
  const { elements } = harness;
  elements.get('data-tab').click();
  const start = elements.get('learn-ir-code');
  elements.get('learn-code-count').value = '2';
  await start.click();

  for (let index = 0; index < 2; index++) {
    harness.setLatestLearnedCode({ code: '', capturedAt: 0, status: 'ready', statusAt: harness.lastLearnRequestAt });
    await harness.refreshLearnedCode();
    await new Promise(setImmediate);
    await new Promise(resolve => setTimeout(resolve, 5));
    const capturedAt = Date.now();
    harness.setLatestLearnedCode({
      code: `260${index + 1}`, capturedAt, status: 'ready', statusAt: harness.lastLearnRequestAt
    });
    await harness.refreshLearnedCode();
    await new Promise(setImmediate);
    if (index === 0) {
      harness.runTimer(650);
      await new Promise(setImmediate);
    }
  }

  assert.deepEqual(JSON.parse(JSON.stringify(learnedEditorOptions)), {
    language: 'plaintext', readOnly: true, wordWrap: 'off', lineNumbers: 'on', ariaLabel: 'Captured IR hex codes'
  });
  assert.equal(elements.get('learned-code-editor').hidden, false);
  assert.equal(elements.get('learned-code').hidden, true);

  await start.click();
  assert.equal(elements.get('learned-code').value, '');
  assert.equal(elements.get('learned-code-editor').hidden, false);
  assert.equal(elements.get('stop-learn-capture').hidden, false);
  await elements.get('stop-learn-capture').click();
});

test('batch capture defaults to two codes and rejects a count of one', async () => {
  const harness = await loadConfigEditor([{
    platform: 'BroadlinkRM',
    accessories: [{ name: 'Learn', type: 'learn-code' }]
  }]);
  harness.elements.get('data-tab').click();
  const count = harness.elements.get('learn-code-count');
  const start = harness.elements.get('learn-ir-code');
  assert.equal(count.value, '2');

  count.value = '1';
  await start.click();
  assert.equal(harness.lastLearnRequestAt, 0);
  assert.equal(count['aria-invalid'], 'true');
  assert.equal(start.disabled, true);
  assert.match(harness.elements.get('learned-code-status').textContent, /from 2 to 20/);

  count.value = '2';
  count.input();
  assert.equal(count['aria-invalid'], undefined);
  assert.equal(start.disabled, false);
});

test('continuous capture keeps codes visible and STOP ends the batch early', async () => {
  const harness = await loadConfigEditor([{
    platform: 'BroadlinkRM',
    accessories: [{ name: 'Learn', type: 'learn-code' }]
  }]);
  const { elements } = harness;
  elements.get('data-tab').click();
  const count = elements.get('learn-code-count');
  const untilFinished = elements.get('learn-capture-until-finished');
  const start = elements.get('learn-ir-code');
  const stop = elements.get('stop-learn-capture');

  untilFinished.checked = true;
  untilFinished.change();
  assert.equal(count.disabled, true);
  assert.equal(start.disabled, false);
  await start.click();
  assert.equal(elements.get('learned-code').hidden, false);
  assert.equal(stop.hidden, false);

  harness.setLatestLearnedCode({ code: '', capturedAt: 0, status: 'ready', statusAt: harness.lastLearnRequestAt });
  await harness.refreshLearnedCode();
  await new Promise(setImmediate);
  assert.equal(elements.get('learn-batch-status').dataset.state, 'ready');
  assert.match(elements.get('learn-batch-status').textContent, /Press remote · code 1/);

  await new Promise(resolve => setTimeout(resolve, 5));
  const capturedAt = Date.now();
  harness.setLatestLearnedCode({
    code: '2601', capturedAt, status: 'ready', statusAt: harness.lastLearnRequestAt
  });
  await harness.refreshLearnedCode();
  await new Promise(setImmediate);
  assert.equal(elements.get('learned-code').value, '2601');
  await stop.click();
  assert.equal(harness.stopLearnRequests, 1);
  assert.equal(elements.get('learned-code').value, '2601');
  assert.equal(elements.get('learned-code').hidden, false);
  assert.equal(elements.get('learn-batch-status').textContent, 'Batch stopped');
  assert.match(elements.get('learned-code-status').textContent, /Stopped after 1 codes/);
  assert.equal(stop.hidden, true);
});

test('Learn Code shows Batch Capture while RF learning tools keep the data tab hidden', async () => {
  const harness = await loadConfigEditor([{
    platform: 'BroadlinkRM',
    hideLearnButton: true,
    hideScanFrequencyButton: true,
    accessories: [
      { name: 'Switch', type: 'switch' },
      { name: 'Learn Code Main', type: 'learn-ir' },
      { name: 'Scan Frequency', type: 'learn-code', scanFrequency: true },
      { name: 'Learn RF', type: 'learn-rf' }
    ]
  }]);
  const { elements } = harness;
  const dataTab = elements.get('data-tab');
  const settingsPanel = elements.get('settings-panel');
  const dataPanel = elements.get('data-panel');
  const batchCaptureHint = elements.get('batch-capture-hint');
  assert.equal(batchCaptureHint.children[0].textContent, 'For multiple codes, open the ');
  assert.equal(batchCaptureHint.children[1].textContent, 'Learn Code Main');
  assert.equal(batchCaptureHint.children[1].className, 'fw-semibold');
  assert.equal(batchCaptureHint.children[2].textContent, ' accessory and use its Batch Capture tab.');

  dataTab.click();
  elements.get('accessory-tab-1').click();
  assert.equal(dataTab.hidden, false);
  assert.equal(dataTab.textContent, 'Batch Capture');
  assert.equal(settingsPanel.hidden, false);
  assert.equal(dataPanel.hidden, true);

  for (const index of [2, 3]) {
    elements.get('accessory-tab-' + index).click();
    assert.equal(dataTab.hidden, true);
    assert.equal(settingsPanel.hidden, false);
    assert.equal(dataPanel.hidden, true);
  }

  elements.get('accessory-tab-0').click();
  assert.equal(dataTab.hidden, false);
  assert.equal(dataTab.textContent, 'Command Data');
});

test('accessory sections are remembered independently for the current config session', async () => {
  const config = [{
    platform: 'BroadlinkRM', hideLearnButton: true, hideScanFrequencyButton: true,
    accessories: [
      { name: 'Switch', type: 'switch' },
      { name: 'Learn Code Main', type: 'learn-code' },
      { name: 'Learn Code 2', type: 'learn-ir' }
    ]
  }];
  const { elements } = await loadConfigEditor(config);
  const settings = elements.get('settings-tab');
  const data = elements.get('data-tab');
  const assertSection = (tab, label) => {
    assert.equal(tab['aria-selected'], 'true');
    assert.equal(elements.get('settings-panel').hidden, tab !== settings);
    assert.equal(elements.get('data-panel').hidden, tab !== data);
    if (label) assert.equal(data.textContent, label);
  };

  assertSection(settings);
  data.click();
  assertSection(data, 'Command Data');
  elements.get('accessory-tab-1').click();
  assertSection(settings, 'Batch Capture');
  data.click();
  elements.get('accessory-tab-2').click();
  assertSection(settings, 'Batch Capture');
  elements.get('accessory-tab-0').click();
  assertSection(data, 'Command Data');
  elements.get('accessory-tab-1').click();
  assertSection(data, 'Batch Capture');
  elements.get('accessory-tab-0').click();
  elements.get('delete-accessory').click();
  elements.get('confirm-accessory-action').click();
  assertSection(data, 'Batch Capture');
  settings.click();
  elements.get('accessory-tab-2').click();
  assertSection(settings);
  elements.get('accessory-tab-1').click();
  assertSection(settings);

  const reopened = await loadConfigEditor(config);
  assert.equal(reopened.elements.get('settings-tab')['aria-selected'], 'true');
  reopened.elements.get('accessory-tab-1').click();
  assert.equal(reopened.elements.get('settings-tab')['aria-selected'], 'true');
});

test('an unavailable accessory section falls back to Settings', async () => {
  const { elements } = await loadConfigEditor([{
    platform: 'BroadlinkRM', hideLearnButton: true, hideScanFrequencyButton: true,
    accessories: [{ name: 'Learn Code Main', type: 'learn-code' }, { name: 'Switch', type: 'switch' }]
  }]);
  elements.get('data-tab').click();
  const type = elements.get('field-type');
  type.value = 'learn-rf';
  elements.get('accessory-settings').input({ target: type });
  assert.equal(elements.get('data-tab').hidden, true);
  assert.equal(elements.get('settings-tab')['aria-selected'], 'true');
  assert.equal(elements.get('data-panel').hidden, true);
  elements.get('accessory-tab-1').click();
  elements.get('accessory-tab-0').click();
  assert.equal(elements.get('settings-tab')['aria-selected'], 'true');
});

test('Plugin Config initially opens Learn Code accessories on Settings', async () => {
  const harness = await loadConfigEditor([{
    platform: 'BroadlinkRM',
    accessories: [{ name: 'Learn Code Main', type: 'learn-code' }]
  }]);
  const { elements } = harness;
  assert.equal(elements.get('settings-panel').hidden, false);
  assert.equal(elements.get('data-panel').hidden, true);
  assert.equal(elements.get('settings-tab')['aria-selected'], 'true');
  assert.equal(elements.get('data-tab').textContent, 'Batch Capture');

  elements.get('data-tab').click();
  await new Promise(setImmediate);
  assert.equal(elements.get('learned-code').hidden, false);
  assert.equal(elements.get('learned-code').value, '');
  assert.equal(elements.get('clear-learned-code').disabled, true);
  assert.equal(elements.get('copy-learned-code').disabled, true);
});

test('editing any Learn Code setting keeps the Settings tab selected', async () => {
  const harness = await loadConfigEditor([{
    platform: 'BroadlinkRM',
    accessories: [{ name: 'Learn Code Main', type: 'learn-code', host: '192.168.1.100' }]
  }]);
  const { elements } = harness;
  const form = elements.get('accessory-settings');
  for (const [name, value] of [['name', 'Learn Code Updated'], ['type', 'learn-code'], ['host', '192.168.1.101']]) {
    const control = elements.get('field-' + name);
    control.value = value;
    form.input({ target: control });
    assert.equal(elements.get('settings-tab')['aria-selected'], 'true', `after editing ${name}`);
    assert.equal(elements.get('settings-panel').hidden, false, `after editing ${name}`);
    assert.equal(elements.get('data-panel').hidden, true, `after editing ${name}`);
  }

  const disabled = elements.get('field-disabled');
  disabled.checked = true;
  form.input({ target: disabled });
  assert.equal(elements.get('settings-tab')['aria-selected'], 'true', 'after editing disabled');
  assert.equal(elements.get('settings-panel').hidden, false, 'after editing disabled');
  assert.equal(elements.get('data-panel').hidden, true, 'after editing disabled');
});

test('Plugin Config exposes and stages platform visibility and rediscovery settings', async () => {
  const samplePlatform = require('../../config-sample.json').platforms[0];
  assert.equal(samplePlatform.disableDiscovery, false);
  assert.equal(samplePlatform.rediscoveryInterval, 60);
  const config = [{
    platform: 'BroadlinkRM', name: 'BroadlinkRM',
    hideScanFrequencyButton: false, hideWelcomeMessage: false,
    disableDiscovery: false, rediscoveryInterval: 60,
    accessories: [
      { name: 'Existing Switch', type: 'switch', data: { on: '2600' } },
      { name: 'Learn', type: 'learn-code' }
    ]
  }];
  const harness = await loadConfigEditor(config);
  const { elements } = harness;
  const platformFields = elements.get('platform-fields');
  assert.equal(platformFields.children.length, 4);
  assert.equal(platformFields.children[0].children[0].children[1].textContent, 'Disable UDP Auto-Discovery');
  assert.equal(platformFields.children[1].children[0].textContent, 'Rediscovery interval (minutes)');
  assert.equal(elements.get('platform-hideScanFrequencyButton').checked, false);
  assert.equal(elements.get('platform-hideWelcomeMessage').checked, false);
  assert.equal(elements.get('platform-disableDiscovery').checked, false);
  assert.equal(elements.get('platform-disableDiscovery').parentElement.className,
    'form-check d-flex align-items-center gap-2 ps-0');
  assert.equal(elements.get('platform-disableDiscovery').parentElement.children[1].textContent, 'Disable UDP Auto-Discovery');
  assert.equal(elements.get('platform-rediscoveryInterval').value, '60');

  const edits = [
    ['hideScanFrequencyButton', true],
    ['hideWelcomeMessage', true],
    ['disableDiscovery', true],
    ['rediscoveryInterval', '0']
  ];
  for (const [name, value] of edits) {
    const input = elements.get('platform-' + name);
    if (name === 'rediscoveryInterval') input.value = value;
    else input.checked = value;
    input.change();
    await new Promise(setImmediate);
  }
  const expected = structuredClone(config);
  expected[0].hideScanFrequencyButton = true;
  expected[0].hideWelcomeMessage = true;
  expected[0].disableDiscovery = true;
  expected[0].rediscoveryInterval = 0;
  assert.deepEqual(harness.staged, expected);
  assert.equal(harness.canSave, true);
});

test('command editor shows type-specific JSON examples and links to the sample config', async () => {
  const commandEditor = {
    options: {},
    updateOptions(options) { Object.assign(this.options, options); },
    onDidChangeModelContent(listener) { this.onContentChange = listener; },
    onDidFocusEditorWidget(listener) { this.onFocus = listener; },
    setValue(value) { this.value = value; },
    getValue() { return this.value; }
  };
  const harness = await loadConfigEditor([{
    platform: 'BroadlinkRM',
    hideLearnButton: true,
    hideScanFrequencyButton: true,
    accessories: [
      { name: 'AC', type: 'airconditioner' },
      { name: 'Heater Cooler', type: 'heater-cooler' },
      { name: 'Switch', type: 'switch' }
    ]
  }], () => commandEditor);
  const { elements } = harness;
  const commandData = elements.get('command-data');
  const fanControls = elements.get('settings-panel').children
    .find(fieldset => fieldset.children[0].textContent === 'Fan controls');
  const fanNote = fanControls.children[1];

  assert.equal(commandData.value, '');
  assert.match(commandData.placeholder, /"fanSpeedCodes"/);
  assert.equal(fanNote.hidden, false);
  assert.match(fanNote.textContent, /define fanSpeedCodes in the Command Data JSON editor/);
  assert.match(fanNote.textContent, /codes for each mode, temperature, and fan speed/);
  assert.doesNotMatch(fanNote.textContent, /optional/);

  elements.get('accessory-tab-1').click();
  assert.match(commandData.placeholder, /"rotationSpeed50"/);
  assert.doesNotMatch(commandData.placeholder, /"fanSpeedCodes"/);
  assert.equal(fanNote.hidden, false);
  assert.match(fanNote.textContent, /define rotationSpeedXX codes inside data/);

  elements.get('accessory-tab-2').click();
  assert.match(commandData.placeholder, /"on": "YOUR_ON_HEX"/);
  assert.doesNotMatch(commandData.placeholder, /"fanSpeedCodes"/);
  assert.equal(fanNote.hidden, true);

  const page = readFileSync(require.resolve('../../homebridge-ui/public/index.html'), 'utf8');
  assert.match(page, /href="https:\/\/github\.com\/mrclmrvn\/homebridge-broadlink-rm\/blob\/master\/config-sample\.json"/);

  elements.get('data-tab').click();
  await new Promise(setImmediate);
  assert.equal(commandEditor.options.readOnly, true);
  assert.match(commandEditor.value, /"on": "YOUR_ON_HEX"/);
  elements.get('accessory-tab-0').click();
  assert.match(commandEditor.value, /"fanSpeedCodes"/);
  elements.get('accessory-tab-1').click();
  assert.match(commandEditor.value, /"rotationSpeed50"/);
  elements.get('accessory-tab-2').click();
  assert.match(commandEditor.value, /"on": "YOUR_ON_HEX"/);
  commandEditor.onFocus();
  assert.equal(commandEditor.value, '');
  assert.equal(commandEditor.options.readOnly, false);
  commandEditor.value = '{"on":"YOUR_ON_HEX"}';
  commandEditor.onContentChange();
  assert.equal(commandEditor.options.readOnly, false);
});

test('configuration hides unrelated settings for each accessory type', () => {
  const cases = [
    ['fan', ['speedSteps', 'speedCycle', 'enableAutoOff', 'pingIPAddress'], ['minTemperature', 'temperatureFilePath', 'closedSensor', 'lockSensor', 'defaultBrightness']],
    ['heater-cooler', ['minTemperature', 'temperatureUnits', 'heatingThresholdTemperature', 'mqttTopic'], ['closedSensor', 'lockSensor', 'speedCycle', 'coolOnly', 'humidifierThreshold']],
    ['air-conditioner', ['coolOnly', 'defaultCoolTemperature', 'autoCoolTemperature', 'humidityFilePath', 'fanSpeedCodes', 'defaultRotationSpeed', 'fanStepSize'], ['closedSensor', 'jamSensor', 'temperatureUnits', 'speedCycle']],
    ['garage-door-opener', ['closedSensor', 'openSensor', 'obstructionSensor', 'jamSensor', 'autoCloseDelay'], ['lockSensor', 'minTemperature', 'speedSteps', 'mqttTopic']],
    ['lock', ['lockSensor', 'jamSensor', 'autoLockDelay'], ['closedSensor', 'obstructionSensor', 'openDuration', 'minTemperature']],
    ['window-covering', ['totalDurationOpen', 'initialPosition', 'allowResend'], ['closedSensor', 'lockDuration', 'speedSteps']],
    ['light', ['defaultBrightness', 'onDelay', 'stateless', 'exclusives'], ['minTemperature', 'speedCycle', 'closedSensor']],
    ['air-purifier', ['speedSteps', 'speedCycle', 'showLockPhysicalControls'], ['minTemperature', 'closedSensor', 'humidifierThreshold']],
    ['humidifier-dehumidifier', ['humidifierThreshold', 'dehumidifierThreshold', 'humidityFilePath', 'batteryAlerts'], ['minTemperature', 'temperatureAdjustment', 'closedSensor']],
    ['temperature-sensor', ['temperatureFilePath', 'humidityFilePath', 'temperatureAdjustment', 'mqttTopic'], ['data', 'speedSteps', 'closedSensor']],
    ['humidity-sensor', ['humidityFilePath', 'humidityAdjustment', 'humidityUpdateFrequency'], ['temperatureAdjustment', 'w1DeviceID', 'minTemperature']],
    ['switch', ['virtual', 'stateless', 'onDuration', 'sendCount'], ['minTemperature', 'closedSensor', 'speedSteps']],
    ['tv', ['data', 'pingIPAddress', 'enableAutoOff'], ['virtual', 'speedSteps', 'temperatureFilePath']],
    ['learn-code', ['name', 'type', 'host', 'disabled'], ['data', 'persistState', 'minTemperature', 'closedSensor']],
  ];
  for (const [type, shown, hidden] of cases) {
    for (const index of [0, 1]) {
      for (const key of shown) assert.equal(visible(key, type, index), true, `${type}: show ${key} in tab ${index}`);
      for (const key of hidden) assert.equal(visible(key, type, index), false, `${type}: hide ${key} in tab ${index}`);
    }
  }
});

test('legacy accessory aliases have the same visible fields', () => {
  for (const [type, alias] of [
    ['air-conditioner', 'airconditioner'], ['fan', 'fanv1'], ['tv', 'television'],
    ['window-covering', 'window'], ['temperature-sensor', 'temperaturesensor'],
    ['humidity-sensor', 'humiditysensor'], ['learn-code', 'learn-ir'], ['learn-code', 'learn-rf'],
  ]) {
    for (const key of Object.keys(fields)) assert.equal(visible(key, alias), visible(key, type), `${alias}: ${key}`);
  }
  assert.equal(visible('speedSteps', 'FAN'), true);
});

test('visibility conditions tolerate an incomplete form and do not mutate saved values', () => {
  const model = { accessories: [{ type: 'fan', minTemperature: 16, closedSensor: { filePath: '/tmp/closed' } }] };
  const before = structuredClone(model);
  for (const field of Object.values(fields)) {
    if (!field.condition) continue;
    const evaluate = new Function('model', 'arrayIndices', field.condition.functionBody);
    evaluate(model, [0]);
    for (const incomplete of [{}, { accessories: [] }, { accessories: [{}] }]) {
      assert.equal(evaluate(incomplete, [0]), false);
    }
  }
  assert.deepEqual(model, before);
});

test('confirmation panel stays hidden until an accessory action requests it', () => {
  const markup = readFileSync(require.resolve('../../homebridge-ui/public/index.html'), 'utf8');
  const panel = markup.match(/<div id="accessory-confirmation"[^>]*>/)?.[0];
  assert.ok(panel);
  assert.match(panel, /\shidden(?:\s|>)/);
  assert.doesNotMatch(panel, /\bd-flex\b/);
  assert.match(markup, /#accessory-confirmation:not\(\[hidden\]\)\s*\{\s*display:\s*flex;/);
  assert.match(markup, /Confirming only updates the pending configuration\. Click Save at the bottom of this modal to apply it\./);
});

test('Plugin Config stages accessory edits without dropping command maps or other settings', async () => {
  assert.equal(schema.customUi, true);
  assert.ok(require('../../package.json').files.includes('homebridge-ui/public'));
  const script = readFileSync(require.resolve('../../homebridge-ui/public/plugin-config.js'), 'utf8');
  const elements = new Map();

  function element() {
    return {
      dataset: {}, validity: {}, options: [], children: [], style: {}, classList: { toggle() {} },
      add(option) { this.options.push(option); },
      replaceChildren(...children) { this.options.length = 0; this.children = children; },
      addEventListener(event, listener) { this[event] = listener; },
      setAttribute(name, value) { this[name] = value; },
      removeAttribute(name) { delete this[name]; },
      append(...children) {
        for (const child of children) {
          child.parentElement = this;
          if (child.id) elements.set(child.id, child);
        }
      },
      insertBefore(child) {
        this.append(child);
      }
    };
  }

  for (const id of ['platform-fields', 'accessory-tabs', 'add-accessory', 'settings-tab', 'data-tab', 'settings-panel', 'data-panel', 'accessory-settings', 'accessory-fields', 'config-status', 'review-config-changes', 'config-changes', 'close-config-changes', 'config-changes-status', 'config-changes-editor', 'config-changes-fallback', 'config-changes-before', 'config-changes-after', 'command-data', 'command-wrap-lines', 'delete-accessory', 'cancel-accessory', 'accessory-confirmation', 'accessory-confirmation-message', 'confirm-accessory-action', 'dismiss-accessory-action', 'field-disabled', 'batch-capture-panel', 'single-accessory-data', 'learned-code-panel', 'learned-code-editor', 'learned-code', 'learned-code-status', 'learn-code-count', 'learn-capture-until-finished', 'learn-batch-status', 'clear-learned-code', 'copy-learned-code', 'learn-ir-code', 'stop-learn-capture', 'latest-learned-ir-code', 'latest-learned-ir-status', 'clear-latest-learned-ir-code', 'copy-latest-learned-ir-code', 'learn-latest-ir-code', 'batch-capture-hint']) {
    elements.set(id, element());
  }
  const data = elements.get('command-data');
  data.name = 'data';
  data.dataset.kind = 'json';
  const original = [{
    platform: 'BroadlinkRM',
    hideWelcomeMessage: true,
    hideLearnButton: true,
    hideScanFrequencyButton: true,
    accessories: [
      { name: 'AC', type: 'air-conditioner', defaultCoolTemperature: 24, data: {
        temperature16: { 'pseudo-mode': 'cool', data: '2600' },
        temperature17: ['2601', { data: '2602', sendCount: 2 }]
      }, fanSpeedCodes: { cool: { 16: { 20: 'fan20', 100: 'fan100' } } } },
      { name: 'Fan', type: 'fan', data: { fanSpeed33: '2603' } },
      { name: 'Switch', type: 'SWITCH', data: '2604' }
    ]
  }];
  const disabled = elements.get('field-disabled');
  disabled.name = 'disabled';
  disabled.type = 'checkbox';
  let staged;
  let canSave = false;
  await runInNewContext(script, {
    document: { getElementById: id => elements.get(id), createElement: element },
    window: { addEventListener() {} },
    setInterval() { return 1; },
    clearInterval() {},
    setTimeout() { return 1; },
    clearTimeout() {},
    Option: function Option(text, value) { this.text = text; this.value = String(value); },
    homebridge: {
      getPluginConfig: async () => structuredClone(original),
      getPluginConfigSchema: async () => schema,
      disableSaveButton: () => { canSave = false; },
      enableSaveButton: () => { canSave = true; },
      updatePluginConfig: async blocks => { staged = structuredClone(blocks); }
    }
  });

  const form = elements.get('accessory-settings');
  const temperature = elements.get('field-defaultCoolTemperature');
  const type = elements.get('field-type');
  assert.equal(type.value, 'air-conditioner');
  assert.deepEqual(type.options.slice(1).map(({ text, value }) => [text, value]),
    fields.type.oneOf.map(({ title, enum: [value] }) => [title, value]));
  assert.equal(data.value, JSON.stringify({
    data: original[0].accessories[0].data,
    fanSpeedCodes: original[0].accessories[0].fanSpeedCodes
  }, null, 2));
  assert.equal(elements.get('field-fanSpeedCodes'), undefined);
  assert.equal(elements.get('field-defaultRotationSpeed').parentElement.hidden, false);
  assert.equal(elements.get('field-fanStepSize').parentElement.hidden, false);
  assert.equal(elements.get('field-speedSteps').parentElement.hidden, true);
  assert.equal(elements.get('field-autoCoolTemperature').parentElement.hidden, false);
  assert.equal(elements.get('field-autoCoolTemperature').value, '');
  const temperatureGroup = temperature.parentElement.parentElement.parentElement;
  const mqttGroup = elements.get('field-mqttURL').parentElement.parentElement.parentElement;
  assert.equal(temperatureGroup.hidden, false);
  assert.equal(mqttGroup.hidden, false);
  temperature.value = '25';
  temperature.valueAsNumber = 25;
  form.input({ target: temperature });
  await new Promise(setImmediate);
  assert.equal(canSave, true);
  const edited = structuredClone(original);
  edited[0].accessories[0].defaultCoolTemperature = 25;
  assert.deepEqual(staged, edited);

  elements.get('data-tab').click();
  assert.equal(elements.get('settings-panel').hidden, true);
  assert.equal(elements.get('data-panel').hidden, false);
  assert.equal(data.value, JSON.stringify({
    data: original[0].accessories[0].data,
    fanSpeedCodes: original[0].accessories[0].fanSpeedCodes
  }, null, 2));
  data.value = '{';
  form.input({ target: data });
  assert.equal(canSave, false);
  assert.deepEqual(staged, edited);
  elements.get('accessory-tab-1').click();
  assert.equal(elements.get('accessory-tab-0')['aria-selected'], 'true');
  assert.equal(data.value, '{');

  edited[0].accessories[0].data.temperature16.data = '2605';
  edited[0].accessories[0].fanSpeedCodes.cool[16][20] = 'fan20-updated';
  data.value = JSON.stringify({
    data: edited[0].accessories[0].data,
    fanSpeedCodes: edited[0].accessories[0].fanSpeedCodes
  });
  form.input({ target: data });
  await new Promise(setImmediate);
  assert.equal(canSave, true);
  assert.deepEqual(staged, edited);

  elements.get('accessory-tab-1').click();
  assert.equal(elements.get('accessory-tab-1')['aria-selected'], 'true');
  assert.equal(elements.get('settings-panel').hidden, false);
  assert.equal(temperature.parentElement.hidden, true);
  assert.equal(temperatureGroup.hidden, true);
  assert.equal(mqttGroup.hidden, true);
  const speedSteps = elements.get('field-speedSteps');
  assert.equal(speedSteps.parentElement.hidden, false);
  assert.equal(speedSteps.value, '');
  speedSteps.value = '3';
  speedSteps.valueAsNumber = 3;
  form.input({ target: speedSteps });
  await new Promise(setImmediate);
  edited[0].accessories[1].speedSteps = 3;
  assert.deepEqual(staged, edited);
  assert.equal(data.value, JSON.stringify(original[0].accessories[1].data, null, 2));
  assert.equal(disabled.checked, false);
  disabled.checked = true;
  form.input({ target: disabled });
  await new Promise(setImmediate);
  edited[0].accessories[1].disabled = true;
  assert.deepEqual(staged, edited);

  elements.get('accessory-tab-0').click();
  assert.equal(disabled.checked, false);
  elements.get('accessory-tab-1').click();
  assert.equal(disabled.checked, true);
  disabled.checked = false;
  form.input({ target: disabled });
  await new Promise(setImmediate);
  edited[0].accessories[1].disabled = false;
  assert.deepEqual(staged, edited);

  elements.get('accessory-tab-2').click();
  assert.equal(type.value, 'SWITCH');
  assert.equal(type.options.at(-1).value, 'SWITCH');
  type.value = 'outlet';
  form.input({ target: type });
  await new Promise(setImmediate);
  edited[0].accessories[2].type = 'outlet';
  assert.deepEqual(staged, edited);

  type.value = 'garage-door-opener';
  form.input({ target: type });
  await new Promise(setImmediate);
  edited[0].accessories[2].type = 'garage-door-opener';
  const closedSensor = elements.get('field-closedSensor');
  assert.equal(closedSensor.parentElement.hidden, false);
  assert.equal(closedSensor.value, '');
  closedSensor.value = '[]';
  form.input({ target: closedSensor });
  assert.equal(canSave, false);
  assert.deepEqual(staged, edited);
  closedSensor.value = '{"filePath":"/tmp/closed"}';
  form.input({ target: closedSensor });
  await new Promise(setImmediate);
  edited[0].accessories[2].closedSensor = { filePath: '/tmp/closed' };
  assert.equal(canSave, true);
  assert.deepEqual(staged, edited);
});

test('Cancel asks before discarding edited new accessories and immediately removes untouched drafts', async () => {
  const config = [{
    platform: 'BroadlinkRM', hideLearnButton: true, hideScanFrequencyButton: true,
    accessories: [{ name: 'Existing', type: 'switch' }]
  }];
  const harness = await loadConfigEditor(config);
  const { elements } = harness;
  const confirmation = elements.get('accessory-confirmation');

  elements.get('add-accessory').click();
  const untouchedTab = elements.get('accessory-tab-1');
  assert.equal(elements.get('cancel-accessory').hidden, false);
  elements.get('cancel-accessory').click();
  assert.equal(confirmation.hidden, true);
  assert.equal(untouchedTab.removed, true);
  await new Promise(setImmediate);
  assert.deepEqual(harness.staged, config);

  elements.get('add-accessory').click();
  const editedTab = elements.get('accessory-tab-1');
  const name = elements.get('field-name');
  name.value = 'Draft';
  elements.get('accessory-settings').input({ target: name });
  await new Promise(setImmediate);
  elements.get('cancel-accessory').click();
  assert.equal(confirmation.hidden, false);
  assert.match(elements.get('accessory-confirmation-message').textContent, /Discard your edits/);
  elements.get('dismiss-accessory-action').click();
  assert.equal(confirmation.hidden, true);
  assert.equal(editedTab.removed, undefined);
  assert.equal(harness.staged[0].accessories[1].name, 'Draft');

  elements.get('cancel-accessory').click();
  elements.get('confirm-accessory-action').click();
  await new Promise(setImmediate);
  assert.equal(editedTab.removed, true);
  assert.deepEqual(harness.staged, config);
});

test('Delete asks for confirmation before removing an existing accessory', async () => {
  const config = [{
    platform: 'BroadlinkRM', hideLearnButton: true, hideScanFrequencyButton: true,
    accessories: [{ name: 'Example Switch', type: 'switch' }]
  }];
  const harness = await loadConfigEditor(config);
  const { elements } = harness;
  const tab = elements.get('accessory-tab-0');
  const confirmation = elements.get('accessory-confirmation');

  assert.equal(elements.get('delete-accessory').hidden, false);
  elements.get('delete-accessory').click();
  assert.equal(confirmation.hidden, false);
  assert.match(elements.get('accessory-confirmation-message').textContent, /Example Switch/);
  elements.get('dismiss-accessory-action').click();
  assert.equal(confirmation.hidden, true);
  assert.equal(tab.removed, undefined);
  assert.equal(harness.staged, undefined);

  elements.get('delete-accessory').click();
  elements.get('confirm-accessory-action').click();
  await new Promise(setImmediate);
  assert.equal(tab.removed, true);
  assert.deepEqual(harness.staged, [{
    platform: 'BroadlinkRM', hideLearnButton: true, hideScanFrequencyButton: true
  }]);
  assert.equal(elements.get('accessory-settings').hidden, true);
});
