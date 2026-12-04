const { test } = require('node:test');
const assert = require('node:assert/strict');
const pluginVersion = require('../../package.json').version;
const { BroadlinkRMPlatform } = require('../../dist/platform');
const { createHomebridgeAPI } = require('./helpers/homebridgeRuntime');

function createPlatform(t, hideWelcomeMessage) {
  const messages = [];
  const api = createHomebridgeAPI();
  const log = {
    debug() {},
    info(message) { messages.push(message); },
    warn() {},
    error() {},
  };
  new BroadlinkRMPlatform(log, { platform: 'BroadlinkRM', hideWelcomeMessage }, api);
  t.after(() => api.emit('shutdown'));
  return messages;
}

test('the startup welcome banner is shown when hideWelcomeMessage is false or unset', t => {
  for (const setting of [false, undefined]) {
    const messages = createPlatform(t, setting);
    assert.ok(messages.some(message => message.includes(`Welcome to version ${pluginVersion}`)));
    assert.ok(messages.some(message => message.includes('github.com/mrclmrvn/homebridge-broadlink-rm/blob/master/CHANGELOG.md')));
    assert.ok(messages.includes('** If you find this plugin useful, you can buy me a drink on PayPal to support its continued development: https://paypal.me/mrclmrvn'));
  }
});

test('hideWelcomeMessage keeps only the startup version log', t => {
  const messages = createPlatform(t, true);
  assert.ok(messages.some(message => message.includes(`Running Homebridge Broadlink RM Plugin version ${pluginVersion}`)));
  assert.ok(!messages.some(message => message.includes('Welcome to version')));
});
