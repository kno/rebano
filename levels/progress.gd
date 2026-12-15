class_name Progress
extends RefCounted
## Which levels are unlocked. Pure logic plus a thin, tolerant user:// save.

const SAVE_PATH := "user://rebano.save.cfg"
const SECTION := "progress"
const KEY := "completed"

# `completed` = how many levels are finished. Levels 0..completed-1 are done, `completed` is the next
# playable one; everything past it is locked. Clamped so finishing all levels keeps a valid index.
static func clamp_completed(completed: int) -> int:
	return clampi(completed, 0, Levels.PATHS.size())

# Tile state for level `i`: 2 = done, 1 = playable, 0 = locked.
static func state_for(i: int, completed: int) -> int:
	if i < completed:
		return 2
	if i <= completed:
		return 1
	return 0

# Index "Jugar" starts at: the first unfinished level, or the last one when all are done.
static func play_index(completed: int) -> int:
	return clampi(completed, 0, Levels.PATHS.size() - 1)

static func load_completed(path := SAVE_PATH) -> int:
	var cfg := ConfigFile.new()
	if cfg.load(path) != OK:
		return 0
	return clamp_completed(int(cfg.get_value(SECTION, KEY, 0)))

static func save_completed(completed: int, path := SAVE_PATH) -> void:
	var cfg := ConfigFile.new()
	cfg.set_value(SECTION, KEY, clamp_completed(completed))
	cfg.save(path)
