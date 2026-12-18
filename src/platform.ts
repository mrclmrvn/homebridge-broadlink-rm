import {
  API,
  DynamicPlatformPlugin,
  Logging,
  PlatformAccessory,
  PlatformConfig,
  Service,
  Characteristic,
} from 'homebridge';
import { IRScheduler } from './helpers/irScheduler';
import { ExternalStateStore } from './helpers/externalState';
import { consumeLearnIrRequest, publishLearnedCode, publishLearnIrStatus, type LearnIrStatus } from './helpers/learnedCode';
import { publishDeviceScanResult, takeDeviceScanRequests, updateDeviceCache } from './helpers/discoveredDevices';
import { PLATFORM_NAME, PLUGIN_NAME } from './settings';
import { DeviceManager } from './deviceManager';
import { createAccessoryInstance, BaseAccessory, LearnCodeAccessory } from './accessories';

const pluginVersion: string = require('../package.json').version;

export class BroadlinkRMPlatform implements DynamicPlatformPlugin {
  public readonly Service: typeof Service;
  public readonly Characteristic: typeof Characteristic;
  public readonly accessories: Map<string, PlatformAccessory> = new Map();
  public readonly instances: Map<string, BaseAccessory> = new Map();
  public readonly deviceManager: DeviceManager;
  public readonly irScheduler: IRScheduler;
  private stopped = false;
  private learnRequestTimer?: NodeJS.Timeout;
  private processingLearnRequest = false;
  private deviceUiTimer?: NodeJS.Timeout;
  private processingDeviceUi = false;
  private lastDeviceHeartbeat = 0;
  private lastDeviceUiError?: string;
  private readonly externalIds = new Set<string>();
  private externalStateStore?: ExternalStateStore;

  private externalStore(): ExternalStateStore {
    this.externalStateStore ||= new ExternalStateStore(this.api.user.storagePath(),
      `${PLUGIN_NAME}:${this.config._bridge?.username || this.config.name || PLATFORM_NAME}`);
    return this.externalStateStore;
  }

  constructor(
    public readonly log: Logging,
    public readonly config: PlatformConfig,
    public readonly api: API,
  ) {
    this.Service = this.api.hap.Service;
    this.Characteristic = this.api.hap.Characteristic;
    this.irScheduler = new IRScheduler(config.irCommandDelay, config.irDeviceGroupDelay);
    this.deviceManager = new DeviceManager(this.log, (devices, lastScan) => {
      if (this.api.user) updateDeviceCache(this.api.user.storagePath(), this.learnedCodeScope(), { devices, lastScan });
    });

    this.log.info(`[${PLATFORM_NAME}] Initializing Broadlink RM v5 platform...`);
    this.showWelcomeMessage();

    this.api.on('didFinishLaunching', async () => {
      await this.initDevicesAndAccessories();
    });

    this.api.on('shutdown', () => {
      this.stopped = true;
      if (this.learnRequestTimer) clearInterval(this.learnRequestTimer);
      if (this.deviceUiTimer) clearInterval(this.deviceUiTimer);
      for (const instance of this.instances.values()) instance.dispose();
      this.deviceManager.closeAll();
    });
  }

  private showWelcomeMessage(): void {
    if ((this.config as PlatformConfig & { hideWelcomeMessage?: boolean }).hideWelcomeMessage) {
      this.log.info(`Running Homebridge Broadlink RM Plugin version ${pluginVersion}`);
      return;
    }

    this.log.info('');
    this.log.info('**************************************************************************************************************');
    this.log.info(`** Welcome to version ${pluginVersion} of the Homebridge Broadlink RM Plugin!`);
    this.log.info('** ');
    this.log.info('** Find out what is in the latest release here: https://github.com/mrclmrvn/homebridge-broadlink-rm/blob/master/CHANGELOG.md');
    this.log.info('** ');
    this.log.info('** If you find this plugin useful, you can buy me a drink on PayPal to support its continued development: https://paypal.me/mrclmrvn');
    this.log.info('** ');
    this.log.info('**');
    this.log.info('** You can disable this message by adding "hideWelcomeMessage": true to the config.');
    this.log.info('**');
    this.log.info('**************************************************************************************************************');
    this.log.info('');
  }

  /**
   * Homebridge calls this for each cached accessory restored from disk on startup
   */
  public configureAccessory(accessory: PlatformAccessory): void {
    this.log.debug(`[${PLATFORM_NAME}] Restoring cached accessory: ${accessory.displayName} (${accessory.UUID})`);
    this.accessories.set(accessory.UUID, accessory);
  }

  /** Ask Homebridge to persist updated context without replaying accessory commands. */
  public updateAccessoryContext(accessory: PlatformAccessory): boolean {
    try {
      if (this.externalIds.has(accessory.UUID)) this.externalStore().write(accessory.UUID, accessory.context.broadlinkRMState);
      else this.api.updatePlatformAccessories([accessory]);
      return true;
    } catch {
      this.log.warn(`[${PLATFORM_NAME}] Could not persist state for "${accessory.displayName}"; it may be lost on restart.`);
      return false;
    }
  }

  /** Make the latest IR capture available to the Homebridge config UI. */
  public publishLearnedCode(code: string): void {
    publishLearnedCode(this.api.user.storagePath(), this.learnedCodeScope(), code);
  }

  /** Report when the RM has entered IR learn mode to the Homebridge config UI. */
  public publishLearnIrStatus(status: LearnIrStatus): void {
    publishLearnIrStatus(this.api.user.storagePath(), this.learnedCodeScope(), status);
  }

  private learnedCodeScope(): string {
    // The custom config UI sees the platform name, but child bridge IDs are
    // injected only into the runtime config. Use the shared visible name on
    // both sides so captures remain readable in the editor.
    return `${PLUGIN_NAME}:${this.config.name || PLATFORM_NAME}`;
  }

  private createInstance(accessory: PlatformAccessory): BaseAccessory | null {
    try {
      return createAccessoryInstance(this, accessory);
    } catch (error) {
      this.log.error(`[${PLATFORM_NAME}] Cannot configure "${accessory.displayName}": ${error instanceof Error ? error.message : error}`);
      return null;
    }
  }

  private async initDevicesAndAccessories(): Promise<void> {
    const configuredAccessories = Array.isArray(this.config.accessories) ? this.config.accessories : [];
    const configuredHosts = Array.isArray(this.config.hosts) ? this.config.hosts : [];
    if (configuredAccessories.length === 0 && configuredHosts.length === 0) {
      this.log.info(`[${PLATFORM_NAME}] No accessories or hosts configured; remaining idle until setup is complete.`);
      return;
    }

    // 1. Initialize statically declared hosts
    if (configuredHosts.length > 0) await this.deviceManager.initHosts(configuredHosts);

    // 2. Run UDP discovery if hosts are not configured or auto-discovery is enabled
    const disableDiscovery = this.config.disableDiscovery === true;
    if (!disableDiscovery) {
      this.log.info(`[${PLATFORM_NAME}] Discovering Broadlink devices on local network...`);
      await this.deviceManager.discover(3000);
    }
    if (this.stopped) return;
    if (!disableDiscovery) this.deviceManager.startRediscovery(this.config.rediscoveryInterval);

    // 3. Register and bind accessories from config
    const hasLearningAccessory = configuredAccessories.some((accessory: any) =>
      ['learn-ir', 'learn-code'].includes(String(accessory?.type || '').toLowerCase()));
    const platformOptions = this.config as PlatformConfig & {
      hideLearnButton?: boolean;
      hideScanFrequencyButton?: boolean;
    };
    const accessoriesToRegister = [...configuredAccessories];
    if (!hasLearningAccessory) {
      if (!platformOptions.hideLearnButton) {
        accessoriesToRegister.push({ name: 'Learn', type: 'learn-code' });
      }
      if (!platformOptions.hideScanFrequencyButton) {
        accessoriesToRegister.push({ name: 'Scan Frequency', type: 'learn-code', scanFrequency: true });
      }
    }
    const activeUUIDs = new Set<string>();
    const configuredUUIDs = new Set<string>();

    for (const accConfig of accessoriesToRegister) {
      if (!accConfig.name || !accConfig.type) {
        this.log.warn(`[${PLATFORM_NAME}] Skipping accessory missing "name" or "type"`);
        continue;
      }

      if (accConfig.disabled) {
        this.log.info(`[${PLATFORM_NAME}] Skipping disabled accessory: "${accConfig.name}"`);
        continue;
      }

      // Generate a deterministic UUID based on accessory name and host
      const uuidKey = `${accConfig.name}:${accConfig.host || 'default'}`;
      const uuid = this.api.hap.uuid.generate(uuidKey);
      // An external TV's UUID also determines its advertised HomeKit address.
      // Publishing it twice can reject asynchronously inside Homebridge.
      if (configuredUUIDs.has(uuid)) {
        this.log.warn(`[${PLATFORM_NAME}] Skipping duplicate accessory identity for "${accConfig.name}"; name and host must be unique.`);
        continue;
      }
      configuredUUIDs.add(uuid);
      if (['tv', 'television'].includes(String(accConfig.type).toLowerCase())) {
        // External TVs are recreated each launch; remove any older bridged cache entry.
        const cached = this.accessories.get(uuid);
        if (cached) {
          this.api.unregisterPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [cached]);
          this.accessories.delete(uuid);
        }
        const television = new this.api.platformAccessory(
          accConfig.name, uuid, this.api.hap.Categories.TELEVISION,
        );
        television.context.config = accConfig;
        this.externalIds.add(uuid);
        if (accConfig.persistState !== false && this.api.user) {
          try { television.context.broadlinkRMState = this.externalStore().read(uuid) ?? cached?.context.broadlinkRMState; }
          catch (error) { this.log.warn(`[${accConfig.name}] Could not load saved TV state: ${(error as Error).message}`); }
        }
        const instance = this.createInstance(television);
        if (instance) {
          this.api.publishExternalAccessories(PLUGIN_NAME, [television]);
          this.instances.set(uuid, instance);
        }
        continue;
      }
      const cached = this.accessories.get(uuid);
      const accessory = cached || new this.api.platformAccessory(accConfig.name, uuid);
      accessory.context.config = accConfig;
      const instance = this.createInstance(accessory);
      if (!instance) continue;
      activeUUIDs.add(uuid);
      if (cached) {
        this.log.info(`[${PLATFORM_NAME}] Restoring accessory: "${accConfig.name}"`);
        this.api.updatePlatformAccessories([accessory]);
      } else {
        this.log.info(`[${PLATFORM_NAME}] Registering new accessory: "${accConfig.name}"`);
        this.api.registerPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [accessory]);
        this.accessories.set(uuid, accessory);
      }
      this.instances.get(uuid)?.dispose();
      this.instances.set(uuid, instance);
    }

    // 4. Remove stale cached accessories that are no longer configured
    const staleAccessories: PlatformAccessory[] = [];
    for (const [uuid, accessory] of this.accessories.entries()) {
      if (!activeUUIDs.has(uuid)) {
        this.log.info(`[${PLATFORM_NAME}] Removing stale cached accessory: "${accessory.displayName}"`);
        staleAccessories.push(accessory);
        this.accessories.delete(uuid);
        this.instances.get(uuid)?.dispose();
        this.instances.delete(uuid);
      }
    }

    if (staleAccessories.length > 0) {
      this.api.unregisterPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, staleAccessories);
    }

    this.log.info(`[${PLATFORM_NAME}] Platform ready with ${this.instances.size} active accessories.`);
    if (this.api.user) {
      void this.processDeviceUiRequests();
      this.deviceUiTimer = setInterval(() => void this.processDeviceUiRequests(), 500);
      this.deviceUiTimer.unref?.();
    }
    if ([...this.instances.values()].some(instance => instance instanceof LearnCodeAccessory)) {
      this.learnRequestTimer = setInterval(() => void this.processLearnIrRequest(), 250);
      this.learnRequestTimer.unref?.();
    }
  }

  private async processDeviceUiRequests(): Promise<void> {
    if (this.stopped || this.processingDeviceUi) return;
    this.processingDeviceUi = true;
    let requests: string[] = [];
    try {
      const storagePath = this.api.user.storagePath();
      const scope = this.learnedCodeScope();
      const now = Date.now();
      if (now - this.lastDeviceHeartbeat >= 10000) {
        updateDeviceCache(storagePath, scope, { runtimeSeen: now, discoveryDisabled: this.config.disableDiscovery === true });
        this.lastDeviceHeartbeat = now;
      }
      requests = takeDeviceScanRequests(storagePath, scope);
      this.lastDeviceUiError = undefined;
      if (!requests.length) return;
      const result = this.config.disableDiscovery === true
        ? { error: 'Discovery is disabled. Enable automatic discovery or enter a host manually.' }
        : await this.deviceManager.discover();
      for (const id of requests) publishDeviceScanResult(storagePath, scope, id, result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message !== this.lastDeviceUiError) this.log.warn(`[${PLATFORM_NAME}] Device picker error: ${message}`);
      this.lastDeviceUiError = message;
      for (const id of requests) {
        try { publishDeviceScanResult(this.api.user.storagePath(), this.learnedCodeScope(), id, { error: message }); }
        catch (publishError) {
          this.log.warn(`[${PLATFORM_NAME}] Could not report device scan result: ${publishError instanceof Error ? publishError.message : publishError}`);
        }
      }
    } finally {
      this.processingDeviceUi = false;
    }
  }

  private async processLearnIrRequest(): Promise<void> {
    if (this.stopped || this.processingLearnRequest) return;
    this.processingLearnRequest = true;
    try {
      const request = consumeLearnIrRequest(this.api.user.storagePath(), this.learnedCodeScope());
      if (!request) return;
      const accessory = [...this.accessories.values()].find(candidate => {
        const config = candidate.context.config;
        return config?.name === request.name
          && String(config?.host || '') === String(request.host || '')
          && config?.disabled !== true
          && ['learn-ir', 'learn-code'].includes(String(config?.type || '').toLowerCase())
          && config?.scanFrequency !== true;
      });
      const instance = accessory && this.instances.get(accessory.UUID);
      if (!(instance instanceof LearnCodeAccessory)) {
        this.publishLearnIrStatus('failed');
        this.log.warn(`[${PLATFORM_NAME}] UI requested IR learning for an accessory that is not active: "${request.name}".`);
        return;
      }
      if (request.action === 'stop') {
        instance.stopLearningFromUi();
        return;
      }
      if (!instance.startLearningFromUi()) {
        this.publishLearnIrStatus('failed');
        this.log.warn(`[${PLATFORM_NAME}] IR learning is already active for "${request.name}".`);
      }
    } catch (error) {
      this.log.warn(`[${PLATFORM_NAME}] Could not start IR learning from the config UI: ${error instanceof Error ? error.message : error}`);
    } finally {
      this.processingLearnRequest = false;
    }
  }
}

