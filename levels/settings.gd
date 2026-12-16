class_name Settings
extends RefCounted
## Persistent user options. Thin, tolerant user:// save (missing or corrupt file = defaults).

const SAVE_PATH := "user://settings.cfg"
const SECTION := "settings"
const KEY_VIBRATION := "vibration_enabled"
const VIBRATION_MS := 60

static func load_vibration(path := SAVE_PATH) -> bool:
	var cfg := ConfigFile.new()
	if cfg.load(path) != OK:
		return true
	var v: Variant = cfg.get_value(SECTION, KEY_VIBRATION, true)
	return v if v is bool else true

static func save_vibration(enabled: bool, path := SAVE_PATH) -> void:
	var cfg := ConfigFile.new()
	cfg.set_value(SECTION, KEY_VIBRATION, enabled)
	cfg.save(path)

# Short buzz for a refused tap, only when enabled. Input.vibrate_handheld is a no-op off mobile.
static func vibrate_if_enabled() -> void:
	if load_vibration():
		Input.vibrate_handheld(VIBRATION_MS)
