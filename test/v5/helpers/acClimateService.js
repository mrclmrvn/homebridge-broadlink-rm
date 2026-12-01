function getACService(accessory, hap) {
  const heaterCooler = accessory.getService(hap.Service.HeaterCooler);
  const service = heaterCooler || accessory.getService(hap.Service.Thermostat);
  if (!heaterCooler || !service) return service;

  const config = accessory.context.config || {};
  const heatOnly = Boolean(config.heatOnly);
  const activeMode = heatOnly ? 1 : 2;
  const C = hap.Characteristic;
  return {
    UUID: service.UUID,
    getCharacteristic(type) {
      if (type === C.TargetHeatingCoolingState) {
        const characteristic = service.getCharacteristic(C.Active);
        return {
          props: { ...characteristic.props, minValue: 0, maxValue: activeMode, validValues: [0, activeMode] },
          get value() { return characteristic.value === C.Active.ACTIVE ? activeMode : 0; },
          async handleGetRequest() { return (await characteristic.handleGetRequest()) === C.Active.ACTIVE ? activeMode : 0; },
          async handleSetRequest(value, context) {
            if (value !== 0 && value !== activeMode) throw hap.HAPStatus.INVALID_VALUE_IN_REQUEST;
            return characteristic.handleSetRequest(value === 0 ? C.Active.INACTIVE : C.Active.ACTIVE, context);
          },
        };
      }
      if (type === C.TargetTemperature) {
        return service.getCharacteristic(heatOnly ? C.HeatingThresholdTemperature : C.CoolingThresholdTemperature);
      }
      if (type === C.CurrentHeatingCoolingState) {
        const characteristic = service.getCharacteristic(C.CurrentHeaterCoolerState);
        return {
          async handleGetRequest() {
            const current = await characteristic.handleGetRequest();
            return current === C.CurrentHeaterCoolerState.INACTIVE ? C.CurrentHeatingCoolingState.OFF
              : heatOnly ? C.CurrentHeatingCoolingState.HEAT : C.CurrentHeatingCoolingState.COOL;
          },
        };
      }
      return service.getCharacteristic(type);
    },
  };
}

module.exports = { getACService };
