import { Service, CharacteristicValue } from 'homebridge';
import { TimedAccessory } from './timed';
import { MQTTSensor } from '../sensors/mqtt';
import { SensorSource } from './sensorSource';
import { BatteryStatus } from './battery';
import type { BroadlinkRMPlatform } from '../platform';
import { PlatformAccessory } from 'homebridge';
import { compileCommandPlan, compileCommands } from '../helpers/commands';
import { performance } from 'node:perf_hooks';
import { SwitchAccessory } from './switch';
import { selectTemperatureCode } from '../helpers/thermostatCodes';

type FanMode = 'heat' | 'cool' | 'auto';
type FanTemperatureCodes = { auto?: unknown; speeds: { speed: number; code: unknown }[] };
type FanSpeedCodes = Map<FanMode, Map<number, FanTemperatureCodes>>;
const fanSpeedSettleMs = 500;

function readFanSpeedCodes(
  value: unknown,
  allowedModes: number[],
  minTemperature: number,
  maxTemperature: number,
  tempStepSize: number,
): { codes: FanSpeedCodes; speeds: number[]; hasAuto: boolean } | undefined {
  if (value === undefined) return undefined;
  const asMap = (input: unknown, name: string): Record<string, unknown> => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error(`${name} must be an object`);
    return input as Record<string, unknown>;
  };
  const modeValues: Record<FanMode, number> = { heat: 1, cool: 2, auto: 3 };
  const modes = asMap(value, 'fanSpeedCodes');
  const codes: FanSpeedCodes = new Map();
  const allSpeeds = new Set<number>();
  let hasAuto = false;
  for (const [modeKey, modeValue] of Object.entries(modes)) {
    if (!['heat', 'cool', 'auto'].includes(modeKey)) throw new Error(`Unsupported fanSpeedCodes mode "${modeKey}"`);
    const mode = modeKey as FanMode;
    if (!allowedModes.includes(modeValues[mode])) throw new Error(`fanSpeedCodes.${mode} conflicts with allowed AC modes`);
    const temperatures = asMap(modeValue, `fanSpeedCodes.${mode}`);
    const byTemperature = new Map<number, FanTemperatureCodes>();
    for (const [temperatureKey, temperatureValue] of Object.entries(temperatures)) {
      const temperature = Number(temperatureKey);
      if (!Number.isFinite(temperature) || temperature < minTemperature || temperature > maxTemperature
        || Math.abs((temperature - minTemperature) / tempStepSize - Math.round((temperature - minTemperature) / tempStepSize)) > 0.000001) {
        throw new Error(`Invalid fanSpeedCodes.${mode} temperature "${temperatureKey}"`);
      }
      if (byTemperature.has(temperature)) throw new Error(`Duplicate fanSpeedCodes.${mode} temperature "${temperatureKey}"`);
      const entries = asMap(temperatureValue, `fanSpeedCodes.${mode}.${temperatureKey}`);
      const speeds: { speed: number; code: unknown }[] = [];
      let auto: unknown;
      for (const [key, code] of Object.entries(entries)) {
        if (key === 'auto') {
          compileCommands(code);
          auto = code;
          hasAuto = true;
          continue;
        }
        if (!/^(?:[1-9][0-9]?|100)$/.test(key)) {
          throw new Error(`fanSpeedCodes.${mode}.${temperatureKey} keys must be auto or percentages 1 through 100`);
        }
        compileCommands(code);
        const speed = Number(key);
        allSpeeds.add(speed);
        speeds.push({ speed, code });
      }
      if (!speeds.length) throw new Error(`fanSpeedCodes.${mode}.${temperatureKey} requires at least one speed code`);
      speeds.sort((a, b) => a.speed - b.speed);
      byTemperature.set(temperature, { auto, speeds });
    }
    if (!byTemperature.size) throw new Error(`fanSpeedCodes.${mode} requires at least one temperature`);
    codes.set(mode, byTemperature);
  }
  if (!codes.size) throw new Error('fanSpeedCodes requires at least one mode');
  return { codes, speeds: [...allSpeeds].sort((a, b) => a - b), hasAuto };
}

export class AirConditionerAccessory extends TimedAccessory {
  private service: Service;
  private fanService?: Service;
  private autoFanService?: Service;
  private fanSpeedCodes?: FanSpeedCodes;
  private fanSpeedValues: number[] = [];
  private fanStepSize = 1;
  private fanSpeed = 100;
  private targetFanState = 0;
  private hasAutoFanState = false;
  private currentHeatingCoolingState: number | undefined = 0;
  private targetHeatingCoolingState: number = 0;
  private targetTemperature: number;
  private readonly stateFeedback?: MQTTSensor;
  private readonly source: SensorSource;
  private readonly battery: BatteryStatus;
  private readonly pollInterval: number;
  private humidityService?: Service;
  private minTemperature: number;
  private maxTemperature: number;
  private readonly allowedModes: number[];
  private lastMode: number;
  private readonly autoHeat?: number;
  private readonly autoCool?: number;
  private readonly ambientMinimum: number;
  private readonly autoSwitchName?: string;
  private ambientOwned = false;
  private ambientAllowedAt = 0;
  private gateIssue?: string;

  constructor(platform: BroadlinkRMPlatform, accessory: PlatformAccessory) {
    super(platform, accessory);
    this.setupHistory();

    this.minTemperature = this.config.minTemperature ?? 16;
    this.maxTemperature = this.config.maxTemperature ?? 30;
    this.targetTemperature = this.config.heatOnly || this.config.defaultMode === 'heat'
      ? this.config.defaultHeatTemperature ?? 24 : this.config.defaultMode === 'auto'
        ? this.config.defaultAutoTemperature ?? this.config.defaultCoolTemperature ?? 24 : this.config.defaultCoolTemperature ?? 24;
    const step = this.config.tempStepSize ?? 1;
    const aligned = (value: number) => Math.abs((value - this.minTemperature) / step - Math.round((value - this.minTemperature) / step)) < 0.000001;
    if (![this.minTemperature, this.maxTemperature, this.targetTemperature, step].every(value => typeof value === 'number' && Number.isFinite(value))
      || this.minTemperature < -270 || this.maxTemperature > 100 || this.minTemperature >= this.maxTemperature
      || step <= 0 || step > this.maxTemperature - this.minTemperature
      || this.targetTemperature < this.minTemperature || this.targetTemperature > this.maxTemperature || !aligned(this.targetTemperature)) throw new Error('Invalid Thermostat temperature configuration');
    if (this.config.persistState !== undefined && typeof this.config.persistState !== 'boolean') throw new Error('persistState must be a boolean');
    const savedState = this.config.persistState === false ? undefined : accessory.context.broadlinkRMState;
    const saved = savedState?.targetTemperature;
    if (typeof saved === 'number' && Number.isFinite(saved) && saved >= this.minTemperature && saved <= this.maxTemperature
      && Math.abs((saved - this.minTemperature) / step - Math.round((saved - this.minTemperature) / step)) < 0.000001) {
      this.targetTemperature = saved;
    }
    this.validatePowerTimers();
    this.seconds(this.config.onDelay, 0.3);
    this.seconds(this.config.modeChangeDelay, 0.25);
    if (this.config.heatOnly && this.config.coolOnly) throw new Error('Choose heatOnly or coolOnly');
    this.allowedModes = this.config.heatOnly ? [0, 1] : this.config.coolOnly ? [0, 2] : [0, 1, 2];
    const data = this.config.data || {};
    const hasDeviceAuto = data.auto !== undefined || Object.keys(data).some(key => /^auto-?\d/.test(key)
      || /^temperature/.test(key) && data[key]?.['pseudo-mode'] === 'auto');
    if (!this.config.heatOnly && !this.config.coolOnly && hasDeviceAuto) this.allowedModes.push(3);
    const names: Record<string, number> = { heat: 1, cool: 2, auto: 3 };
    this.lastMode = this.config.defaultMode !== undefined ? names[this.config.defaultMode] : this.config.heatOnly ? 1 : 2;
    if (this.config.defaultMode !== undefined && !['heat', 'cool', 'auto'].includes(this.config.defaultMode)) throw new Error('Unsupported defaultMode');
    if (!this.allowedModes.includes(this.lastMode) && !(this.lastMode === 3 && this.config.replaceAutoMode)) throw new Error('defaultMode conflicts with allowed AC modes');
    if (this.config.replaceAutoMode !== undefined && (!['heat', 'cool'].includes(this.config.replaceAutoMode)
      || !this.allowedModes.includes(this.config.replaceAutoMode === 'heat' ? 1 : 2))) throw new Error('Invalid replaceAutoMode');
    if (this.lastMode === 3 && this.config.replaceAutoMode) this.lastMode = this.config.replaceAutoMode === 'heat' ? 1 : 2;
    const validSavedMode = (value: unknown): number | undefined => {
      // A newly configured Auto replacement does not prove that a previously
      // running device Auto mode changed physically. Fall back to Off instead.
      if (value === 3 && this.config.replaceAutoMode) return undefined;
      return typeof value === 'number' && Number.isInteger(value) && this.allowedModes.includes(value) ? value : undefined;
    };
    const restoredMode = validSavedMode(savedState?.targetHeatingCoolingState);
    const restoredLastMode = validSavedMode(savedState?.lastMode);
    if (restoredLastMode !== undefined && restoredLastMode !== 0) this.lastMode = restoredLastMode;
    if (restoredMode !== undefined) {
      this.targetHeatingCoolingState = restoredMode;
      this.currentHeatingCoolingState = restoredMode === 3 ? undefined : restoredMode;
      if (restoredMode !== 0) this.lastMode = restoredMode;
    }
    const fanCodes = readFanSpeedCodes(this.config.fanSpeedCodes, this.allowedModes, this.minTemperature, this.maxTemperature, step);
    if (fanCodes) {
      this.fanSpeedCodes = fanCodes.codes;
      this.fanSpeedValues = fanCodes.speeds;
      this.hasAutoFanState = fanCodes.hasAuto;
      this.fanStepSize = this.config.fanStepSize ?? 1;
      if (typeof this.fanStepSize !== 'number' || !Number.isFinite(this.fanStepSize)
        || this.fanStepSize < 1 || this.fanStepSize > 100) throw new Error('Invalid fanStepSize');
      const configuredSpeed = this.config.defaultRotationSpeed ?? 100;
      if (typeof configuredSpeed !== 'number' || !Number.isFinite(configuredSpeed) || configuredSpeed < 0 || configuredSpeed > 100) {
        throw new Error('Invalid defaultRotationSpeed');
      }
      this.fanSpeed = this.fanSpeedValues.length
        ? this.closestFanSpeed(configuredSpeed, this.fanSpeedValues)
        : configuredSpeed;
      const savedSpeed = savedState?.targetRotationSpeed;
      if (typeof savedSpeed === 'number' && this.fanSpeedValues.includes(savedSpeed)) this.fanSpeed = savedSpeed;
      const savedFanState = savedState?.targetFanState;
      if (this.hasAutoFanState && (savedFanState === 0 || savedFanState === 1)) this.targetFanState = savedFanState;
    }
    for (const key of ['defaultHeatTemperature', 'defaultCoolTemperature', 'defaultAutoTemperature']) {
      const value = this.config[key];
      if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value) || value < this.minTemperature || value > this.maxTemperature || !aligned(value))) throw new Error(`Invalid ${key}`);
    }
    this.autoHeat = this.config.autoHeatTemperature;
    this.autoCool = this.config.autoCoolTemperature;
    for (const [mode, value] of [[1, this.autoHeat], [2, this.autoCool]] as const) {
      if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value) || value < -270 || value > 100
        || !this.allowedModes.includes(mode))) throw new Error('Invalid ambient threshold or unsupported ambient mode');
    }
    if (this.autoHeat !== undefined && this.autoCool !== undefined && this.autoHeat >= this.autoCool) throw new Error('autoHeatTemperature must be below autoCoolTemperature');
    if (this.hasAmbientAutomation && this.config.pseudoDeviceTemperature !== undefined) throw new Error('Ambient automation requires measured temperature, not pseudoDeviceTemperature');
    this.ambientMinimum = this.seconds(this.config.minimumAutoOnOffDuration ?? this.config.autoMinimumDuration, 120) * 1000;
    this.autoSwitchName = this.config.autoSwitchName ?? this.config.autoSwitch;
    if (this.autoSwitchName !== undefined && (typeof this.autoSwitchName !== 'string' || !this.autoSwitchName.trim())) throw new Error('Invalid autoSwitchName');
    if (this.config.fallbackToDefaultTemperature !== undefined && ![false, true, 'legacy'].includes(this.config.fallbackToDefaultTemperature)) throw new Error('Invalid fallbackToDefaultTemperature policy');
    if (this.config.heatTemperature !== undefined && (typeof this.config.heatTemperature !== 'number' || !Number.isFinite(this.config.heatTemperature)
      || this.config.heatTemperature < -270 || this.config.heatTemperature > 100)) throw new Error('Invalid heatTemperature');
    const displayUnits = String(this.config.units ?? 'c').toLowerCase();
    if (!['c', 'f'].includes(displayUnits)) throw new Error('units must be c or f');
    const feedback = this.config.stateFeedback;
    if (feedback !== undefined) {
      if (!feedback || typeof feedback !== 'object' || Array.isArray(feedback)) throw new Error('stateFeedback must be an object');
      this.stateFeedback = new MQTTSensor({ ...feedback, type: 'mode' });
    }
    this.source = new SensorSource(this.config, () => this.getDevice());
    this.pollInterval = this.seconds(this.config.sensorPollInterval ?? this.config.temperatureUpdateFrequency, 60);

    // Use Thermostat service
    this.service =
      this.accessory.getService(this.platform.Service.Thermostat) ||
      this.accessory.addService(this.platform.Service.Thermostat, this.name);
    this.setupFanService();

    // Current Heating Cooling State
    this.service
      .getCharacteristic(this.platform.Characteristic.CurrentHeatingCoolingState)
      .onGet(this.getCurrentHeatingCoolingState.bind(this));

    // Target Heating Cooling State
    const targetStateChar = this.service
      .getCharacteristic(this.platform.Characteristic.TargetHeatingCoolingState)
      .onGet(this.getTargetHeatingCoolingState.bind(this))
      .onSet(value => {
        this.log.info?.(`[${this.name}] HomeKit mode request: ${this.modeLabel(Number(value))}`);
        return this.serialize(async () => { await this.setTargetHeatingCoolingState(value); this.manualOverride(); this.deferDisplay(); });
      });

    const advertisedModes = !this.config.coolOnly && this.config.replaceAutoMode
      ? [...new Set([...this.allowedModes, 3])] : this.allowedModes;
    // Keep numeric bounds aligned with the advertised modes. Leaving the HAP
    // default maximum of Auto (3) advertises an unsupported upper bound for
    // fixed-mode ACs, even when validValues excludes Auto.
    targetStateChar.setProps({ minValue: Math.min(...advertisedModes), maxValue: Math.max(...advertisedModes), validValues: advertisedModes });

    // Target Temperature
    this.service
      .getCharacteristic(this.platform.Characteristic.TargetTemperature)
      .updateValue(this.targetTemperature)
      .setProps({
        minValue: this.minTemperature,
        maxValue: this.maxTemperature,
        minStep: this.config.tempStepSize ?? 1,
      })
      .onGet(this.getTargetTemperature.bind(this))
      .onSet(value => {
        this.log.info?.(`[${this.name}] HomeKit target temperature request: ${value} C`);
        return this.serialize(async () => { await this.setTargetTemperature(value); this.manualOverride(); this.deferDisplay(); });
      });

    // Current Temperature
    this.service
      .getCharacteristic(this.platform.Characteristic.CurrentTemperature)
      .setProps({
        minValue: -270,
        maxValue: 100,
        minStep: 0.1,
      })
      .onGet(this.getCurrentTemperature.bind(this));

    // Temperature Display Units
    this.service
      .getCharacteristic(this.platform.Characteristic.TemperatureDisplayUnits)
      .setValue(displayUnits === 'f' ? this.platform.Characteristic.TemperatureDisplayUnits.FAHRENHEIT : this.platform.Characteristic.TemperatureDisplayUnits.CELSIUS)
      .onGet(() => displayUnits === 'f' ? this.platform.Characteristic.TemperatureDisplayUnits.FAHRENHEIT : this.platform.Characteristic.TemperatureDisplayUnits.CELSIUS);

    // Initial values
    this.publishActivity();
    this.service.updateCharacteristic(
      this.platform.Characteristic.TargetHeatingCoolingState,
      this.targetHeatingCoolingState,
    );
    this.service.updateCharacteristic(
      this.platform.Characteristic.TargetTemperature,
      this.targetTemperature,
    );
    this.service.updateCharacteristic(
      this.platform.Characteristic.CurrentTemperature,
      new Error('Waiting for a sensor reading'),
    );
    this.publishFanControls();

    this.humidityService = accessory.getService(platform.Service.HumiditySensor);
    if ((this.config.noHumidity || this.source.temperatureOnly) && this.humidityService) { accessory.removeService(this.humidityService); this.humidityService = undefined; }
    this.battery = new BatteryStatus(platform, accessory, this.source);
    this.source.onUpdate(quantity => {
      if (quantity !== 'battery') this.schedule('mqtt-update', 0, () => this.pollSensors());
    });
    if (this.pollInterval > 0) this.schedule('sensors', 0, () => this.pollSensors());
    this.stateFeedback?.onUpdate(quantity => {
      if (quantity === 'mode') this.schedule('state-feedback', 0, () => this.syncObservedMode());
    });
  }

  private async syncObservedMode(): Promise<void> {
    let mode: number | undefined;
    try { mode = this.stateFeedback?.read('mode'); }
    catch { return; }
    if (mode === undefined || !this.allowedModes.includes(mode) || mode === 3 && this.config.replaceAutoMode
      || mode === this.targetHeatingCoolingState) return;
    this.log.info?.(`[${this.name}] External state reported ${this.modeLabel(mode)}.`);
    this.manualOverride();
    this.cancelTimer('power-auto');
    this.commitMode(mode);
    this.saveState();
  }

  private deferDisplay(): void {
    // HAP caches the incoming write after onSet resolves; publish normalized values afterward.
    this.schedule('state-ui', 0, async () => {
      this.service.updateCharacteristic(this.platform.Characteristic.TargetHeatingCoolingState, this.targetHeatingCoolingState);
      this.service.updateCharacteristic(this.platform.Characteristic.TargetTemperature, this.targetTemperature);
      this.publishFanControls();
    });
  }

  private setupFanService(): void {
    const C = this.platform.Characteristic;
    if (!this.fanSpeedCodes) {
      const previous = this.accessory.getService(this.platform.Service.Fanv2);
      if (previous) this.accessory.removeService(previous);
      return;
    }
    const service = this.accessory.getService(this.platform.Service.Fanv2)
      || this.accessory.addService(this.platform.Service.Fanv2, `${this.name} Fan`);
    this.service.addLinkedService(service);
    this.fanService = service;
    service.getCharacteristic(C.Active).onGet(() => this.targetHeatingCoolingState === 0 ? 0 : 1)
      .onSet(value => this.serialize(async () => {
        const active = Number(value);
        if (![0, 1].includes(active)) throw new Error('Invalid AC fan active state');
        const current = this.targetHeatingCoolingState === 0 ? 0 : 1;
        if (active === current) return;
        await this.setTargetHeatingCoolingState(active
          ? this.lastMode || (this.config.heatOnly ? 1 : 2)
          : 0);
      }));
    if (this.fanSpeedValues.length) {
      const rotationSpeed = service.getCharacteristic(C.RotationSpeed)
        .setProps({ minValue: this.fanSpeedValues[0], maxValue: this.fanSpeedValues[this.fanSpeedValues.length - 1], minStep: this.fanStepSize })
        .onGet(() => this.fanSpeed)
        .onSet(value => this.scheduleFanSpeed(value));
      this.log.info?.(`[${this.name}] Fan controls advertise ${rotationSpeed.props.minValue}-${rotationSpeed.props.maxValue}% `
        + `in ${rotationSpeed.props.minStep}% steps; Auto ${this.hasAutoFanState ? 'available' : 'unavailable'}.`);
    } else if (service.testCharacteristic(C.RotationSpeed)) {
      service.removeCharacteristic(service.getCharacteristic(C.RotationSpeed));
    }
    if (this.hasAutoFanState) {
      service.getCharacteristic(C.TargetFanState)
        .setProps({ validValues: [C.TargetFanState.MANUAL, C.TargetFanState.AUTO] })
        .onGet(() => this.targetFanState)
        .onSet(value => this.requestTargetFanState(value));
      const autoFanService = this.accessory.getServiceById(this.platform.Service.Switch, 'fan-auto')
        || this.accessory.addService(this.platform.Service.Switch, `${this.name} Fan Auto`, 'fan-auto');
      this.service.addLinkedService(autoFanService);
      this.autoFanService = autoFanService;
      autoFanService.getCharacteristic(C.On).onGet(() => this.targetFanState === C.TargetFanState.AUTO)
        .onSet(value => this.requestTargetFanState(Number(value)
          ? C.TargetFanState.AUTO : C.TargetFanState.MANUAL));
    } else if (service.testCharacteristic(C.TargetFanState)) {
      service.removeCharacteristic(service.getCharacteristic(C.TargetFanState));
      const autoFanService = this.accessory.getServiceById(this.platform.Service.Switch, 'fan-auto');
      if (autoFanService) this.accessory.removeService(autoFanService);
    }
  }

  private publishFanControls(): void {
    if (!this.fanService) return;
    const C = this.platform.Characteristic;
    this.fanService.updateCharacteristic(C.Active, this.targetHeatingCoolingState === 0 ? 0 : 1);
    if (this.fanService.testCharacteristic(C.RotationSpeed)) {
      this.fanService.updateCharacteristic(C.RotationSpeed, this.fanSpeed);
    }
    if (this.fanService.testCharacteristic(C.TargetFanState)) {
      this.fanService.updateCharacteristic(C.TargetFanState, this.targetFanState);
    }
    if (this.autoFanService) this.autoFanService.updateCharacteristic(C.On, this.targetFanState === C.TargetFanState.AUTO);
  }

  private getCurrentHeatingCoolingState(): CharacteristicValue {
    if (this.currentHeatingCoolingState === undefined) throw new Error('Device Auto activity is unavailable');
    return this.currentHeatingCoolingState;
  }

  private getTargetHeatingCoolingState(): CharacteristicValue {
    return this.targetHeatingCoolingState;
  }

  private modeLabel(state: number): string {
    return ['Off', 'Heat', 'Cool', 'Auto'][state] ?? String(state);
  }

  private async setTargetHeatingCoolingState(value: CharacteristicValue, ambient = false): Promise<void> {
    let state = Number(value);
    if (state === 3 && !this.config.coolOnly && this.config.replaceAutoMode) state = this.config.replaceAutoMode === 'heat' ? 1 : 2;
    if (!this.allowedModes.includes(state)) throw new Error('Unsupported Thermostat mode');
    if (state === this.targetHeatingCoolingState && !this.resend) {
      this.log.info?.(`[${this.name}] Mode already ${this.modeLabel(state)}; duplicate request skipped.`);
      return;
    }
    if (state === 0) {
      const data = this.config.data || {};
      const off = this.currentHeatingCoolingState === 2 && data.offDryMode !== undefined ? data.offDryMode : data.off;
      if (!off) throw new Error('No IR/RF off code configured');
      await this.sendCode(off);
      this.log.info?.(`[${this.name}] Broadlink acknowledged Off command.`);
      this.cancelTimer('state-feedback');
      this.commitMode(0);
      this.saveState();
    } else {
      const entering = state !== this.targetHeatingCoolingState;
      const temp = entering && this.config.resetTemperatureOnModeChange ? this.modeDefault(state) : this.targetTemperature;
      await this.applyTemperature(state, temp, entering, ambient);
    }
    this.armPowerTimer();
  }

  private get resend(): boolean { return this.config.allowResend ?? this.config.preventResendHex === false; }

  private modeDefault(state: number): number {
    return state === 1 ? this.config.defaultHeatTemperature ?? this.targetTemperature
      : state === 3 ? this.config.defaultAutoTemperature ?? this.targetTemperature
        : this.config.defaultCoolTemperature ?? this.targetTemperature;
  }

  private commitMode(state: number): void {
    this.targetHeatingCoolingState = state;
    this.currentHeatingCoolingState = state === 3 ? undefined : state;
    if (state === 0 || state === 3) this.ambientOwned = false;
    if (state) this.lastMode = state;
    this.service.updateCharacteristic(this.platform.Characteristic.TargetHeatingCoolingState, state);
    this.publishActivity();
    this.publishFanControls();
  }

  private publishActivity(): void {
    const type = this.platform.Characteristic.CurrentHeatingCoolingState;
    if (this.currentHeatingCoolingState === undefined) this.service.updateCharacteristic(type, new Error('Device Auto activity is unavailable'));
    else this.service.updateCharacteristic(type, this.currentHeatingCoolingState);
  }

  private armPowerTimer(): void {
    this.automaticPower(this.targetHeatingCoolingState !== 0, on => this.setTargetHeatingCoolingState(on ? this.lastMode : 0));
  }

  private async applyTemperature(state: number, temperature: number, entering: boolean, ambient = false): Promise<void> {
    const data = this.config.data || {};
    const name = state === 1 ? 'heat' : state === 3 ? 'auto' : 'cool';
    const selected = selectTemperatureCode(this.config, name, temperature, this.targetTemperature);
    const temp = selected?.temperature ?? temperature;
    const entry = selected?.code;
    const mode = entry && typeof entry === 'object' ? (entry as Record<string, unknown>)['pseudo-mode'] : undefined;
    if (mode !== undefined) {
      if (typeof mode !== 'string' || !['heat', 'cool', 'auto'].includes(mode) || !this.allowedModes.includes(mode === 'heat' ? 1 : mode === 'auto' ? 3 : 2)) throw new Error('Unsupported temperature pseudo-mode');
      if (ambient && (mode === 'heat' ? 1 : mode === 'auto' ? 3 : 2) !== state) throw new Error('Ambient command metadata conflicts with the requested mode');
    }
    const selectedMode = mode === 'heat' || mode === 'cool' || mode === 'auto' ? mode : name;
    const fanCommand = this.fanSpeedCodes
      ? this.selectFanCommand(selectedMode, temp, this.targetFanState, this.fanSpeed)
      : undefined;
    const commands: unknown[] = [];
    if (fanCommand) {
      if (this.targetHeatingCoolingState === 0 && (this.config.turnOnWhenOff ?? this.config.sendOnWhenOff)) {
        if (!data.on) throw new Error('turnOnWhenOff requires data.on');
        commands.push({ data: data.on, pause: this.seconds(this.config.onDelay, 0.3) });
      }
      commands.push(fanCommand.code);
    } else {
      if (this.targetHeatingCoolingState === 0 && (this.config.turnOnWhenOff ?? this.config.sendOnWhenOff)) {
        if (!data.on) throw new Error('turnOnWhenOff requires data.on');
        commands.push({ data: data.on, pause: this.seconds(this.config.onDelay, 0.3) });
      }
      if (entering && data[name]) commands.push({ data: data[name], pause: entry !== undefined ? this.seconds(this.config.modeChangeDelay, 0.25) : 0 });
      if (entry !== undefined) commands.push(entry);
      else if (!entering || !data[name]) {
        if (!entering || !data.on) throw new Error(`No IR/RF code configured for ${name}${temp} or temperature${temp}`);
        if (!commands.length) commands.push(data.on);
      }
    }
    await this.sendCommands(compileCommandPlan(commands));
    this.log.info?.(`[${this.name}] Broadlink acknowledged ${this.modeLabel(state)} command at ${temp} C.`);
    this.cancelTimer('state-feedback');
    this.commitMode(mode === 'heat' ? 1 : mode === 'cool' ? 2 : mode === 'auto' ? 3 : state);
    this.targetTemperature = temp;
    this.service.updateCharacteristic(this.platform.Characteristic.TargetTemperature, temp);
    if (fanCommand && this.targetFanState === this.platform.Characteristic.TargetFanState.MANUAL) {
      this.fanSpeed = fanCommand.speed;
    }
    this.publishFanControls();
    this.saveState();
  }

  private getTargetTemperature(): CharacteristicValue {
    return this.targetTemperature;
  }

  private saveState(): void {
    if (this.config.persistState === false) return;
    const state: Record<string, unknown> = {
      targetTemperature: this.targetTemperature,
      targetHeatingCoolingState: this.targetHeatingCoolingState,
      lastMode: this.lastMode,
    };
    if (this.fanSpeedCodes) state.targetRotationSpeed = this.fanSpeed;
    if (this.hasAutoFanState) state.targetFanState = this.targetFanState;
    this.accessory.context.broadlinkRMState = state;
    this.platform.updateAccessoryContext(this.accessory);
  }

  private closestFanSpeed(requested: number, speeds: number[]): number {
    return speeds.reduce((best, speed) =>
      Math.abs(speed - requested) < Math.abs(best - requested) ? speed : best);
  }

  private selectFanCommand(mode: FanMode, temperature: number, fanState: number, requestedSpeed: number): { code: unknown; speed: number } {
    const configured = [...(this.fanSpeedCodes?.get(mode)?.entries() || [])]
      .find(([candidate]) => Math.abs(candidate - temperature) < 0.000001)?.[1];
    if (!configured) throw new Error(`[${this.name}] No fan speed codes configured for ${mode}${temperature}`);
    if (fanState === this.platform.Characteristic.TargetFanState.AUTO) {
      if (configured.auto === undefined) throw new Error(`[${this.name}] No Auto fan code configured for ${mode}${temperature}`);
      return { code: configured.auto, speed: requestedSpeed };
    }
    if (!configured.speeds.length) throw new Error(`[${this.name}] No fan speed codes configured for ${mode}${temperature}`);
    const selected = configured.speeds.reduce((best, entry) =>
      Math.abs(entry.speed - requestedSpeed) < Math.abs(best.speed - requestedSpeed) ? entry : best);
    return selected;
  }

  private activeFanMode(): FanMode {
    const state = this.targetHeatingCoolingState || this.lastMode;
    return state === 1 ? 'heat' : state === 3 ? 'auto' : 'cool';
  }

  private scheduleFanSpeed(value: CharacteristicValue): void {
    const requested = Number(value);
    const min = this.fanSpeedValues[0];
    const max = this.fanSpeedValues[this.fanSpeedValues.length - 1];
    if (!Number.isFinite(requested) || requested < min || requested > max) {
      throw new Error(`AC fan speed must be between ${min} and ${max}`);
    }
    this.schedule('fan-speed', fanSpeedSettleMs, async () => {
      try { await this.setFanSpeed(requested); }
      finally { this.publishFanControls(); }
    });
  }

  private requestTargetFanState(value: CharacteristicValue): Promise<void> {
    const target = Number(value);
    const C = this.platform.Characteristic;
    if (![C.TargetFanState.MANUAL, C.TargetFanState.AUTO].includes(target)) {
      return this.serialize(() => this.setTargetFanState(value));
    }
    this.cancelTimer('fan-speed');
    return this.serialize(async () => {
      try { await this.setTargetFanState(value); }
      finally { this.publishFanControls(); }
    });
  }

  private async setFanSpeed(requested: number): Promise<void> {
    const command = this.selectFanCommand(this.activeFanMode(), this.targetTemperature,
      this.platform.Characteristic.TargetFanState.MANUAL, requested);
    if (command.speed === this.fanSpeed
      && this.targetFanState === this.platform.Characteristic.TargetFanState.MANUAL && !this.resend) return;
    if (this.targetHeatingCoolingState !== 0) await this.sendCode(command.code);
    this.fanSpeed = command.speed;
    this.targetFanState = this.platform.Characteristic.TargetFanState.MANUAL;
    this.publishFanControls();
    this.saveState();
  }

  private async setTargetFanState(value: CharacteristicValue): Promise<void> {
    const target = Number(value);
    const C = this.platform.Characteristic;
    if (![C.TargetFanState.MANUAL, C.TargetFanState.AUTO].includes(target)) throw new Error('Invalid AC fan mode');
    if (target === C.TargetFanState.AUTO && !this.hasAutoFanState) throw new Error('No Auto fan codes configured');
    if (target === this.targetFanState && !this.resend) return;
    const command = this.selectFanCommand(this.activeFanMode(), this.targetTemperature, target, this.fanSpeed);
    if (this.targetHeatingCoolingState !== 0) await this.sendCode(command.code);
    if (target === C.TargetFanState.MANUAL) this.fanSpeed = command.speed;
    this.targetFanState = target;
    this.publishFanControls();
    this.saveState();
  }

  private async setTargetTemperature(value: CharacteristicValue): Promise<void> {
    const requested = Number(value);
    if (!Number.isFinite(requested) || requested < this.minTemperature || requested > this.maxTemperature) throw new Error('Thermostat temperature is outside the configured range');
    const step = this.config.tempStepSize ?? 1;
    const temp = Number(Math.min(this.maxTemperature, this.minTemperature + Math.round((requested - this.minTemperature) / step) * step).toFixed(6));
    if (temp === this.targetTemperature && !this.resend) {
      this.log.info?.(`[${this.name}] Target already ${temp} C; duplicate temperature request skipped.`);
      return;
    }
    if (this.targetHeatingCoolingState !== 0 || this.config.ignoreTemperatureWhenOff === false) {
      const resumed = this.lastMode === 3 && this.config.replaceAutoMode ? this.config.replaceAutoMode === 'heat' ? 1 : 2 : this.lastMode;
      await this.applyTemperature(this.targetHeatingCoolingState || resumed, temp, this.targetHeatingCoolingState === 0);
      this.armPowerTimer();
    } else {
      this.targetTemperature = temp;
      this.service.updateCharacteristic(this.platform.Characteristic.TargetTemperature, temp);
      this.saveState();
      this.log.info?.(`[${this.name}] Saved target ${temp} C while Off; no command sent.`);
    }
  }

  private get hasAmbientAutomation(): boolean { return this.autoHeat !== undefined || this.autoCool !== undefined; }

  private manualOverride(): void {
    this.ambientOwned = false;
    this.ambientAllowedAt = performance.now() + this.ambientMinimum;
  }

  private ambientSwitchEnabled(): boolean {
    if (!this.autoSwitchName) return true;
    const states = [...(this.platform.instances?.values() || [])]
      .filter((instance): instance is SwitchAccessory => instance instanceof SwitchAccessory)
      .map(instance => instance.automationState(this.autoSwitchName!))
      .filter((state): state is boolean => state !== undefined);
    const issue = states.length !== 1 ? 'Expected exactly one enabled switch/outlet for autoSwitchName' : undefined;
    if (issue && issue !== this.gateIssue) this.log.warn(`[${this.name}] ${issue}; ambient automation is blocked`);
    this.gateIssue = issue;
    return states.length === 1 && states[0];
  }

  private async evaluateAmbient(temperature: number): Promise<void> {
    if (!this.hasAmbientAutomation || this.disposed || this.targetHeatingCoolingState === 3
      || performance.now() < this.ambientAllowedAt || !this.ambientSwitchEnabled()) return;
    const desired = this.autoHeat !== undefined && temperature < this.autoHeat ? 1
      : this.autoCool !== undefined && temperature > this.autoCool ? 2 : this.ambientOwned ? 0 : undefined;
    if (desired === undefined || desired === this.targetHeatingCoolingState) return;
    try {
      await this.setTargetHeatingCoolingState(desired, true);
      this.ambientOwned = desired !== 0 && this.targetHeatingCoolingState !== 3;
    } finally {
      // Failed sends also wait before another fresh decision, avoiding tight retry loops.
      this.ambientAllowedAt = performance.now() + this.ambientMinimum;
    }
  }

  private async getCurrentTemperature(): Promise<number> {
    return this.readSensor(this.source, 'temperature');
  }

  private async pollSensors(): Promise<void> {
    const C = this.platform.Characteristic;
    try {
      let temperature: number | undefined;
      let humidity: number | undefined;
      try {
        temperature = await this.source.read('temperature');
        if (!this.disposed) this.service.updateCharacteristic(C.CurrentTemperature, temperature);
      } catch (error) {
        if (!this.disposed) this.service.updateCharacteristic(C.CurrentTemperature, error as Error);
      }
      if (temperature !== undefined) {
        try { await this.evaluateAmbient(temperature); }
        catch (error) { if (!this.disposed) this.log.error(`[${this.name}] Ambient command failed: ${(error as Error).message}`); }
      }
      if (!this.config.noHumidity && !this.source.temperatureOnly) {
        try {
          humidity = await this.source.read('humidity');
          if (this.disposed) return;
          this.humidityService ||= this.accessory.getService(this.platform.Service.HumiditySensor)
            || this.accessory.addService(this.platform.Service.HumiditySensor, `${this.name} Humidity`);
          this.humidityService.getCharacteristic(C.CurrentRelativeHumidity).onGet(() => this.readSensor(this.source, 'humidity'));
          this.humidityService.updateCharacteristic(C.CurrentRelativeHumidity, humidity);
        } catch (error) {
          if (!this.disposed) this.humidityService?.updateCharacteristic(C.CurrentRelativeHumidity, error as Error);
        }
      }
      // Legacy AC history records temperature and humidity together, and skips
      // the initial zero temperature placeholder.
      if (temperature !== undefined && temperature !== 0) {
        this.recordHistory({ temp: temperature, humidity: this.config.noHumidity ? undefined : humidity });
      }
    } finally {
      await this.battery.update();
      if (this.pollInterval > 0) this.schedule('sensors', this.pollInterval * 1000, () => this.pollSensors());
    }
  }

  public override dispose(): void {
    super.dispose();
    this.battery.dispose();
    this.source.dispose();
    this.stateFeedback?.dispose();
  }
}
