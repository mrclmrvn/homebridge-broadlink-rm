import { PlatformAccessory, Service, Logging } from 'homebridge';
import type { BroadlinkRMPlatform } from '../platform';
import { RMDevice } from '../broadlink';
import { isIRCode } from '../helpers/irScheduler';
import { compileCommands, type CommandStep } from '../helpers/commands';
import type { SensorSource } from './sensorSource';
import { stateKind, type StateFields } from '../helpers/state';
import fakegatoHistory from 'fakegato-history';

const pluginVersion: string = require('../../package.json').version;

export abstract class BaseAccessory {
  protected readonly platform: BroadlinkRMPlatform;
  protected readonly accessory: PlatformAccessory;
  protected readonly config: Record<string, any>;
  protected readonly log: Logging;
  protected readonly name: string;
  private readonly irDeviceGroup?: string;
  private readonly commandShutdown = new AbortController();
  private stateFields: StateFields = {};
  private stateDirty = false;
  private historyService?: { addEntry(entry: Record<string, number>): void; log?: Logging };

  constructor(platform: BroadlinkRMPlatform, accessory: PlatformAccessory) {
    this.platform = platform;
    this.accessory = accessory;
    this.config = accessory.context.config || {};
    this.log = platform.log;
    this.name = this.config.name || accessory.displayName || 'Broadlink Accessory';
    if (this.config.persistState !== undefined && typeof this.config.persistState !== 'boolean') throw new Error('persistState must be a boolean');

    const group = this.config.irDeviceGroup;
    if (group !== undefined && typeof group !== 'string') throw new Error('irDeviceGroup must be a string');
    this.irDeviceGroup = group?.trim() || undefined;

    // Configure standard AccessoryInformation Service
    const infoService =
      this.accessory.getService(this.platform.Service.AccessoryInformation) ||
      this.accessory.addService(this.platform.Service.AccessoryInformation);

    infoService
      .setCharacteristic(this.platform.Characteristic.Manufacturer, 'Broadlink')
      .setCharacteristic(this.platform.Characteristic.Model, this.config.type || 'RM Accessory')
      .setCharacteristic(this.platform.Characteristic.SerialNumber, this.accessory.UUID)
      .setCharacteristic(this.platform.Characteristic.FirmwareRevision, pluginVersion);
  }

  /** Release accessory-owned resources on platform shutdown or removal. */
  public dispose(): void { this.commandShutdown.abort(); }

  /** Enable the legacy Eve history service for accessories with measurements. */
  protected setupHistory(options: { disableRepeatLastData?: boolean } = {}): void {
    if (this.config.noHistory === true) return;
    // Fakegato defines custom HAP classes at initialization. Homebridge's API
    // provides these at runtime; lightweight accessory fixtures may omit them.
    const hap = (this.platform.api as any)?.hap;
    const user = (this.platform.api as any)?.user;
    if (!hap?.Characteristic || !hap?.Service || !hap?.Formats || !hap?.Perms
      || typeof user?.storagePath !== 'function') return;
    const HistoryService = fakegatoHistory(this.platform.api as any) as any;
    // Preserve the legacy filename convention so existing history files are reused.
    const filename = `RMPro_${this.name.replace(' ', '-')}_persist.json`;
    const historyService = new HistoryService('room', this.accessory, { storage: 'fs', filename, ...options });
    historyService.log = this.log;
    this.historyService = historyService;
  }

  protected recordHistory(values: Record<string, number | undefined>): void {
    if (!this.historyService) return;
    const entry: Record<string, number> = { time: Math.round(Date.now() / 1000) };
    for (const [key, value] of Object.entries(values)) {
      if (typeof value === 'number' && Number.isFinite(value)) entry[key] = value;
    }
    if (Object.keys(entry).length > 1) this.historyService.addEntry(entry);
  }

  /** Register only explicitly validated settings; derived classes may add fields. */
  protected restoreState(fields: StateFields): void {
    Object.assign(this.stateFields, fields);
    if (this.config.persistState === false) return;
    const saved = this.accessory.context.broadlinkRMState;
    if (saved?.version !== 1 || saved.kind !== stateKind(this.config.type)
      || !saved.values || typeof saved.values !== 'object' || Array.isArray(saved.values)) return;
    const target = this as unknown as Record<string, unknown>;
    for (const [key, valid] of Object.entries(fields)) {
      if (Object.hasOwn(saved.values, key) && valid(saved.values[key], saved.values)) target[key] = structuredClone(saved.values[key]);
    }
  }

  protected persistState(): void {
    if (this.config.persistState === false || !Object.keys(this.stateFields).length) return;
    const target = this as unknown as Record<string, unknown>;
    const values: Record<string, unknown> = {};
    for (const [key, valid] of Object.entries(this.stateFields)) {
      if (valid(target[key], target)) values[key] = structuredClone(target[key]);
    }
    const snapshot = { version: 1, kind: stateKind(this.config.type), values };
    if (!this.stateDirty && JSON.stringify(snapshot) === JSON.stringify(this.accessory.context.broadlinkRMState)) return;
    this.accessory.context.broadlinkRMState = snapshot;
    this.stateDirty = this.platform.updateAccessoryContext(this.accessory) === false;
  }

  /** Expected sensor failures are a HAP status, rather than unhandled getter errors. */
  protected async readSensor(source: SensorSource, quantity: 'temperature' | 'humidity'): Promise<number> {
    try { return await source.read(quantity); }
    catch (error) {
      this.log.warn?.(`[${this.name}] ${quantity} unavailable: ${error instanceof Error ? error.message : String(error)}`);
      // HAP SERVICE_COMMUNICATION_FAILURE. Numeric statuses are supported by
      // every supported Homebridge version without importing a second HAP copy.
      throw -70402;
    }
  }

  /**
   * Resolve the Broadlink RM device for this accessory
   */
  protected getDevice(): RMDevice | undefined {
    const dev = this.platform.deviceManager.getDevice(this.config.host);
    if (!dev) {
      this.log.warn(`[${this.name}] No Broadlink device found for host: ${this.config.host || '(default)'}.`);
    }
    return dev;
  }

  /**
   * Send an IR or RF hex code
   */
  protected async sendCode(code: unknown): Promise<void> {
    await this.sendCommands(compileCommands(code));
  }

  protected async sendCommands(steps: readonly CommandStep[]): Promise<void> {
    const signal = this.commandShutdown.signal;
    if (signal.aborted) throw new Error('Accessory has shut down');
    const device = this.getDevice();
    if (!device) throw new Error(`Device unreachable or not found for host: ${this.config.host}`);
    for (const step of steps) {
      if (signal.aborted) throw new Error('Accessory has shut down');
      if ('delay' in step) {
        await new Promise<void>((resolve, reject) => {
          const aborted = () => { clearTimeout(timer); reject(new Error('Accessory has shut down')); };
          const timer = setTimeout(() => { signal.removeEventListener('abort', aborted); resolve(); }, step.delay * 1000);
          signal.addEventListener('abort', aborted, { once: true });
        });
      } else {
        try {
          const scheduler = this.platform.irScheduler;
          if (scheduler && isIRCode(step.code)) {
            await scheduler.send(device.macAddress, this.irDeviceGroup, signal, () => device.sendData(step.code));
          } else {
            await device.sendData(step.code);
          }
        } catch (error) { this.log.error(`[${this.name}] Code transmission failed`); throw error; }
        if (signal.aborted) throw new Error('Accessory has shut down');
      }
    }
    this.log.debug(`[${this.name}] Transmitted code to ${device.host}`);
  }
}
