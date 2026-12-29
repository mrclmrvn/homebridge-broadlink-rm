# Changelog
All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [5.0.21] — 2026-12-30

### Fixed

- Send only the settled AC fan speed while dragging the HomeKit slider, by
  [@mrclmrvn](https://github.com/mrclmrvn) in
  [#58](https://github.com/mrclmrvn/homebridge-broadlink-rm/pull/58).

## [5.0.20] — 2026-12-28

### Changed

- Remove the stale HeaterCooler humidity service while keeping live humidity on
  the HeaterCooler service, by [@malwcal](https://github.com/malwcal) in
  [#56](https://github.com/mrclmrvn/homebridge-broadlink-rm/pull/56).
- Document the Apple Home temperature range cache workaround, by
  [@malwcal](https://github.com/malwcal) in
  [#57](https://github.com/mrclmrvn/homebridge-broadlink-rm/pull/57).

## [5.0.19] — 2026-12-24

### Changed

- Record heater-cooler humidity in history and expose it on the service.
- Add GitHub Sponsors configuration and use a custom PayPal funding URL.

## [5.0.18] — 2026-12-19

### Changed

- Keep an unconfigured platform idle until an accessory or static host is added,
  without registering learning buttons or starting network discovery.
- Align package license metadata with the existing Apache-2.0 license and add
  the Homebridge HAP support keyword.

## [5.0.17] — 2026-12-18

### Added

- Remember the selected section of each accessory during a Plugin Config session.
- Review successfully staged configuration changes in a unified diff, with
  recognized sensitive values masked.

### Changed

- Use consistent, theme-aware disabled button styling in Plugin Config.
- Report the current plugin version in the accessory revision.

## [5.0.16] — 2026-12-17

### Changed

- Improve the discovered-device picker with a clearer empty state, a
  device-count-aware label, and consistent disabled button styling.

## [5.0.15] — 2026-12-16

### Added

- Add a discovered-device picker to custom accessory configuration, with MAC/IP
  selection and cached last-seen results.
- Add maintainer funding links to the npm package metadata.

## [5.0.14] — 2026-12-11

### Added

- Add batch IR capture to the Learn Code accessory, with fixed-count and
  continuous capture modes, a stop control, and a 30-second timeout.

### Changed

- Keep captured codes visible in a numbered, read-only editor, and clear the
  list when a new batch starts.
- Render context-aware JSON examples in Monaco and clear the placeholder on
  focus without treating it as saved command data.
- Keep Settings active while editing Learn Code accessories and identify the
  dynamically named Learn Code accessory in the batch capture guidance.
- Group the code count and Continuous capture controls.

## [5.0.13] — 2026-12-10

### Added

- Start IR learning from the plugin configuration editor and copy or clear the
  captured code there.
- Add a linked Fan Auto switch for Home apps that do not expose Fanv2's
  Auto/Manual characteristic.

### Changed

- Add icons for the learned-code copy and clear actions.

### Fixed

- Route linked air-conditioner fan power writes through the thermostat controls.
- Keep the last successful temperature and humidity readings available while
  IR/RF code learning is active, without interrupting capture.

## [5.0.13-beta.1] — 2026-12-09

### Fixed

- Route linked AC fan power writes through the thermostat controls instead of
  rejecting them.
- Add a linked Fan Auto switch for Home apps that do not expose Fanv2's
  Auto/Manual characteristic.

## [5.0.12] — 2026-12-09

### Added

- Add configurable fan speed codes and optional Auto/Manual fan state to
  air-conditioners, including saved fan speed and `turnOnWhenOff` support.
- Restore the v5 startup welcome message with release notes and a support link,
  respecting `hideWelcomeMessage`.

### Changed

- Add type-aware JSON examples and a sample configuration link to the Command
  Data editor, including air-conditioner fan code guidance.
- Show air-conditioner fan speed codes in the Command Data editor.

### Fixed

- Fix Command Data editor loading and restore the Monaco JSON editor.
- Fix fan control power handling for air-conditioners.
- Clear the learned code field when switching accessories, fix checkbox
  clipping, and hide Command Data for learning tools.
- Log the fan speed range, step size, and Auto availability advertised to
  HomeKit.

## [5.0.12-beta.4] — 2026-12-09

### Fixed

- Clear the learned code field when switching accessories in the configuration UI.
- Fix checkbox clipping and hide the Command Data tab for learning tools.

## [5.0.12-beta.3] — 2026-12-04

### Added

- Restore the v5 startup welcome banner with release notes and PayPal support
  links, respecting `hideWelcomeMessage`.
- Add type-aware JSON examples and a sample configuration link to the Command
  Data editor, with guidance for air-conditioner and HeaterCooler fan codes.

### Changed

- Use HTTPS for the PayPal support link.

## [5.0.12-beta.2] — 2026-12-04

### Changed

- Show air-conditioner fan speed codes in the Command data editor while keeping
  the default fan speed and step settings in Settings.

## [5.0.12-beta.1] — 2026-12-04

### Added

- Add fan speed and optional Auto/Manual fan control to air-conditioner
  accessories.

## [5.0.11] — 2026-12-02

### Fixed

- Fix default fan speed when turning on a fan accessory.
- Restore Fakegato Eve history support for temperature and humidity accessories
  and guard setup against incomplete API mocks.

### Changed

- Bump `ws` from 8.22.1 to 8.23.1.

## [5.0.10] — 2026-12-02

### Added

- Restore Eve history for temperature and humidity accessories, with the legacy
  `noHistory: true` opt-out.
- Add platform settings (including `hideScanFrequencyButton` and
  `hideWelcomeMessage`) to the custom plugin config UI and schema.

## [5.0.9] — 2026-12-01

### Added

- Show the latest learned IR hex code in the custom config editor when an
  enabled IR learning accessory is configured, with a Copy button.

### Fixed

- Share captured IR codes with the config editor across Homebridge processes.
- Fall back to browser copy support when clipboard permissions are unavailable.
- Retry Broadlink `0xfffb` responses while polling for a newly learned IR code.

## [5.0.8] — 2026-11-27

### Added

- Add a schema-driven accessory editor for creating accessories and configuring
  fields for the selected accessory type.
- Add Learn and Scan Frequency accessories when no learning accessory is
  configured. Scan Frequency uses RF learning.
- Add confirmation prompts for discarding edited new accessories and deleting
  existing accessories.
- Add a command JSON editor line-wrap toggle, disabled by default.

### Fixed

- Keep the delete action hidden for first-install Learn and Scan Frequency
  accessories.
- Preserve existing plugin settings and command maps when staging accessory
  edits.

## [5.0.7] — 2026-11-25

### Added

- Optional MQTT AC mode feedback updates HomeKit after external remote changes.
- A fan setting hides the HomeKit speed slider while retaining configured controls.

### Changed

- Move JSON Config guidance above the accessory controls.

### Fixed

- Cooling-only Thermostats advertise only Off and Cool. Verified in Homebridge
  and Apple Home on iOS and macOS.

## [5.0.6] — 2026-11-24

### Added

- Direction-aware fan speed codes and relative brightness for lights with
  brighter/dimmer remotes.
- Opt-in IR transmitter groups and cooldowns for HomeKit scenes.
- MQTT wattage power detection and an optional consecutive-ping-miss threshold.
- HeaterCooler Auto for appliances that provide a learned Auto command.

### Changed

- Show all schema-defined settings for the selected accessory in grouped
  sections, including options missing from the saved config.
- Identify the failing stage during IR/RF learning and document DHCP
  reservations and child-bridge debug logging.

## [5.0.5] — 2026-11-20

### Changed

- Restore named accessory tabs in Plugin Config, with grouped Settings and
  Command Data controls and the Type dropdown.
- Edit learned IR/RF codes in a syntax-highlighted JSON editor. Saving form
  fields preserves command maps, nested metadata, and legacy options.

## [5.0.4] — 2026-11-20

### Fixed

- Open Homebridge’s built-in JSON editor from Plugin Config so you can save
  settings without losing learned IR/RF command maps or legacy fields.

## [5.0.3] — 2026-11-20

### Changed

- Document how to migrate from `homebridge-broadlink-rm-pro` while reusing
  the existing `BroadlinkRM` configuration and learned IR/RF codes.

## [5.0.2] — 2026-11-17

### Changed

- Organize accessory configuration into tabs labeled with each accessory's name,
  with a separate “Add new accessory” tab.
- Show only settings relevant to the selected accessory type, including shared
  controls and legacy type aliases. Fans no longer show temperature settings;
  garage endpoint feedback appears only for garage door openers.
- Configuration schema updates apply in Homebridge UI without restarting
  Homebridge. Runtime behavior and validation rules are unchanged.

## [5.0.1] — 2026-11-17

### Fixed

- Accept Apple Home's Heat (1) tile activation request automatically for
  `coolOnly: true`, routing it to Cool at the remembered/default temperature.
  The target/display and persisted state normalize to Cool; Heat-only and
  combined-mode ACs retain normal Heat commands. No extra configuration flag
  is needed.
- Align Thermostat mode bounds with accepted modes. Explain the required
  advertised Heat alias for cool-only clients and the resulting picker behavior.
- Add real-HAP client-write coverage, deferred display normalization, and
  remembered-temperature Off/On cycles for both Cool and Heat behavior.
- Live beta.3 validation recorded a Heat request routed to Cool at a retained
  23 C target. Follow-up iPhone testing on 5.0.2 and 5.0.6 found that taps
  opened accessory details on both ACs, including after re-pairing. See the
  November 17 validation record and its follow-up.

## [5.0.0] — 2026-11-16

### Fixed

- Match response opcodes using byte `0x26`, rather than interpreting the adjacent
  byte as part of the command. A live RM4 `0x653a` trace showed a valid `e9 03`
  authentication reply being ignored; regression tests cover authentication,
  both command-reply opcodes and checksum enforcement with a nonzero byte `0x27`.
- Accept both `0xEE` and `0xEF` Broadlink command replies, matching the previous
  driver's firmware handling while retaining sender, sequence and checksum checks.
- Report failed temperature/humidity HomeKit reads as communication failures
  with accessory-specific diagnostics instead of unhandled getter warnings.
  Protocol timeout diagnostics distinguish authentication from command responses.
  A live RM4 `0x653a` check now confirms authentication and native sensor reads;
  one AC's Home app power-on and retained 23 C target after restart were also
  confirmed, using the existing `turnOnWhenOff` option for explicit power-on.
- Bound native accessory sensor reads to two seconds including queue wait and
  authentication, share concurrent reads per accessory, cancel timed-out work,
  and reject pending reads on shutdown without substituting stale measurements.
- Skip duplicate accessory identities before registration or external TV
  publication, avoiding duplicate HomeKit address publication.
- Add lost-authentication/response, queue-delay, recovery, real HAP climate-getter,
  MAC rediscovery and external TV identity regression coverage.

### Added

- Validated state persistence across switches/outlets, fans, lights, external
  TVs, HeaterCooler, purifiers, humidity controllers, locks, doors and coverings.
  External TVs use scoped atomic JSON state files. Startup does not replay
  commands or timers; live telemetry stays fresh, momentary/learning actions
  stay idle, and interrupted covering travel requires endpoint recalibration.
- AC state persistence saves accepted operating mode, target and last active
  mode through Homebridge's cache API on each successful change. Startup restores
  them without replaying IR or arming power timers; older target-only snapshots
  remain compatible and `persistState: false` disables the complete AC snapshot.
- AC mode/temperature request, duplicate-skip and Broadlink acknowledgement logs
  without learned code contents, plus a standalone safe-header authentication
  diagnostic and a [scoped live validation record](docs/live-validation-2026-11-16.md).
- Scheduled UDP rediscovery with a default 60-minute interval, explicit disable
  settings, late-device/MAC-address recovery, unusable-socket replacement,
  overlap prevention, link-local diagnostics and shutdown cancellation.
- Rediscovery regression coverage for late devices, address changes, overlap,
  unusable sockets and shutdown; physical network recovery still needs validation.
- Restored Broadlink app unlock instructions and the original screenshot.
- Exact Homebridge 1.6.0/1.11.4/2.0.0 compatibility jobs on Node 22/24 alongside
  locked 2.5.0's existing Node/OS matrix, with version/engine preflight checks.
- Real Homebridge registration, external TV publication and serialized cache
  restoration tests; HAP tests resolve the selected Homebridge's own dependency.
- Opt-in legacy AC sparse-map fallback using heatTemperature and generic default
  keys, Thermostat display units, and persistState false for target persistence.

- Appliance Auto commands/temperature maps and auto metadata without fabricated
  compressor activity; fixed Auto replacement remains available.
- Opt-in measured ambient AC thresholds, minimum action intervals, manual ownership,
  bounded retry decisions and named platform switch/outlet gates.
- Explicit virtual switch/outlet gates without IR/RF commands or power probes.
- Thermostat flat heat/cool mappings, mode/On sequences, heat-only and fixed Auto
  replacement, dry-off/power timers, and opt-in mode-default reset/code fallback.
- TV automatic power timers and explicit picture-mode code maps; light resend
  aliases and stateless local resets.
- Explicit file/MQTT jam feedback for locks/garage doors, cancelling inferred
  completion and automatic actions while keeping motor recovery under device control.
- AC/Thermostat target persistence in Homebridge accessory context, restoring valid
  setpoints after restart while leaving startup power Off without transmission.
- Anonymized legacy cooling-config fixture and real HAP regression coverage for
  complete temperature maps, per-host routing, deferred writes and a disabled fan.
- TypeScript dynamic platform and a Node.js standard-library Broadlink driver.
- IR diagnostic CLI, native sensor queries, and core implementations for all legacy accessory type names.
- Fan, external television, light, window covering/window, garage door, lock, purifier, humidifier/dehumidifier, standalone sensor, outlet, and switch sequence/repeat controls.
- Native/file sensor sources for newer sensor-driven controllers, serialized commands, and cancellable movement/automatic-action timers.
- v5 unit tests, real HAP service-construction checks, and GitHub Actions across Node 22/24/26 on Linux, Windows, and Intel macOS.
- v5 setup, migration, troubleshooting, accessory, development/release, and roadmap documentation plus a dedicated sample configuration.

- RF learning with cancellation and stage prompts, raw Pronto conversion, an installed CLI, and packet-level regression tests.
- Exact static host device IDs/ports and discovery address refresh.

- MQTT sensor subscriptions for sensors, AC/Thermostat, HeaterCooler and humidity control, preserving legacy topic/auth options and supporting nested JSON paths.
- Receipt-age expiry, reconnect/resubscription, invalid-reading errors and push-based HomeKit updates with broker/credential-safe diagnostics.
- MQTT protocol integration test using the real client and an in-process broker stream.

- Hardware/Homebridge/MQTT validation runbook and a blank report template for recording actual test evidence and rollback results.

- Shared structured command leaves, Ping/ARP power estimates and guarded toggles,
  fan speed cycling/default resets/power timers, and light exclusives/power timers.
- Explicit file/MQTT garage endpoint/obstruction and standalone lock-bolt feedback.

- Linux 1-wire temperature readings with CRC validation, signed millidegrees and
  cancellable reads; explicit Celsius pseudo-temperature configuration.
- Optional battery percentage/low-battery telemetry from files and MQTT across
  sensor and climate accessories, with independent freshness and no assumed full battery.

### Fixed

- Enabled but missing AC fallback codes now reject before On/mode transmissions.
- AC composite plans preserve nested user sequence gaps independently of controller
  delays, with one aggregate expansion limit checked before any stage sends.
- Thermostat rejects unsupported modes and invalid temperatures, preserves structured
  temperature commands, and commits requested state only after successful sends.
- Thermostat measurements no longer substitute the target temperature; shared MQTT/file/native reads and polling resources are cleaned up on shutdown.
- Authentication queue deadlock, session-key offsets, AES padding, sensor subcommands, discovery fields, and pending socket cleanup.
- CLI operational failures now return nonzero status; learned-code polling preserves authorization and transport errors.

### Changed

- Node engines now match the locked development dependency and CI majors; package files are allowlisted and packing builds automatically.
- Package identity to `@mrclmrvn/homebridge-broadlink-rm` with `dist/index.js` as the entry point.
- `heater-cooler` now uses HeaterCooler instead of the earlier v5 Thermostat alias.
- README now introduces v5; the historical README is preserved under docs/v4-readme.md.

### Known limitations

- First stable rebuild release; full v4 option parity and broad hardware coverage are not claimed.
- Several advanced per-accessory behaviors remain outstanding. 1-wire, pseudo and battery sources still require live validation. Optional Eve history is excluded from the current scope.
- One RM4/AC has live authentication, sensor, power-on and target-persistence results. Broader hardware and new state-persistence feedback remain welcome; Homebridge verification has not been claimed.

## [4.4.21 - 2026-05-10]
### Fixed
 - Homebridge 2.0 compatibility: access HAP categories via `hap.Categories` instead of `hap.Accessory.Categories`. (#777 thanks @Gernot)
 - Fixed RM4 Pro auth via hosts config (#779 Thanks @GlitchVector)
### Changed
 - Improved Battery level monitoring in Temperataure Sensors

## [4.4.20 - 2025-08-28]
### Fixed
 - Fixed ESLint support and applied some code fixes
### Changed
 - Stopped device temperature checks when they're not applicable (MQTT, File, W1)
 - Updated dependancies

## [4.4.19 - 2024-09-30]
### Fixed
 - refreshCharacteristic and value() were not updating the UI. Rebuilt to use updateValue method. (#733 and #725)
### Added
 - updated package to show Homebridge 2.0 support (#730)

## [4.4.18 - 2024-08-08]
### Added
 - Added ping state change logging for troubleshooting
### Changed
 - Removed use of Characteristic.getValue() in preparation of homebridge 2.0 (#722)
 - The removal of getValue() has stopped the regular getCurrentTemperature and getCurrentHumidity calls. Changed the regualar updates to make these calls instead of just using refreshCharacteristic. (#722)

## [4.4.17 - 2024-07-17]
### Added
 - Adds support for RM3 Mini 0x27d0 (#691)
### Fixed
 - Reduced default logging of blind positions #702
 - Updated versions of mqtt, mocha, release-it, and hap-nodejs to resolve known vulnerabilities
### Changed
 - Reduced log level for onTemperature events (now debug events)

## [4.4.16 - 2023-07-10]
### Fixed
 - Fix for wrong command being sent or no command sent in certain circumstances #669 (Thanks @seidnerj)
 - Added 0xd7 command for RF 315Mhz
 - Incorporates fixes from broadlinkjs-rm (https://github.com/kiwi-cam/broadlinkjs-rm/releases/tag/v0.9.20)
 - Fixed dependancy issue in package.json

## [4.4.15] - 2023-07-27
### Fixed
 - Fixes the Fanv2 'On' Characteristic warning. (Thanks @dnicolson) #639

## [4.4.14] - 2023-07-26
### Added
 - Adding support for 520d device (#632)
### Fixed
 - Fixes 'No off HEX code found for XX' error (#615)
 - Updated semver version to resolve CVE-2022-25883
### Changed
 - Heater-Cooler tempStepSize default changed to 1 to match AC (#616)

## [4.4.13] - 2023-06-19
### Added
 - w1 and file temperatures will return a battery level of 100 if none found
### Fixed
 - Fixes log error (Thanks @hypery2k) #606
 - Fan speed fixes (Thanks @dnicolson) #592 and #593
 - Resolve the workaround of #440. (Thanks @banboobee) #519 
### Changed
 - Serializes the simultaneous IR/RF commands. (Thanks @banboobee) #520
 - Updated dependancies to resolve known vulnerabilities

## [4.4.12] - 2023-05-25
### Added
 - Added tempStepSize to configuration (defaulting to 1) to allow AC units with 0.5 steps (Thanks @nasudon) #570
 - Added support for fahrenheit temperature sources #495 - set tempSourceUnits to 'F'
### Fixed
 - Updated versions to address vulnerabilities
 - Set HAP properties for fan speed handling (Thanks @datibbaw) #583
## Changed
 - Serialised simultaneous IR/RF commands (Thanks @banboobee) #520
 - Adjusted logging levels for temperature/humidity updates
 - Adds support for 0x520b and 0x520c Devices

## [4.4.11] - 2022-06-08
### Added
 - MQTT support for zigbee2mqtt (Thanks @mikicof) #467
### Fixed
 - "no device found" message in Node 18 (Thanks @h2oota) #486
 - Version number message incorrect in prerelease (Thanks @seidnerj)
### Changed
 - Homebridge versions bumped
 - Device not found message update to suggest unlocking (Thanks @jacoblukewook) #491

## [4.4.10] - 2022-04-12
### Added
 - Turns off other lights in group when it turns on. (Thanks @banboobee)
### Fixed
 - Improved 'device unreachable' false alerts (Thanks @banboobee)
 - Updated dependencies to resolve vulnerabilities

## [4.4.9] - 2022-02-24
### Added
 - Adds AutoOff support to the AirConditioner accessory (Thanks @banboobee)
 - Updated dependencies to remove security vulnerabilities.

## [4.4.8] - 2021-12-08
### Fixed
 - Updated dependencies to resolve security vulnerabilities
 - Keepalive logs now only log under debug

## [4.4.7] - 2021-11-26
### Added
 - Adds 0x6184 device support
 - Added support for 'white' light. Thanks to @JuniorGenius
### Fixed
 - Removed unsupported AutoOnOff code from heater-cooler accessory which was causing exceptions.

## [4.4.6] - 2021-08-03
### Added
 - Adds support for 0x6508 devices
### Changed
 - General code tidy-up/standardisation.
### Fixed
 - Improved the temperature update process when using MQTT to make the UI more responsive
 - Fixed 'One of your plugins incorrectly registered an external accessory using the platform name ([object Object]) and not the plugin identifier' message which caused TVs to fail in HOOBS
 - Fixes Version checks on start-up (Thanks @dnicolson)

## [4.4.5] - 2021-06-23
### Changed
 - Improved default allowResend logic when using preventResendHex
 - Heater-Cooler now shows as Heating or Cooling depending on mode selected
 - Updated to always use noHumidity when using a source which doesn't support it (w1 or pseudo)
### Fixed
 - Fixed characteristic 'Current Temperature': characteristic was supplied illegal value when a heater-cooler reads below 10
 - Fixed name not defined error when using oscillate in Heater Cooler
 - Fixed bug in Humidifier-Dehumidifier sending FanOnly hex regardless of state
 - Fixed logLevel is not defined error in aircon accessory
 - Updated MQTT version requirements to fix known vulnerabilities in dependencies

## [4.4.4] - 2021-06-09
### Added
- Heater-Cooler states now all support allowResend for when values are not changing.
- Heater-Cooler now supports humidity values and noHumidity configuration.
- Accessorys now support logLevel configuration (none=6, critical=5, error=4, warning=3, info=2, debug=1, trace=0)
- The Platform now also supports logLevel configuration
- Learn RF now finds 0xb2 codes
### Changed
- Updated CHANGELOG.md to follow [Keep a Changelog](https://keepachangelog.com/en/1.0.0/)
- turnOnWhenOff now defaults to true for Heater-Cooler accessories.
- All accessories now explicitly have allowResend set to true by default.
- Learn Accessories will temporarily enable platform level debug during a learn
### Fixed
- Learn RF now times out after 60 seconds to allow all frequencies to be scanned. 

## [4.4.3] - 2021-05-04
### Added
 - Adds Mute button to TV accessories (No HomeKit support and untested yet)
 - Adds the RM Mini 3 6507
 - Adds fan speed step functionality and speed improvements (Thanks @EpicKris)
 - Adds Current Temperature support to Heater-Cooler accessories. Offers all the same options: file, MQTT, or RM Pro Device (Thanks @uzumaki20398)
 - Allows HEX Objects for additional charactistics on Fan, Air-Purifier, and HumidifierDehumidifier Accessories (Thanks @ aymericbaur)
 - Adds turnOnWhenOff support to the HeaterCooler Accessory
### Fixed
 - Fixes bug with Parsing JSON MQTT messages (#298)
 - Fixes fanv1 "counterClockwise is undefined" error when showRotationDirection is true (#306)

## [4.4.2] - 2021-04-07
### Added
 - Adds offDryMode configuration option to the airconditioner accessory. Thanks @pixeleyesltd
 - Adds stateless configuration switch option to have a switch "forget" its state
 - Adds Eve History service support. This can be disabled by adding `"noHistory":true` to your config
### Changed
 - Set node-persist to ignore parse errors to stop crashing the plugin on read errors
 - Sets "undefined" characteristics to either 0 or minValue to prevent future Homebridge errors
 - Moves onTemperature and onHumidity logging to Debug only, reducing noice in the logs from all updates
### Fixed
 - Fixes mac address formatting error when using manual hosts devices #266
 - Fixes Accessory mac address formatting to support all formats the hosts section does - and improve matching to devices.
 - Stopped MQTT updates from defaulting to 0 when the topic isn't found. This does create messages that the plugin is slowing homebridge until MQTT updates are recieved.

## [4.4.1] - 2021-01-27
### Added
 -  Adds pingUseArp configuration to use an ARP lookup instead of ICMP ping to test a device's status
 -  Adds heater-cooler tempStepSize to support devices without 0.5 temperaure codes
### Fixed
 -  Fixes "'Temperature Display Units': characteristic was supplied illegal value: undefined!"
 -  Fixes "SET handler returned write response value, though the characteristic doesn't support write response! when returning a value"
 -  Fixes Learn Button error "the characteristic 'On': characteristic was supplied illegal value: undefined!"
 -  Fixes Error in Heater-Cooler with setting a value to a constant

## [4.4.0] - 2020-12-17
### Added
 -  Added Low Battery Alerts to Humidity and Temperature sensors (using battery:XX in readings from files)
 -  Extended Temperature and Humidity readings from files to support temperature:XX, humidity:XX, and battery:XX values on each line
 -  Added MQTT support to AC and Temperature sensor using temperature,humidity, and battery identifiers
 -  Added HeaterCooler accessory option. Refer to [this document](https://github.com/kiwi-cam/homebridge-broadlink-rm/blob/kiwi-cam-beta-1/docs/heater-cooler.md) to read @newt10's work here.
### Changed
 -  Updated all dependencies to remove some security vulnerabilities 
 -  Removed file and w1 Temperature readings being forced to 10 minutes. Now 1 minute minimum and adjustable
 -  Integrated the platform helper module to improve maintainability.
 -  MQTT will update when published so frequent refreshes aren't required ( 10 minute default as a fallback )
### Fixed
 -  Fixed duplicate monitorTemperature calls from Temperature Sensor accessories
 -  Fixed SIGTERM when unexpected packet received

## [4.3.8] - 2020-12-01
### Added
-  **Added RF Learning** steps from #45
### Changed
-  Added Keep Alive packet to RM Devices to avoid reboots when the cloud is unreachable.
### Fixed
-  Fixes "No Response" from Dehumidifers when noHumidity and accessory Off
-  Fixes "log is not a function" error when using Pronto codes

## [4.3.7] - 2020-11-16
### Fixed
-  Fixes missing FanSpeed/Direction features in Fanv1

## [4.3.6] - 2020-11-11
### Added
-  Adds humidityFilePath support to the HumidifierDehumidifier accessory to update the current humidity from a local file
-  Adds autoOn/autoOff support to the Fan and HumidifierDehumidifier accessory (Note the Bug detail below)
### Changed
-  Improves HumidifierDehumidifier accessory to update state by using Humidity data from the Broadlink device 
-  Updated humiditySensor and temperatureSensor accessories to extend HumidifierDehumidifier and AirCon accessories (respectively) so both gain MQTT and file values too.
-  Updated the switch accessory to use On/Active status depending on device type. Many accessories inherit from this and it broke their AutoOff functions.
### Fixed
-  Fixed AutoOn/AutoOff functions for Fan and HumidifierDehumidifier. This was an issue with the different characteristics between the HomeKit Fan and Fanv2 Services. In order to tidy this up users wanting to have the classic style Fan (with more icon options) will need to update type to "fanv1" i.e. `"type": "fanv1"`

## [4.3.5] - -2020-11-02
-  Fixes bug in Fan accessory that removed Rotation Direction and/or Swing options

## [4.3.4] - 2020-10-27
### Added
-  Adds fan improvements with defaultFanSpeed and stepSize (Thanks @newt10)
### Changed
-  Improves HumidifierDehumidifier accessory by using Humidity data from the Broadlink device (See README.md for notes.) 
-  Uses Service.Fan instead of Service.Fanv2 to allow Fan icons if not using SwingMode (Thanks @apexad)
### Fixed
-  Fixes Air Purifier so it no longer appears as a fan
-  Removes limits on air-conditioner Current Temperature so it isn't constrained to the same limits as the Target Temperature.
-  Fixed the identification of manual devices. New Manual deviceTypes added which are selected based on isRFSupported and isRM4. isRM4 will be required on newer devices to make sure messages include the correct headers.
-  Fixes an error in the aircon accessory where HEX codes for temperatureXX would falsely report as missing

## [4.3.3] - 2020-09-29
### Added
-  Adds Humidity information to the Aircon accessory
-  Adds TemperatureSensor accessory to give temperature and humidity information from Broadlink sensors
-  Adds HumiditySensor accessory to give humidity information from Broadlink sensors
-  Adds AirPurifier and HumidifierDehumidifier accessory from the original fork
### Fixed
-  Fixes error in heombridge-platform-helper "ReferenceError: log is not defined"

## [4.3.2] - 2020-09-21
### Added
-  Updated documentation around TV changes

## [4.3.1] - 2020-09-21
### Added
-  Adds coolOnly mode for Aircon accessories
-  Fixes TV Display issue in iOS14. *All TVs are now seperate accessories. Previously the first TV connected via Homebridge as a bridge. This means that after updating, that first TV will need to be removed and re-added to HomeKit.*
-  Adds TV subType to display STB, Receiver, or Stick types 
### Fixed
-  Fixes issue in heatOnly mode for Aircon accessories
-  Fixes MAC address order error. *If you specify a HOST in your config.json by MAC address, you'll likely need to correct this value after you update.*

## [4.3.0] - 2020-09-09
### Added
-  Adds HeatOnly mode for Aircon accessories
-  Adds support for RM4 Temperature sensors
### Changed
-  Improves support for RM4 RF devices (e.g. RM4 Pro)

## [4.2.9] - 2020-08-11
### Added
-  Added `Broadlink RM Mini 4 C` 610f support
-  Added notes about IHC setup/reset process 

## [4.2.8] - 2020-07-15
### Added
-  Added `Broadlink RM4 4 Pro` 649b support

## [4.2.7] - 2020-07-10
### Added
-  Adds IR Learn support for RM4 devices
-  Adds additional Debug information
-  Added `Broadlink RM4 Mini 4 KR` support

## [4.2.6] - -2020-06-12
### Added
-  Adds command acknowledgement messages
### Fixed
-  Fix for RM4 SendCode issues

## [4.2.5] - 2020-06-10
### Added
-  Added `Broadlink RM Mini 4 S` support
### Fixed
-  Updated to use new kiwicam-broadlinkjs-rm version with RM4 bug fixes (Learn Mode)

## [4.2.3] - 2020-06-08
### Fixed
-  Update to use new fork kiwicam-broadlinkjs-rm with RM4 support

## [4.2.0] - 2020-05-25
### Added
-  Inital version - forked from AlexanderBabel/homebridge-broadlink-rm-tv
### Fixed
-  Added device support from def-broadlinkjs-rm
