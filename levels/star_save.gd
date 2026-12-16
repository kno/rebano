class_name StarSave
extends RefCounted
## Best stars per level in user://, separate from the completion save so neither write can wipe the
## other. Tolerant: a missing or corrupt file reads as no stars.

const SAVE_PATH := "user://rebano.stars.cfg"
const SECTION := "stars"

static func key(index: int) -> String:
	return "level_%d" % index

# {level index: best stars (0..3)}; empty when the file is missing or corrupt.
static func load_all(path := SAVE_PATH) -> Dictionary:
	var cfg := ConfigFile.new()
	if cfg.load(path) != OK:
		return {}
	var out := {}
	for k in cfg.get_section_keys(SECTION):
		var idx := String(k).trim_prefix("level_").to_int()
		out[idx] = clampi(int(cfg.get_value(SECTION, k, 0)), 0, 3)
	return out

# Keeps the better of the stored and the new score (best-of).
static func save_best(index: int, stars: int, path := SAVE_PATH) -> void:
	var cfg := ConfigFile.new()
	cfg.load(path)   # missing/corrupt file simply starts empty
	var best := clampi(int(cfg.get_value(SECTION, key(index), 0)), 0, 3)
	cfg.set_value(SECTION, key(index), maxi(best, clampi(stars, 0, 3)))
	cfg.save(path)