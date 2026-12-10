import type { PlatformAccessory, Service } from 'homebridge';
import type { BroadlinkRMPlatform } from '../platform';
import { BaseAccessory } from './base';

export class LearnCodeAccessory extends BaseAccessory {
  private readonly service: Service;
  private controller?: AbortController;
  private disposed = false;
  private start?: NodeJS.Immediate;

  constructor(platform: BroadlinkRMPlatform, accessory: PlatformAccessory) {
    super(platform, accessory);
    this.service = accessory.getService(platform.Service.Switch) || accessory.addService(platform.Service.Switch, this.name);
    this.service.getCharacteristic(platform.Characteristic.On).onGet(() => Boolean(this.controller))
      .onSet(value => {
        if (!value) {
          this.stopLearning();
          return;
        }
        if (this.disposed) throw new Error('Accessory has shut down');
        this.startLearning();
      });
  }

  /** Start this accessory's existing IR capture flow from the config UI request. */
  public startLearningFromUi(): boolean {
    return this.startLearning(true);
  }

  /** Stop this accessory's active UI capture, if any. */
  public stopLearningFromUi(): void {
    this.stopLearning();
  }

  private startLearning(updateState = false): boolean {
    if (this.disposed) return false;
    if (this.controller) return false;
    const controller = this.controller = new AbortController();
    if (updateState) this.service.updateCharacteristic(this.platform.Characteristic.On, true);
    // Let HomeKit acknowledge On before any immediate learning failure resets it.
    this.start = setImmediate(() => {
      this.start = undefined;
      if (!this.disposed) void this.learn(controller, updateState);
    });
    return true;
  }

  private stopLearning(): void {
    this.controller?.abort();
    if (this.start) {
      clearImmediate(this.start);
      this.start = undefined;
      this.controller = undefined;
    }
  }

  private async learn(controller: AbortController, reportUiStatus = false): Promise<void> {
    try {
      const device = this.platform.deviceManager.getDevice(this.config.host);
      if (!device) {
        const host = this.config.host;
        throw new Error(host
          ? `No Broadlink device matched host "${host}". Check its IP or MAC against discovery or the configured hosts.`
          : 'No Broadlink device is registered. Check discovery or configure a static host.');
      }
      const rf = String(this.config.type).toLowerCase() === 'learn-rf' || this.config.scanFrequency === true;
      this.log.debug(`[${this.name}] Starting ${rf ? 'RF' : 'IR'} learning on ${device.host} (type 0x${device.devType.toString(16)})`);
      if (!rf) this.log.info(`[${this.name}] Press one IR remote button after the Broadlink enters learning mode`);
      const code = rf ? await device.learnRFData({ signal: controller.signal, onProgress: stage =>
        this.log.info(`[${this.name}] ${stage === 'frequency' ? 'Hold the RF remote button for frequency detection' : 'Release and press the button again to capture the RF code'}`) })
        : await device.learnData(30000, 1000, controller.signal, () => {
          if (!reportUiStatus) return;
          try { this.platform.publishLearnIrStatus('ready'); }
          catch (error) { this.log.warn(`[${this.name}] Could not report IR readiness to the config UI: ${error instanceof Error ? error.message : error}`); }
        });
      if (!this.disposed) {
        if (!rf) {
          try { this.platform.publishLearnedCode(code); }
          catch (error) { this.log.warn(`[${this.name}] Could not publish learned code to the config UI: ${error instanceof Error ? error.message : error}`); }
        }
        this.log.info(`[${this.name}] Learned hex code: ${code}`);
      }
    } catch (error) {
      if (!this.disposed && controller.signal.aborted) this.log.debug(`[${this.name}] Learning cancelled`);
      else if (!this.disposed) {
        if (reportUiStatus) {
          try { this.platform.publishLearnIrStatus('failed'); }
          catch (publishError) { this.log.warn(`[${this.name}] Could not report IR learning failure to the config UI: ${publishError instanceof Error ? publishError.message : publishError}`); }
        }
        this.log.warn(`[${this.name}] Learning stopped: ${error instanceof Error ? error.message : error}`);
      }
    } finally {
      this.controller = undefined;
      if (!this.disposed) this.service.updateCharacteristic(this.platform.Characteristic.On, false);
    }
  }

  public override dispose(): void {
    this.disposed = true;
    super.dispose();
    this.controller?.abort();
    if (this.start) clearImmediate(this.start);
    this.start = undefined;
  }
}
