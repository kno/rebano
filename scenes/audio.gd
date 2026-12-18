extends Node
## Minimal audio for Rebaño: one looping cozy music bed plus a small pool of one-shot SFX, each on
## its own bus so the pause-menu sliders mix them independently (user: sounds + BGM from CC0 packs,
## see assets/audio/CREDITS.md). Registered as the "Audio" autoload.

const SFX_PATHS := {
	"tap": "res://assets/audio/sfx/tap.ogg",
	"release": "res://assets/audio/sfx/release.ogg",
	"pen": "res://assets/audio/sfx/pen.ogg",
	"win": "res://assets/audio/sfx/win.ogg",
	"lose": "res://assets/audio/sfx/lose.ogg",
}
# Safari/iOS web cannot decode Ogg Vorbis, so the web build loads MP3 renders of the same CC0 assets.
const SFX_PATHS_WEB := {
	"tap": "res://assets/audio/web/sfx/tap.mp3",
	"release": "res://assets/audio/web/sfx/release.mp3",
	"pen": "res://assets/audio/web/sfx/pen.mp3",
	"win": "res://assets/audio/web/sfx/win.mp3",
	"lose": "res://assets/audio/web/sfx/lose.mp3",
}
const MUSIC_PATH := "res://assets/audio/music/fire.ogg"
const MUSIC_PATH_WEB := "res://assets/audio/web/music/fire.mp3"
const SAVE_PATH := "user://audio.cfg"
const DEFAULT_VOLUME := 0.8

var _players: Array[AudioStreamPlayer] = []
var _streams := {}
var _music: AudioStreamPlayer

func _ready() -> void:
	for name in ["Music", "SFX"]:
		if AudioServer.get_bus_index(name) < 0:
			AudioServer.add_bus()
			var idx := AudioServer.bus_count - 1
			AudioServer.set_bus_name(idx, name)
			AudioServer.set_bus_send(idx, "Master")
	for name in SFX_PATHS:
		var p := AudioStreamPlayer.new()
		p.bus = "SFX"
		add_child(p)
		_players.append(p)
	var web := OS.has_feature("web")
	var sfx_paths: Dictionary = SFX_PATHS_WEB if web else SFX_PATHS
	for name in sfx_paths:
		_streams[name] = load(sfx_paths[name])
	_music = AudioStreamPlayer.new()
	_music.bus = "Music"
	add_child(_music)
	var stream = load(MUSIC_PATH_WEB if web else MUSIC_PATH)
	stream.loop = true
	_music.stream = stream
	_apply_volumes()
	_music.play()

# Tolerant user:// save, like Settings: missing or corrupt file = defaults.
static func load_volume(which: String, path := SAVE_PATH) -> float:
	var cfg := ConfigFile.new()
	if cfg.load(path) != OK:
		return DEFAULT_VOLUME
	var v: Variant = cfg.get_value("audio", which, DEFAULT_VOLUME)
	return v if v is float else DEFAULT_VOLUME

static func save_volume(which: String, value: float, path := SAVE_PATH) -> void:
	var cfg := ConfigFile.new()
	cfg.load(path)   # missing file loads as empty, which is fine
	cfg.set_value("audio", which, value)
	cfg.save(path)

func music_volume() -> float:
	return load_volume("music")

func sfx_volume() -> float:
	return load_volume("sfx")

func set_music_volume(v: float) -> void:
	save_volume("music", v)
	_apply_volumes()

func set_sfx_volume(v: float) -> void:
	save_volume("sfx", v)
	_apply_volumes()

func _apply_volumes() -> void:
	AudioServer.set_bus_volume_db(AudioServer.get_bus_index("Music"), linear_to_db(maxf(music_volume(), 0.0001)))
	AudioServer.set_bus_volume_db(AudioServer.get_bus_index("SFX"), linear_to_db(maxf(sfx_volume(), 0.0001)))

# One-shot on the SFX bus: the first free player of the pool takes it (overlaps allowed up to the pool).
func sfx(name: String) -> void:
	if not _streams.has(name):
		return
	for p in _players:
		if not p.playing:
			p.stream = _streams[name]
			p.play()
			return

# Android may hold audio playback until the first user gesture: the bed starts on the first touch
# if the OS suspended it at boot.
func _input(event: InputEvent) -> void:
	if _music and not _music.playing and "pressed" in event and event.pressed:
		_music.play()