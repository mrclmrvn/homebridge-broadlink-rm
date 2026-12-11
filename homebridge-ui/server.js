const { createHash } = require('node:crypto');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { queueLearnIrRequest, queueStopLearnIrRequest } = require('../dist/helpers/learnedCode');

import('@homebridge/plugin-ui-utils').then(({ HomebridgePluginUiServer }) => {
  class UiServer extends HomebridgePluginUiServer {
    constructor() {
      super();
      this.onRequest('/latest-learned-ir-code', this.latestLearnedIrCode.bind(this));
      this.onRequest('/start-learn-ir', this.startLearnIr.bind(this));
      this.onRequest('/stop-learn-ir', this.stopLearnIr.bind(this));
      this.ready();
    }

    async startLearnIr(payload = {}) {
      if (typeof payload.scope !== 'string' || payload.scope.length > 512
        || typeof payload.name !== 'string' || typeof payload.host !== 'string') {
        throw new Error('Invalid IR learning request');
      }
      const requestedAt = queueLearnIrRequest(this.homebridgeStoragePath, payload.scope, payload.name, payload.host || undefined);
      return { queued: true, requestedAt };
    }

    async stopLearnIr(payload = {}) {
      if (typeof payload.scope !== 'string' || payload.scope.length > 512
        || typeof payload.name !== 'string' || typeof payload.host !== 'string') {
        throw new Error('Invalid IR learning stop request');
      }
      queueStopLearnIrRequest(this.homebridgeStoragePath, payload.scope, payload.name, payload.host || undefined);
      return { queued: true };
    }

    async latestLearnedIrCode(payload = {}) {
      if (typeof payload.scope !== 'string' || payload.scope.length > 512) return { code: '' };
      const scopeHash = createHash('sha256').update(payload.scope).digest('hex');
      let latest = { code: '' };
      try {
        const contents = await readFile(join(this.homebridgeStoragePath,
          'broadlink-rm-state', `latest-learned-ir-code-${scopeHash}.json`), 'utf8');
        const value = JSON.parse(contents);
        if (typeof value.code === 'string') latest = { code: value.code, capturedAt: value.capturedAt };
      } catch (error) {
        if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
      }
      try {
        const contents = await readFile(join(this.homebridgeStoragePath,
          'broadlink-rm-state', `learn-ir-status-${scopeHash}.json`), 'utf8');
        const value = JSON.parse(contents);
        if (['ready', 'failed'].includes(value.status) && Number.isFinite(value.statusAt)) {
          latest = { ...latest, status: value.status, statusAt: value.statusAt };
        }
      } catch (error) {
        if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
      }
      return latest;
    }
  }

  new UiServer();
}).catch(error => {
  process.stderr.write(`Unable to start Broadlink RM config UI server: ${error.message}\n`);
  process.exitCode = 1;
});
