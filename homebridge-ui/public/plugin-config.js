(async () => {
  const accessoryTabs = document.getElementById('accessory-tabs');
  const sectionTabs = ['settings-tab', 'data-tab'].map(id => document.getElementById(id));
  const sections = ['settings-panel', 'data-panel'].map(id => document.getElementById(id));
  const form = document.getElementById('accessory-settings');
  const deleteAccessoryButton = document.getElementById('delete-accessory');
  const cancelAccessoryButton = document.getElementById('cancel-accessory');
  const accessoryConfirmation = document.getElementById('accessory-confirmation');
  const accessoryConfirmationMessage = document.getElementById('accessory-confirmation-message');
  const confirmAccessoryAction = document.getElementById('confirm-accessory-action');
  const dismissAccessoryAction = document.getElementById('dismiss-accessory-action');
  const status = document.getElementById('config-status');
  const commandData = document.getElementById('command-data');
  const commandEditorHost = document.getElementById('command-editor');
  const commandDataPlaceholder = document.getElementById('command-data-placeholder');
  const commandWrapLines = document.getElementById('command-wrap-lines');
  const batchCapturePanel = document.getElementById('batch-capture-panel');
  const singleAccessoryData = document.getElementById('single-accessory-data');
  const learnedCodePanel = document.getElementById('learned-code-panel');
  const latestLearnedCode = document.getElementById('latest-learned-ir-code');
  const latestLearnedCodeStatus = document.getElementById('latest-learned-ir-status');
  const batchCaptureHint = document.getElementById('batch-capture-hint');
  const clearLatestLearnedCodeButton = document.getElementById('clear-latest-learned-ir-code');
  const copyLatestLearnedCodeButton = document.getElementById('copy-latest-learned-ir-code');
  const learnLatestIrCode = document.getElementById('learn-latest-ir-code');
  const learnedCode = document.getElementById('learned-code');
  const learnedCodeEditorHost = document.getElementById('learned-code-editor');
  const learnedCodeStatus = document.getElementById('learned-code-status');
  const learnCodeCount = document.getElementById('learn-code-count');
  const learnProgress = document.getElementById('learn-capture-progress');
  const learnBatchStatus = document.getElementById('learn-batch-status');
  const clearLearnedCodeButton = document.getElementById('clear-learned-code');
  const copyLearnedCode = document.getElementById('copy-learned-code');
  const learnIrCode = document.getElementById('learn-ir-code');
  const cancelLearnCapture = document.getElementById('cancel-learn-capture');
  const instructions = 'Use JSON Config for platform settings or editing options outside the accessory schema.';
  const addAccessoryTab = document.getElementById('add-accessory');
  const controls = new Map([
    ['data', commandData],
    ['disabled', document.getElementById('field-disabled')]
  ]);
  const settings = new Map();
  const groups = [];
  const groupDefinitions = [
    ['Temperature', [
      'coolOnly', 'heatOnly', 'minTemperature', 'maxTemperature', 'tempStepSize',
      'defaultMode', 'defaultCoolTemperature', 'defaultHeatTemperature', 'defaultAutoTemperature',
      'replaceAutoMode', 'resetTemperatureOnModeChange', 'fallbackToDefaultTemperature',
      'ignoreTemperatureWhenOff', 'modeChangeDelay', 'heatingThresholdTemperature',
      'coolingThresholdTemperature', 'autoHeatTemperature', 'autoCoolTemperature',
      'minimumAutoOnOffDuration', 'autoMinimumDuration', 'autoSwitchName', 'autoSwitch',
      'heatTemperature', 'units', 'temperatureUnits', 'tempSourceUnits', 'temperatureFilePath',
      'temperatureAdjustment', 'temperatureUpdateFrequency', 'pseudoDeviceTemperature',
      'w1DeviceID', 'w1Device'
    ]],
    ['Humidity', [
      'humidifierOnly', 'deHumidifierOnly', 'noHumidity', 'humidifierThreshold',
      'dehumidifierThreshold', 'humidityFilePath', 'humidityAdjustment', 'humidityUpdateFrequency'
    ]],
    ['MQTT', ['mqttURL', 'mqttUsername', 'mqttPassword', 'mqttTopic', 'mqttMaxAge']],
    ['Fan controls', [
      'fanSpeedByDirection', 'speedSteps', 'stepSize', 'hideRotationSpeed', 'hideSwingMode', 'hideRotationDirection', 'defaultRotationSpeed',
      'fanStepSize', 'speedCycle', 'speedCycleInterval', 'defaultSpeedStep', 'defaultFanSpeed',
      'alwaysResetToDefaults'
    ]],
    ['Brightness', ['availableBrightnessSteps', 'defaultBrightness', 'useLastKnownBrightness']],
    ['Power and timing', [
      'enableAutoOn', 'enableAutoOff', 'disableAutomaticOn', 'disableAutomaticOff', 'onDelay',
      'onDuration', 'offDuration', 'turnOnWhenOff', 'sendOnWhenOff', 'powerSensor', 'pingIPAddress',
      'pingUseArp', 'pingIPAddressStateOnly', 'pingFrequency', 'pingTimeout', 'pingGrace', 'minimumPingFailures',
      'irDeviceGroup', 'interval', 'sendCount', 'onSendCount', 'offSendCount'
    ]],
    ['Travel and position', [
      'totalDurationOpen', 'totalDurationClose', 'openDuration', 'closeDuration',
      'openCloseDuration', 'lockDuration', 'unlockDuration', 'lockUnlockDuration',
      'autoCloseDelay', 'autoLockDelay', 'initialPosition', 'sendStopAt0', 'sendStopAt100',
      'initialDelay'
    ]],
    ['Sensor feedback', [
      'stateFeedback', 'closedSensor', 'openSensor', 'obstructionSensor', 'lockSensor', 'jamSensor',
      'sensorPollInterval', 'batteryAlerts', 'batteryFilePath'
    ]]
  ];
  const accessories = [];
  const tabs = [];
  const platformFields = document.getElementById('platform-fields');
  const newAccessories = new Set();
  const firstInstallAccessories = new Set();
  const editedNewAccessories = new Set();
  let selectedAccessory = 0;
  const errors = new Map();
  let blocks;
  let properties;
  let revision = 0;
  let commandEditor;
  let loadingEditor = false;
  let learnedCodeEditor;
  let loadingLearnedCodeEditor = false;
  let switchingAccessory = false;
  let pending = Promise.resolve();
  let pendingConfirmationAction;
  let learnedCodeTimer;
  let learnedCodeRequest = 0;
  let learnedCodeAfter = Date.now();
  let learnPending = false;
  let learnPendingTimer;
  let learnAdvanceTimer;
  let learnBatchActive = false;
  let learnBatchHasCapture = false;
  let learnBatchCanResume = false;
  let learnCaptureReady = false;
  let learnBatchTotal = 1;
  let learnBatchCodes = [];
  let learnedCodeLines = [];
  let learnBatchLearner;
  let learnBatchScope;
  let learnCaptureAfter = 0;
  let learnRequestAt = Number.POSITIVE_INFINITY;
  let singleLearnPending = false;
  let singleLearnReady = false;
  let singleLearnPendingTimer;
  let singleLearnCaptureAfter = Date.now();
  let singleLearnRequestAt = Number.POSITIVE_INFINITY;
  let singleScope;
  let singleLearner;
  let latestLearnedCodeAfter = Date.now();

  function renderLearnProgress() {
    for (let index = 0; index < learnProgress.children.length; index++) {
      const cell = learnProgress.children[index];
      cell.dataset.state = index < learnBatchCodes.length
        ? 'complete'
        : learnBatchActive && learnCaptureReady && index === learnBatchCodes.length ? 'active' : 'pending';
    }
  }

  function setLearnBatchStatus(state, label) {
    learnBatchStatus.dataset.state = state;
    learnBatchStatus.textContent = label;
    learnBatchStatus.hidden = false;
  }

  function createLearnProgress(count) {
    const cells = [];
    for (let index = 0; index < count; index++) {
      const cell = document.createElement('span');
      cell.className = 'learn-capture-step';
      cell.dataset.state = 'pending';
      cell.setAttribute('aria-label', `Code ${index + 1}`);
      cells.push(cell);
    }
    learnProgress.replaceChildren(...cells);
    learnProgress.style.gridTemplateColumns = `repeat(${count}, minmax(0, 1fr))`;
  }

  function clearLearnedCode() {
    const activeLearner = learnBatchActive ? learnBatchLearner : undefined;
    const activeScope = learnBatchActive ? learnBatchScope : undefined;
    learnedCodeAfter = Date.now();
    learnedCodeRequest++;
    learnBatchActive = false;
    learnBatchHasCapture = false;
    learnBatchCanResume = false;
    learnCaptureReady = false;
    learnBatchCodes = [];
    learnedCodeLines = [];
    learnBatchLearner = undefined;
    learnBatchScope = undefined;
    learnPending = false;
    clearTimeout(learnPendingTimer);
    clearTimeout(learnAdvanceTimer);
    learnAdvanceTimer = undefined;
    learnedCode.value = '';
    syncLearnedCodeEditor();
    void showLearnedCodeOutput();
    learnProgress.hidden = true;
    cancelLearnCapture.hidden = true;
    learnBatchStatus.hidden = true;
    clearLearnedCodeButton.hidden = false;
    copyLearnedCode.hidden = false;
    copyLearnedCode.disabled = true;
    clearLearnedCodeButton.disabled = true;
    learnCodeCount.disabled = false;
    updateLearnIrCodeButton();
    learnIrCode.textContent = 'Start capture';
    learnedCodeStatus.textContent = 'Choose how many codes to capture, then start.';
    if (activeLearner && activeScope) {
      void homebridge.request('/stop-learn-ir', {
        scope: activeScope, name: activeLearner.name, host: activeLearner.host || ''
      }).catch(() => {});
    }
  }

  const platformSettings = [
    ['disableDiscovery', 'Disable UDP Auto-Discovery', 'boolean', 'Disable automatic local network discovery.'],
    ['rediscoveryInterval', 'Rediscovery interval (minutes)', 'number', 'Repeat UDP discovery after this interval, including with configured hosts. Set to 0 to disable scheduled scans.'],
    ['hideScanFrequencyButton', 'Hide Scan Frequency Button', 'boolean', 'Do not add the Scan Frequency learning accessory automatically.'],
    ['hideWelcomeMessage', 'Hide Welcome Message', 'boolean', 'Hide the startup welcome message.']
  ];

  function addPlatformSettings(block) {
    for (const [name, title, type, description] of platformSettings) {
      const field = document.createElement('div');
      const label = document.createElement('label');
      label.className = type === 'boolean' ? 'form-check-label' : 'form-label';
      label.htmlFor = 'platform-' + name;
      label.textContent = title;
      const input = document.createElement('input');
      input.id = label.htmlFor;
      input.name = name;
      input.type = type === 'boolean' ? 'checkbox' : 'number';
      input.className = type === 'boolean'
        ? 'form-check-input m-0 float-none flex-shrink-0'
        : 'form-control';
      input.setAttribute('aria-describedby', input.id + '-help');
      if (type === 'number') {
        input.min = '0';
        input.step = '1';
        input.value = block[name] === undefined ? (name === 'rediscoveryInterval' ? '60' : '') : String(block[name]);
      } else {
        input.checked = block[name] === true;
      }
      const help = document.createElement('div');
      help.className = 'form-text';
      help.id = input.id + '-help';
      help.textContent = description;
      if (type === 'boolean') {
        const check = document.createElement('div');
        check.className = 'form-check d-flex align-items-center gap-2 ps-0';
        check.append(input, label);
        field.append(check, help);
      } else {
        field.append(label, input, help);
      }
      platformFields.append(field);
      input.addEventListener('change', () => {
        const value = type === 'boolean' ? input.checked : Number(input.value);
        if (type === 'number' && (!Number.isFinite(value) || value < 0)) {
          input.setAttribute('aria-invalid', 'true');
          status.textContent = 'Rediscovery interval must be a nonnegative number.';
          return;
        }
        input.removeAttribute('aria-invalid');
        if (type === 'number' && input.value === '') delete block[name];
        else block[name] = value;
        const snapshot = JSON.parse(JSON.stringify(blocks));
        homebridge.disableSaveButton();
        status.textContent = 'Applying changes…';
        pending = pending.then(async () => {
          try {
            await homebridge.updatePluginConfig(snapshot);
            status.textContent = instructions;
            homebridge.enableSaveButton();
          } catch {
            status.textContent = 'Unable to apply changes. Edit a field to retry.';
          }
        });
      });
    }
  }

  function selectedScope() {
    const accessory = accessories[selectedAccessory];
    const block = blocks.find(item => Array.isArray(item?.accessories) && item.accessories.includes(accessory));
    return '@mrclmrvn/homebridge-broadlink-rm:' + (block?.name || 'BroadlinkRM');
  }

  function findEnabledIrLearner() {
    const selected = accessories[selectedAccessory];
    if (['learn-ir', 'learn-code'].includes(String(selected?.type || '').toLowerCase())) return undefined;
    const block = blocks.find(item => Array.isArray(item?.accessories) && item.accessories.includes(selected));
    return block?.accessories?.find(accessory =>
      accessory?.disabled !== true && ['learn-ir', 'learn-code'].includes(String(accessory?.type || '').toLowerCase())
      && accessory?.scanFrequency !== true);
  }

  function findSelectedBatchLearner() {
    const selected = accessories[selectedAccessory];
    const type = String(selected?.type || '').toLowerCase();
    return selected?.disabled !== true && ['learn-ir', 'learn-code'].includes(type)
      && selected?.scanFrequency !== true ? selected : undefined;
  }

  function isValidLearnBatchCount() {
    const count = Number(learnCodeCount.value);
    return Number.isInteger(count) && count >= 2 && count <= 20
      && (!learnBatchCanResume || count > learnBatchCodes.length);
  }

  function updateLearnIrCodeButton() {
    learnIrCode.disabled = !findSelectedBatchLearner() || learnBatchActive || !isValidLearnBatchCount();
  }

  function clearSingleLearnedCode() {
    const activeLearner = singleLearnPending ? singleLearner : undefined;
    const activeScope = singleLearnPending ? singleScope : undefined;
    latestLearnedCodeAfter = Date.now();
    singleLearnCaptureAfter = latestLearnedCodeAfter;
    singleLearnPending = false;
    singleLearnReady = false;
    clearTimeout(singleLearnPendingTimer);
    latestLearnedCode.value = '';
    clearLatestLearnedCodeButton.disabled = true;
    copyLatestLearnedCodeButton.disabled = true;
    learnLatestIrCode.disabled = !findEnabledIrLearner();
    latestLearnedCodeStatus.textContent = 'Click Learn, then press a button on your IR remote.';
    if (activeLearner && activeScope) {
      void homebridge.request('/stop-learn-ir', {
        scope: activeScope, name: activeLearner.name, host: activeLearner.host || ''
      }).catch(() => {});
    }
  }

  async function refreshLearnedCode() {
    const batchLearner = findSelectedBatchLearner();
    const singleLearner = findEnabledIrLearner();
    batchCapturePanel.hidden = !batchLearner;
    singleAccessoryData.hidden = Boolean(batchLearner);
    learnedCodePanel.hidden = Boolean(batchLearner) || !singleLearner;
    learnLatestIrCode.disabled = !singleLearner || singleLearnPending || learnBatchActive;
    if (!batchLearner && !singleLearner && !learnBatchActive && !singleLearnPending) return;
    try {
      const request = ++learnedCodeRequest;
      const response = await homebridge.request('/latest-learned-ir-code', {
        scope: learnBatchActive ? learnBatchScope : singleLearnPending ? singleScope : selectedScope()
      });
      if (request !== learnedCodeRequest) return;

      if (learnBatchActive && learnPending && response.statusAt >= learnRequestAt) {
        if (response.status === 'ready' && !learnCaptureReady) {
          learnCaptureReady = true;
          renderLearnProgress();
          armLearnBatchTimeout();
          setLearnBatchStatus('ready', `Ready for ${learnBatchCodes.length + 1} of ${learnBatchTotal}`);
          learnedCodeStatus.textContent = `Ready for code ${learnBatchCodes.length + 1} of ${learnBatchTotal}. Press the remote button now.`;
        } else if (response.status === 'failed') {
          clearTimeout(learnPendingTimer);
          learnBatchActive = false;
          learnPending = false;
          cancelLearnCapture.hidden = true;
          learnBatchCanResume = learnBatchCodes.length > 0;
          learnCodeCount.disabled = false;
          updateLearnIrCodeButton();
          learnIrCode.textContent = 'Start capture';
          clearLearnedCodeButton.disabled = learnedCodeLines.length === 0;
          learnCaptureReady = false;
          renderLearnProgress();
          setLearnBatchStatus('stopped', 'Batch stopped');
          learnedCodeStatus.textContent = learnBatchCodes.length
            ? `Capture stopped after ${learnBatchCodes.length} of ${learnBatchTotal} codes. Captured codes are kept; start again to retry.`
            : 'The RM could not start IR learning. Check Homebridge logs and try again.';
        }
      }

      if (!batchLearner && singleLearnPending && response.statusAt >= singleLearnRequestAt) {
        if (response.status === 'ready' && !singleLearnReady) {
          singleLearnReady = true;
          armSingleLearnTimeout();
          latestLearnedCodeStatus.textContent = 'Learning IR. Press a button on the remote now.';
        } else if (response.status === 'failed') {
          singleLearnPending = false;
          singleLearnReady = false;
          clearTimeout(singleLearnPendingTimer);
          learnLatestIrCode.disabled = !findEnabledIrLearner();
          latestLearnedCodeStatus.textContent = 'Could not start IR capture. Check that the Learn Code accessory is available.';
        }
      }

      if (typeof response?.code !== 'string' || !response.code) return;

      if (learnBatchActive && learnPending && response.capturedAt > learnedCodeAfter
        && response.capturedAt > learnCaptureAfter) {
        learnBatchCodes.push(response.code);
        learnedCodeLines.push(response.code);
        learnBatchHasCapture = true;
        learnPending = false;
        learnCaptureReady = false;
        clearTimeout(learnPendingTimer);
        learnedCode.value = learnedCodeLines.join('\n');
        syncLearnedCodeEditor();
        renderLearnProgress();
        setLearnBatchStatus('captured', `Code ${learnBatchCodes.length} received`);

        if (learnBatchCodes.length >= learnBatchTotal) {
          learnBatchActive = false;
          cancelLearnCapture.hidden = true;
          latestLearnedCodeAfter = Date.now();
          learnBatchCanResume = false;
          learnCodeCount.disabled = false;
          updateLearnIrCodeButton();
          learnIrCode.textContent = 'Start capture';
          learnProgress.hidden = true;
          void showLearnedCodeOutput();
          setLearnBatchStatus('complete', 'Batch complete');
          clearLearnedCodeButton.hidden = false;
          copyLearnedCode.hidden = false;
          clearLearnedCodeButton.disabled = learnedCodeLines.length === 0;
          copyLearnedCode.disabled = learnedCodeLines.length === 0;
          learnedCodeStatus.textContent = `Captured all ${learnBatchTotal} codes. Each line contains one code.`;
        } else {
          learnedCodeStatus.textContent = `Captured ${learnBatchCodes.length} of ${learnBatchTotal}. Preparing the next capture…`;
          learnAdvanceTimer = setTimeout(() => {
            learnAdvanceTimer = undefined;
            void queueNextLearnCapture();
          }, 650);
        }
      } else if (!batchLearner && singleLearnPending) {
        if (singleLearnPending && response.capturedAt > singleLearnCaptureAfter) {
          singleLearnPending = false;
          singleLearnReady = false;
          clearTimeout(singleLearnPendingTimer);
          latestLearnedCode.value = response.code;
          clearLatestLearnedCodeButton.disabled = false;
          copyLatestLearnedCodeButton.disabled = false;
          learnLatestIrCode.disabled = !findEnabledIrLearner();
          latestLearnedCodeStatus.textContent = 'Captured code is ready to copy into command data.';
        }
      } else if (!batchLearner && !singleLearnPending && response.capturedAt > latestLearnedCodeAfter) {
        latestLearnedCode.value = response.code;
        clearLatestLearnedCodeButton.disabled = false;
        copyLatestLearnedCodeButton.disabled = false;
      }
    } catch {
      const message = 'Could not read the latest capture. Reopen Settings and try again.';
      if (singleLearner || singleLearnPending) latestLearnedCodeStatus.textContent = message;
      else learnedCodeStatus.textContent = message;
    }
  }

  function expireLearnBatch() {
    if (!learnBatchActive) return;
    const learner = learnBatchLearner;
    const scope = learnBatchScope;
    learnBatchActive = false;
    cancelLearnCapture.hidden = true;
    learnPending = false;
    learnBatchCanResume = learnBatchCodes.length > 0;
    learnBatchHasCapture = true;
    learnCaptureReady = false;
    learnCodeCount.disabled = false;
    updateLearnIrCodeButton();
    learnIrCode.textContent = 'Start capture';
    renderLearnProgress();
    clearLearnedCodeButton.disabled = learnedCodeLines.length === 0;
    clearLearnedCodeButton.hidden = learnedCodeLines.length === 0;
    setLearnBatchStatus('stopped', 'Batch stopped');
    learnedCodeStatus.textContent = learnBatchCodes.length
      ? `No code received for 30 seconds. Stopped after ${learnBatchCodes.length} of ${learnBatchTotal}; captured codes are kept. Start again to resume.`
      : 'No IR code received for 30 seconds. The batch was stopped; start again to retry.';
    if (learner && scope) {
      void homebridge.request('/stop-learn-ir', {
        scope, name: learner.name, host: learner.host || ''
      }).catch(() => {});
    }
  }

  async function cancelLearnBatch() {
    if (!learnBatchActive) return;
    const learner = learnBatchLearner;
    const scope = learnBatchScope;
    learnBatchActive = false;
    learnBatchCanResume = learnBatchCodes.length > 0;
    learnCaptureReady = false;
    learnPending = false;
    learnedCodeRequest++;
    clearTimeout(learnPendingTimer);
    clearTimeout(learnAdvanceTimer);
    learnAdvanceTimer = undefined;
    cancelLearnCapture.hidden = true;
    learnCodeCount.disabled = false;
    updateLearnIrCodeButton();
    learnIrCode.textContent = 'Start capture';
    renderLearnProgress();
    learnProgress.hidden = true;
    void showLearnedCodeOutput();
    clearLearnedCodeButton.disabled = learnedCodeLines.length === 0;
    clearLearnedCodeButton.hidden = false;
    copyLearnedCode.disabled = learnedCodeLines.length === 0;
    copyLearnedCode.hidden = false;
    setLearnBatchStatus('stopped', 'Batch stopped');
    learnedCodeStatus.textContent = learnBatchCodes.length
      ? `Capture cancelled after ${learnBatchCodes.length} of ${learnBatchTotal} codes. Captured codes are kept; start again to resume.`
      : 'Capture cancelled. Start again when you are ready.';
    if (learner && scope) {
      try {
        await homebridge.request('/stop-learn-ir', {
          scope, name: learner.name, host: learner.host || ''
        });
      } catch { /* The UI session is stopped even if runtime cancellation fails. */ }
    }
  }

  function armLearnBatchTimeout() {
    clearTimeout(learnPendingTimer);
    learnPendingTimer = setTimeout(expireLearnBatch, 30_000);
  }

  function expireSingleLearn() {
    if (!singleLearnPending) return;
    singleLearnPending = false;
    singleLearnReady = false;
    learnLatestIrCode.disabled = !findEnabledIrLearner();
    latestLearnedCodeStatus.textContent = 'No IR code received for 30 seconds. The capture was stopped; click Learn to try again.';
    void homebridge.request('/stop-learn-ir', {
      scope: singleScope, name: singleLearner.name, host: singleLearner.host || ''
    }).catch(() => {});
  }

  function armSingleLearnTimeout() {
    clearTimeout(singleLearnPendingTimer);
    singleLearnPendingTimer = setTimeout(expireSingleLearn, 30_000);
  }

  async function queueNextLearnCapture() {
    if (!learnBatchActive || !learnBatchLearner) return;
    clearTimeout(learnPendingTimer);
    learnCaptureAfter = Date.now();
    learnRequestAt = Number.POSITIVE_INFINITY;
    learnPending = true;
    learnCaptureReady = false;
    renderLearnProgress();
    learnedCodeStatus.textContent = `Waiting for the RM to prepare code ${learnBatchCodes.length + 1} of ${learnBatchTotal}…`;
    setLearnBatchStatus('started', `Batch started · ${learnBatchCodes.length + 1} of ${learnBatchTotal}`);
    armLearnBatchTimeout();
    try {
      const response = await homebridge.request('/start-learn-ir', {
        scope: learnBatchScope, name: learnBatchLearner.name, host: learnBatchLearner.host || ''
      });
      if (!learnBatchActive) return;
      learnRequestAt = Number.isFinite(response?.requestedAt) ? response.requestedAt : Date.now();
      learnedCodeStatus.textContent = `Waiting for the RM to prepare code ${learnBatchCodes.length + 1} of ${learnBatchTotal}…`;
    } catch {
      if (!learnBatchActive) return;
      clearTimeout(learnPendingTimer);
      learnBatchActive = false;
      cancelLearnCapture.hidden = true;
      learnPending = false;
      learnBatchCanResume = learnBatchCodes.length > 0;
      learnCaptureReady = false;
      learnCodeCount.disabled = false;
      updateLearnIrCodeButton();
      learnIrCode.textContent = 'Start capture';
      renderLearnProgress();
      clearLearnedCodeButton.disabled = learnedCodeLines.length === 0;
      clearLearnedCodeButton.hidden = learnedCodeLines.length === 0;
      setLearnBatchStatus('stopped', 'Batch stopped');
      learnedCodeStatus.textContent = 'Could not start IR capture. Check that the Learn Code accessory is available.';
    }
  }

  function askForConfirmation(message, action) {
    accessoryConfirmationMessage.textContent = message;
    pendingConfirmationAction = action;
    accessoryConfirmation.hidden = false;
    confirmAccessoryAction.focus();
  }

  function dismissConfirmation() {
    accessoryConfirmation.hidden = true;
    pendingConfirmationAction = undefined;
  }

  function removeAccessory(accessory) {
    const index = accessories.indexOf(accessory);
    if (index < 0) return false;
    revision++;
    errors.clear();
    for (const block of blocks) {
      if (!Array.isArray(block.accessories)) continue;
      const accessoryIndex = block.accessories.indexOf(accessory);
      if (accessoryIndex >= 0) {
        block.accessories.splice(accessoryIndex, 1);
        if (!block.accessories.length) delete block.accessories;
        break;
      }
    }
    tabs[index].remove();
    tabs.splice(index, 1);
    accessories.splice(index, 1);
    newAccessories.delete(accessory);
    firstInstallAccessories.delete(accessory);
    editedNewAccessories.delete(accessory);
    dismissConfirmation();
    if (tabs.length) {
      selectAccessory(Math.min(index, tabs.length - 1));
    } else {
      form.hidden = true;
      sections.forEach(section => { section.hidden = true; });
      deleteAccessoryButton.hidden = true;
      cancelAccessoryButton.hidden = true;
    }
    return true;
  }

  async function stageCurrentConfig() {
    const snapshot = JSON.parse(JSON.stringify(blocks));
    homebridge.disableSaveButton();
    status.textContent = 'Applying changes…';
    pending = pending.then(async () => {
      try {
        await homebridge.updatePluginConfig(snapshot);
        status.textContent = instructions;
        homebridge.enableSaveButton();
      } catch {
        status.textContent = 'Unable to apply changes. Edit a field to retry.';
      }
    });
    await pending;
  }

  function addField(container, name, schema) {
    const { title, description, type, oneOf, format } = schema;
    const choices = oneOf?.map(({ title, enum: [value] }) => [value, title]) ??
      schema.enum?.map(value => [value, String(value)]) ??
      (type === 'boolean' ? [[true, 'Yes'], [false, 'No']] : undefined);
    const types = Array.isArray(type) ? type : [type];
    const structured = !choices && (types.length > 1 || ['object', 'array'].includes(type));
    const numeric = type === 'number' || type === 'integer';
    const field = document.createElement('div');
    const label = document.createElement('label');
    label.className = 'form-label';
    label.htmlFor = 'field-' + name;
    label.textContent = title;
    const control = document.createElement(choices ? 'select' : structured ? 'textarea' : 'input');
    control.className = choices ? 'form-select' : 'form-control';
    control.id = label.htmlFor;
    control.name = name;
    control.setAttribute('aria-describedby', 'config-status');
    if (structured) {
      control.rows = 3;
      control.spellcheck = false;
      control.placeholder = 'JSON';
    } else if (!choices) {
      control.type = numeric ? 'number' : format === 'password' ? 'password' : 'text';
      if (numeric) control.step = type === 'integer' ? '1' : 'any';
    }
    field.append(label, control);
    if (description) {
      const help = document.createElement('div');
      help.className = 'form-text';
      help.id = control.id + '-help';
      help.textContent = description;
      control.setAttribute('aria-describedby', help.id + ' config-status');
      field.append(help);
    }
    container.append(field);
    controls.set(name, control);
    settings.set(name, {
      field, choices, types, structured, numeric, required: schema.required === true,
      visible: schema.condition && new Function('model', 'arrayIndices', schema.condition.functionBody)
    });
    return field;
  }

  function addSettings() {
    const general = document.getElementById('accessory-fields');
    const panel = document.getElementById('settings-panel');
    const remaining = new Map(Object.entries(properties).filter(([name]) => !controls.has(name) && name !== 'fanSpeedCodes'));
    function addFields(container, names) {
      return names.map(name => {
        const field = addField(container, name, remaining.get(name));
        remaining.delete(name);
        return field;
      });
    }

    addFields(general, ['name', 'type', 'host']);
    for (const [title, names] of [...groupDefinitions, ['Other settings']]) {
      const fieldset = document.createElement('fieldset');
      fieldset.className = 'broadlink-group';
      const legend = document.createElement('legend');
      legend.textContent = title;
      const grid = document.createElement('div');
      grid.className = 'broadlink-fields';
      const fields = addFields(grid, (names ?? [...remaining.keys()]).filter(name => remaining.has(name)));
      if (!fields.length) continue;
      const note = title === 'Fan controls' ? document.createElement('p') : undefined;
      if (note) note.className = 'form-text mb-3';
      fieldset.append(legend);
      if (note) fieldset.append(note);
      fieldset.append(grid);
      panel.append(fieldset);
      groups.push({ fieldset, fields, note });
    }
  }

  function bindTabs(buttons, activate) {
    function select(index) {
      if (buttons[index]?.hidden) return false;
      if (!activate(index)) return false;
      buttons.forEach((button, position) => {
        const active = position === index;
        button.classList.toggle('active', active);
        button.setAttribute('aria-selected', String(active));
        button.tabIndex = active ? 0 : -1;
      });
      return true;
    }

    buttons.forEach((button, index) => {
      button.addEventListener('click', () => select(buttons.indexOf(button)));
      button.addEventListener('keydown', event => {
        const currentIndex = buttons.indexOf(button);
        const next = {
          ArrowLeft: (currentIndex + buttons.length - 1) % buttons.length,
          ArrowRight: (currentIndex + 1) % buttons.length,
          Home: 0,
          End: buttons.length - 1
        }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        if (select(next)) buttons[next].focus();
      });
    });
    if (buttons.length) select(0);
    return select;
  }

  async function showCommandEditor() {
    if (commandEditor || loadingEditor || !globalThis.createBroadlinkCommandEditor) return;
    loadingEditor = true;
    try {
      const darkMode = await homebridge.userCurrentLightingMode?.() === 'dark';
      commandEditorHost.hidden = false;
      commandEditor = globalThis.createBroadlinkCommandEditor(commandEditorHost, commandData.value, darkMode);
      commandEditor.updateOptions({ wordWrap: commandWrapLines.checked ? 'on' : 'off' });
      commandEditor.onDidChangeModelContent(() => {
        if (switchingAccessory) return;
        commandData.value = commandEditor.getValue();
        updateCommandPlaceholder(accessories[selectedAccessory]);
        commandData.dispatchEvent(new Event('input', { bubbles: true }));
      });
      commandData.classList.add('d-none');
      updateCommandPlaceholder(accessories[selectedAccessory]);
    } catch {
      commandEditor?.dispose();
      commandEditor = undefined;
      commandEditorHost.hidden = true;
    } finally {
      loadingEditor = false;
    }
  }

  async function ensureLearnedCodeEditor() {
    if (learnedCodeEditor || loadingLearnedCodeEditor || !globalThis.createBroadlinkCommandEditor) return;
    loadingLearnedCodeEditor = true;
    try {
      const darkMode = await homebridge.userCurrentLightingMode?.() === 'dark';
      learnedCodeEditor = globalThis.createBroadlinkCommandEditor(
        learnedCodeEditorHost,
        learnedCode.value,
        darkMode,
        { language: 'plaintext', readOnly: true, wordWrap: 'off', lineNumbers: 'on', ariaLabel: 'Captured IR hex codes' }
      );
    } catch {
      learnedCodeEditor?.dispose();
      learnedCodeEditor = undefined;
    } finally {
      loadingLearnedCodeEditor = false;
    }
  }

  function syncLearnedCodeEditor() {
    if (learnedCodeEditor && learnedCodeEditor.getValue() !== learnedCode.value) {
      learnedCodeEditor.setValue(learnedCode.value);
    }
  }

  function hideLearnedCodeOutput() {
    learnedCodeEditorHost.hidden = true;
    learnedCode.hidden = true;
  }

  async function showLearnedCodeOutput() {
    await ensureLearnedCodeEditor();
    if (learnBatchActive) {
      hideLearnedCodeOutput();
      return;
    }
    if (learnedCodeEditor) {
      learnedCodeEditorHost.hidden = false;
      learnedCode.hidden = true;
      learnedCodeEditor.layout?.();
    } else {
      learnedCodeEditorHost.hidden = true;
      learnedCode.hidden = false;
    }
  }

  function renderAccessory() {
    const accessory = accessories[selectedAccessory];
    learnedCodeRequest++;
    clearSingleLearnedCode();
    dismissConfirmation();
    const isNewAccessory = newAccessories.has(accessory);
    cancelAccessoryButton.hidden = !isNewAccessory;
    deleteAccessoryButton.hidden = isNewAccessory || firstInstallAccessories.has(accessory);
    for (const [name, control] of controls) {
      const value = accessory[name];
      const setting = settings.get(name);
      if (setting?.choices) {
        control.replaceChildren();
        const placeholder = new Option(setting.required ? 'Select a type' : 'Default', '');
        placeholder.disabled = Boolean(setting.required);
        control.add(placeholder);
        for (const [choice, title] of setting.choices) control.add(new Option(title, String(choice)));
        if (value !== undefined && value !== '' && !setting.choices.some(([choice]) => choice === value)) {
          control.add(new Option(String(value), String(value)));
        }
      }
      if (control.type === 'checkbox') control.checked = value === true;
      else if (value === undefined) control.value = '';
      else control.value = name === 'data' || setting?.structured ? JSON.stringify(value, null, 2) : String(value);
      control.removeAttribute('aria-invalid');
    }
    syncCommandData();
    updateFieldVisibility();
    void refreshLearnedCode();
  }

  function updateFieldVisibility() {
    const accessory = accessories[selectedAccessory];
    const type = String(accessory?.type || '').toLowerCase();
    const isBatchLearner = Boolean(findSelectedBatchLearner());
    const isLearningTool = ['learn-code', 'learn-ir', 'learn-rf'].includes(type);
    sectionTabs[1].textContent = isBatchLearner ? 'Batch Capture' : 'Command Data';
    sectionTabs[1].hidden = isLearningTool && !isBatchLearner;
    batchCapturePanel.hidden = !isBatchLearner;
    singleAccessoryData.hidden = isBatchLearner;
    learnedCodePanel.hidden = isBatchLearner || !findEnabledIrLearner();
    learnLatestIrCode.disabled = !findEnabledIrLearner() || singleLearnPending || learnBatchActive;
    updateLearnIrCodeButton();
    const batchLearnerName = findEnabledIrLearner()?.name;
    batchCaptureHint.textContent = `For multiple codes, open the ${batchLearnerName || 'Learn Code'} accessory and use its Batch Capture tab.`;
    if (isBatchLearner) selectSection(1);
    else if (isLearningTool) selectSection(0);
    for (const { field, visible } of settings.values()) {
      field.hidden = Boolean(visible && !visible({ accessories }, [selectedAccessory]));
    }
    for (const { fieldset, fields, note } of groups) {
      fieldset.hidden = fields.every(field => field.hidden);
      if (note) {
        const type = String(accessory?.type || '').toLowerCase();
        note.textContent = isAirConditioner(accessory)
          ? 'To enable per-temperature fan control, define fanSpeedCodes in the Command Data JSON editor. Add codes for each mode, temperature, and fan speed you want to support.'
          : type === 'heater-cooler'
            ? 'For fan speed control, define rotationSpeedXX codes inside data in the Command Data JSON editor.'
            : '';
        note.hidden = !note.textContent;
      }
    }
  }

  function isAirConditioner(accessory) {
    return ['air-conditioner', 'airconditioner'].includes(String(accessory?.type || '').toLowerCase());
  }

  function exampleCommandData(accessory) {
    const type = String(accessory?.type || '').toLowerCase();
    if (isAirConditioner(accessory)) {
      return {
        data: {
          on: 'YOUR_ON_HEX',
          off: 'YOUR_OFF_HEX',
          temperature25: 'YOUR_COOL_25_HEX'
        },
        fanSpeedCodes: {
          cool: { 25: { 100: 'YOUR_COOL_25_FAN_100_HEX' } }
        }
      };
    }
    if (type === 'heater-cooler') {
      return {
        heat: {
          on: 'YOUR_HEAT_ON_HEX',
          off: 'YOUR_HEAT_OFF_HEX',
          temperatureCodes: {
            18: { rotationSpeed50: 'YOUR_HEAT_18_FAN_50_HEX', rotationSpeed100: 'YOUR_HEAT_18_FAN_100_HEX' }
          }
        },
        cool: {
          on: 'YOUR_COOL_ON_HEX',
          off: 'YOUR_COOL_OFF_HEX',
          temperatureCodes: {
            24: { rotationSpeed50: 'YOUR_COOL_24_FAN_50_HEX', rotationSpeed100: 'YOUR_COOL_24_FAN_100_HEX' }
          }
        }
      };
    }
    if (type === 'fan' || type === 'fanv1') {
      return {
        on: 'YOUR_ON_HEX',
        off: 'YOUR_OFF_HEX',
        fanSpeed33: 'YOUR_LOW_HEX',
        fanSpeed66: 'YOUR_MEDIUM_HEX',
        fanSpeed99: 'YOUR_HIGH_HEX'
      };
    }
    return { on: 'YOUR_ON_HEX', off: 'YOUR_OFF_HEX' };
  }

  function updateCommandPlaceholder(accessory) {
    const example = JSON.stringify(exampleCommandData(accessory), null, 2);
    commandData.placeholder = example;
    commandDataPlaceholder.textContent = example;
    commandDataPlaceholder.hidden = !commandEditor || commandData.value.trim() !== '';
  }

  function commandDataValue(accessory) {
    if (!accessory) return undefined;
    if (!isAirConditioner(accessory)) return accessory.data;
    if (accessory.data === undefined && accessory.fanSpeedCodes === undefined) return undefined;
    const value = {};
    if (accessory.data !== undefined) value.data = accessory.data;
    if (accessory.fanSpeedCodes !== undefined) value.fanSpeedCodes = accessory.fanSpeedCodes;
    return value;
  }

  function syncCommandData() {
    const value = commandDataValue(accessories[selectedAccessory]);
    commandData.value = value === undefined ? '' : JSON.stringify(value, null, 2);
    if (commandEditor) {
      switchingAccessory = true;
      try {
        commandEditor.setValue(commandData.value);
      } finally {
        switchingAccessory = false;
      }
    }
    updateCommandPlaceholder(accessories[selectedAccessory]);
  }

  function parseAirConditionerCommandData(value, accessory) {
    if (value === undefined) {
      return { data: undefined, fanSpeedCodes: undefined, updateFanSpeedCodes: true };
    }

    const isObject = value !== null && typeof value === 'object' && !Array.isArray(value);
    const hasData = isObject && Object.prototype.hasOwnProperty.call(value, 'data');
    const hasFanSpeedCodes = isObject && Object.prototype.hasOwnProperty.call(value, 'fanSpeedCodes');
    if (!hasData && !hasFanSpeedCodes) {
      return { data: value, fanSpeedCodes: accessory.fanSpeedCodes, updateFanSpeedCodes: false };
    }

    const extraKeys = Object.keys(value).filter(key => key !== 'data' && key !== 'fanSpeedCodes');
    if (extraKeys.length) {
      throw new Error('Air-conditioner command JSON only accepts "data" and "fanSpeedCodes" at the top level.');
    }

    if (hasData) {
      const data = value.data;
      const type = data === null ? 'null' : Array.isArray(data) ? 'array' : typeof data;
      if (!properties.data.type.includes(type)) {
        throw new Error('Command data requires JSON of type ' + properties.data.type.join(' or ') + '.');
      }
    }
    if (hasFanSpeedCodes && (!value.fanSpeedCodes || typeof value.fanSpeedCodes !== 'object'
      || Array.isArray(value.fanSpeedCodes))) {
      throw new Error('Air Conditioner Fan Speed Codes must be a JSON object.');
    }

    return {
      data: hasData ? value.data : undefined,
      fanSpeedCodes: hasFanSpeedCodes ? value.fanSpeedCodes : undefined,
      updateFanSpeedCodes: true
    };
  }

  function fieldValue(control) {
    if (control.type === 'checkbox') return control.checked;
    const { name, value } = control;
    const setting = settings.get(name);
    if (control.validity.badInput) throw new Error('Enter a valid number.');
    if (value === '') {
      if (setting?.required) throw new Error('Name and type are required.');
      return undefined;
    }
    if (setting?.numeric) {
      if (control.validity.stepMismatch) throw new Error('Enter a whole number.');
      return control.valueAsNumber;
    }
    if (setting?.choices) {
      const choice = setting.choices.find(([option]) => String(option) === value);
      return choice ? choice[0] : value;
    }
    if (name === 'data' || setting?.structured) {
      if (!value.trim()) return undefined;
      const title = name === 'data' ? 'Command data' : properties[name].title;
      const types = name === 'data' ? properties.data.type : setting.types;
      let parsed;
      try {
        parsed = JSON.parse(value);
      } catch {
        throw new Error(title + ' must be valid JSON.');
      }
      const type = parsed === null ? 'null' : Array.isArray(parsed) ? 'array' : typeof parsed;
      if (!types.includes(type)) throw new Error(title + ' requires JSON of type ' + types.join(' or ') + '.');
      return parsed;
    }
    return value;
  }

  homebridge.disableSaveButton();
  learnCodeCount.addEventListener('input', () => {
    if (isValidLearnBatchCount()) learnCodeCount.removeAttribute('aria-invalid');
    else learnCodeCount.setAttribute('aria-invalid', 'true');
    updateLearnIrCodeButton();
  });
  commandWrapLines.addEventListener('change', () => {
    commandEditor?.updateOptions({ wordWrap: commandWrapLines.checked ? 'on' : 'off' });
  });
  clearLearnedCodeButton.addEventListener('click', () => {
    if (learnBatchActive) return;
    clearLearnedCode();
    learnedCodeStatus.textContent = 'Codes cleared. Choose a count and start a new capture.';
  });
  copyLearnedCode.addEventListener('click', async () => {
    if (!learnedCode.value) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(learnedCode.value);
        learnedCodeStatus.textContent = 'Copied. Paste the codes into command data.';
        return;
      }
    } catch { /* Fall back when Homebridge UI blocks clipboard permissions. */ }

    const temporary = document.createElement('textarea');
    temporary.value = learnedCode.value;
    temporary.setAttribute('readonly', '');
    temporary.style.position = 'fixed';
    temporary.style.opacity = '0';
    document.body.append(temporary);
    temporary.select();
    let copied = false;
    try { copied = document.execCommand('copy'); } catch { /* Clipboard API unavailable. */ }
    temporary.remove();
    if (copied) {
      learnedCodeStatus.textContent = 'Copied. Paste the codes into command data.';
    } else {
      if (learnedCodeEditor) {
        const model = learnedCodeEditor.getModel();
        if (model) learnedCodeEditor.setSelection(model.getFullModelRange());
        learnedCodeEditor.focus();
      } else {
        learnedCode.focus();
        learnedCode.select();
      }
      learnedCodeStatus.textContent = 'Code selected. Press Cmd+C or Ctrl+C to copy it.';
    }
  });
  learnIrCode.addEventListener('click', async () => {
    const learner = findSelectedBatchLearner();
    if (!learner || learnBatchActive) return;
    const count = Number(learnCodeCount.value);
    if (!Number.isInteger(count) || count < 2 || count > 20) {
      learnCodeCount.setAttribute('aria-invalid', 'true');
      updateLearnIrCodeButton();
      learnedCodeStatus.textContent = 'Enter a whole number from 2 to 20.';
      learnCodeCount.focus();
      return;
    }
    if (learnBatchCanResume && count <= learnBatchCodes.length) {
      learnCodeCount.setAttribute('aria-invalid', 'true');
      updateLearnIrCodeButton();
      learnedCodeStatus.textContent = `At least ${learnBatchCodes.length + 1} codes are needed to continue this batch. Clear the codes to start over.`;
      learnCodeCount.focus();
      return;
    }
    if (learnBatchCanResume && learnBatchCodes.length) {
      learnedCodeAfter = Date.now();
      learnedCodeRequest++;
      learnBatchCanResume = false;
    } else {
      learnedCodeAfter = Date.now();
      learnedCodeRequest++;
      learnBatchCodes = [];
      learnedCodeLines = [];
      learnedCode.value = '';
      syncLearnedCodeEditor();
      learnBatchHasCapture = false;
    }
    learnBatchActive = true;
    cancelLearnCapture.hidden = false;
    learnBatchTotal = count;
    learnBatchLearner = learner;
    learnBatchScope = selectedScope();
    createLearnProgress(count);
    renderLearnProgress();
    learnProgress.hidden = false;
    hideLearnedCodeOutput();
    clearLearnedCodeButton.hidden = true;
    copyLearnedCode.hidden = true;
    learnCodeCount.disabled = true;
    learnIrCode.disabled = true;
    clearLearnedCodeButton.disabled = true;
    learnIrCode.textContent = 'Capturing…';
    learnCodeCount.removeAttribute('aria-invalid');
    await queueNextLearnCapture();
  });
  cancelLearnCapture.addEventListener('click', () => void cancelLearnBatch());
  clearLatestLearnedCodeButton.addEventListener('click', () => {
    learnedCodeRequest++;
    clearSingleLearnedCode();
  });
  copyLatestLearnedCodeButton.addEventListener('click', async () => {
    if (!latestLearnedCode.value) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(latestLearnedCode.value);
        latestLearnedCodeStatus.textContent = 'Copied. Paste the code into command data.';
        return;
      }
    } catch { /* Fall back when Homebridge UI blocks clipboard permissions. */ }

    const temporary = document.createElement('textarea');
    temporary.value = latestLearnedCode.value;
    temporary.setAttribute('readonly', '');
    temporary.style.position = 'fixed';
    temporary.style.opacity = '0';
    document.body.append(temporary);
    temporary.select();
    let copied = false;
    try { copied = document.execCommand('copy'); } catch { /* Clipboard API unavailable. */ }
    temporary.remove();
    latestLearnedCodeStatus.textContent = copied
      ? 'Copied. Paste the code into command data.'
      : 'Code selected. Press Cmd+C or Ctrl+C to copy it.';
  });
  learnLatestIrCode.addEventListener('click', async () => {
    const learner = findEnabledIrLearner();
    if (!learner || singleLearnPending) return;
    clearSingleLearnedCode();
    singleLearner = learner;
    singleScope = selectedScope();
    singleLearnPending = true;
    singleLearnReady = false;
    singleLearnCaptureAfter = Date.now();
    singleLearnRequestAt = Number.POSITIVE_INFINITY;
    learnLatestIrCode.disabled = true;
    latestLearnedCodeStatus.textContent = 'Waiting for the RM to prepare IR learning…';
    armSingleLearnTimeout();
    try {
      const response = await homebridge.request('/start-learn-ir', {
        scope: singleScope, name: learner.name, host: learner.host || ''
      });
      if (!singleLearnPending) return;
      singleLearnRequestAt = Number.isFinite(response?.requestedAt) ? response.requestedAt : Date.now();
      latestLearnedCodeStatus.textContent = 'Waiting for the RM to prepare IR learning…';
    } catch {
      singleLearnPending = false;
      singleLearnReady = false;
      clearTimeout(singleLearnPendingTimer);
      learnLatestIrCode.disabled = !findEnabledIrLearner();
      latestLearnedCodeStatus.textContent = 'Could not start IR capture. Check that the Learn Code accessory is available.';
    }
  });
  try {
    const [config, configSchema] = await Promise.all([
      homebridge.getPluginConfig(),
      homebridge.getPluginConfigSchema()
    ]);
    blocks = config;
    properties = configSchema.schema.properties.accessories.items.properties;
    addSettings();
    let platformBlock = blocks.find(block => block?.platform === 'BroadlinkRM') || blocks[0];
    if (!platformBlock) {
      platformBlock = { platform: 'BroadlinkRM', name: 'BroadlinkRM' };
      blocks.push(platformBlock);
    }
    addPlatformSettings(platformBlock);
    const configuredAccessories = blocks.flatMap(block => Array.isArray(block?.accessories) ? block.accessories : []);
    const isFirstInstall = configuredAccessories.length === 0;
    const hasLearningAccessory = configuredAccessories.some(accessory =>
      ['learn-ir', 'learn-code'].includes(String(accessory?.type || '').toLowerCase()));
    if (!hasLearningAccessory) {
      const defaults = [];
      if (!platformBlock.hideLearnButton) defaults.push({ name: 'Learn', type: 'learn-code' });
      if (!platformBlock.hideScanFrequencyButton) {
        defaults.push({ name: 'Scan Frequency', type: 'learn-code', scanFrequency: true });
      }
      if (defaults.length) {
        if (isFirstInstall) defaults.forEach(accessory => firstInstallAccessories.add(accessory));
        if (!Array.isArray(platformBlock.accessories)) platformBlock.accessories = [];
        platformBlock.accessories.push(...defaults);
        try {
          await homebridge.updatePluginConfig(JSON.parse(JSON.stringify(blocks)));
          homebridge.enableSaveButton();
        } catch {
          status.textContent = 'Default learning accessories were added but could not be applied. Edit a field to retry.';
        }
      }
    }
    for (const block of blocks) {
      if (!Array.isArray(block.accessories)) continue;
      for (const accessory of block.accessories) {
        if (!accessory || typeof accessory !== 'object' || Array.isArray(accessory)) continue;
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.className = 'nav-link';
        tab.id = 'accessory-tab-' + accessories.length;
        tab.textContent = accessory.name || accessory.type || 'Unnamed accessory';
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-controls', 'accessory-settings');
        accessoryTabs.insertBefore(tab, addAccessoryTab);
        tabs.push(tab);
        accessories.push(accessory);
      }
    }
  } catch {
    status.textContent = 'Unable to load the configuration. Close Settings and try again.';
    return;
  }

  const selectSection = bindTabs(sectionTabs, index => {
    sections.forEach((section, position) => { section.hidden = position !== index; });
    if (!errors.has('data')) syncCommandData();
    if (index === 1) {
      void showCommandEditor();
      if (findSelectedBatchLearner() && !learnBatchActive) void showLearnedCodeOutput();
    }
    return true;
  });
  const selectAccessory = bindTabs(tabs, index => {
    if (errors.size) {
      status.textContent = 'Fix the current accessory’s invalid field before switching accessories. ' +
        errors.values().next().value;
      return false;
    }
    selectedAccessory = index;
    form.setAttribute('aria-labelledby', tabs[index].id);
    renderAccessory();
    selectSection(findSelectedBatchLearner() ? 1 : 0);
    return true;
  });
  selectSection(0);
  addAccessoryTab.addEventListener('click', () => {
    if (errors.size) {
      status.textContent = 'Fix the current accessory’s invalid field before adding another. ' +
        errors.values().next().value;
      return;
    }
    let block = blocks.find(item => item && typeof item === 'object' && !Array.isArray(item));
    if (!block) {
      block = {};
      blocks.push(block);
    }
    if (!Array.isArray(block.accessories)) block.accessories = [];
    const accessory = {};
    newAccessories.add(accessory);
    block.accessories.push(accessory);
    accessories.push(accessory);
    form.hidden = false;
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'nav-link';
    tab.id = 'accessory-tab-' + (accessories.length - 1);
    tab.textContent = 'Add new accessory';
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', 'accessory-settings');
    accessoryTabs.insertBefore(tab, addAccessoryTab);
    tabs.push(tab);
    addAccessoryTab.classList.remove('active');
    addAccessoryTab.setAttribute('aria-selected', 'false');
    // Bind the new tab using the same selection behavior as existing accessories.
    tab.addEventListener('click', () => selectAccessory(tabs.indexOf(tab)));
    tab.addEventListener('keydown', event => {
      const index = tabs.indexOf(tab);
      if (event.key === 'ArrowLeft') tabs[index - 1]?.focus();
      if (event.key === 'ArrowRight') addAccessoryTab.focus();
    });
    selectAccessory(tabs.length - 1);
    const snapshot = JSON.parse(JSON.stringify(blocks));
    homebridge.disableSaveButton();
    status.textContent = 'Applying changes…';
    pending = pending.then(async () => {
      try {
        await homebridge.updatePluginConfig(snapshot);
        status.textContent = instructions;
        homebridge.enableSaveButton();
      } catch {
        status.textContent = 'Unable to apply changes. Edit a field to retry.';
      }
    });
  });
  cancelAccessoryButton.addEventListener('click', () => {
    const accessory = accessories[selectedAccessory];
    if (!newAccessories.has(accessory)) return;
    const discard = () => {
      if (removeAccessory(accessory)) void stageCurrentConfig();
    };
    if (editedNewAccessories.has(accessory)) {
      askForConfirmation('Discard your edits to this new accessory?', discard);
    } else discard();
  });
  deleteAccessoryButton.addEventListener('click', () => {
    const accessory = accessories[selectedAccessory];
    if (!accessory || newAccessories.has(accessory)) return;
    const name = accessory.name || accessory.type || 'this accessory';
    askForConfirmation(`Delete "${name}" from the plugin configuration?`, () => {
      if (removeAccessory(accessory)) void stageCurrentConfig();
    });
  });
  confirmAccessoryAction.addEventListener('click', () => pendingConfirmationAction?.());
  dismissAccessoryAction.addEventListener('click', dismissConfirmation);
  form.hidden = false;
  status.textContent = instructions;
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', ({ target }) => {
    const accessory = accessories[selectedAccessory];
    const name = target.name;
    if (controls.get(name) !== target) return;
    if (name === 'data') updateCommandPlaceholder(accessory);
    if (newAccessories.has(accessory)) editedNewAccessories.add(accessory);
    const edit = ++revision;
    homebridge.disableSaveButton();
    try {
      const value = fieldValue(target);
      if (name === 'data' && isAirConditioner(accessory)) {
        const command = parseAirConditionerCommandData(value, accessory);
        if (command.data === undefined) delete accessory.data;
        else accessory.data = command.data;
        if (command.updateFanSpeedCodes) {
          if (command.fanSpeedCodes === undefined) delete accessory.fanSpeedCodes;
          else accessory.fanSpeedCodes = command.fanSpeedCodes;
        }
      } else {
        if (value === undefined) delete accessory[name];
        else accessory[name] = value;
      }
      errors.delete(name);
      target.removeAttribute('aria-invalid');
    } catch (error) {
      errors.set(name, error.message);
      target.setAttribute('aria-invalid', 'true');
    }

    if (errors.size) {
      status.textContent = errors.values().next().value;
      return;
    }

    updateCommandPlaceholder(accessory);
    updateFieldVisibility();
    void refreshLearnedCode();
    tabs[selectedAccessory].textContent = accessory.name || accessory.type || 'Unnamed accessory';
    const snapshot = JSON.parse(JSON.stringify(blocks));
    status.textContent = 'Applying changes…';
    pending = pending.then(async () => {
      if (edit !== revision) return;
      try {
        await homebridge.updatePluginConfig(snapshot);
        if (edit !== revision) return;
        status.textContent = instructions;
        homebridge.enableSaveButton();
      } catch {
        if (edit === revision) status.textContent = 'Unable to apply changes. Edit a field to retry.';
      }
    });
  });
  void refreshLearnedCode();
  learnedCodeTimer = setInterval(() => {
    if (!document.hidden) void refreshLearnedCode();
  }, 1500);
  window.addEventListener('pagehide', () => {
    clearInterval(learnedCodeTimer);
    clearTimeout(learnPendingTimer);
    clearTimeout(singleLearnPendingTimer);
    clearTimeout(learnAdvanceTimer);
  }, { once: true });
})();
