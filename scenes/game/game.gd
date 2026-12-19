class_name Game
extends Node2D
## Plays a LevelDef: ticks LevelSim from _physics_process and hands its state to the views. It only draws and asks.

@export_file("*.tres") var level_path := "res://levels/level_01.tres"

signal won(index: int, stars: int)
signal back_pressed

const DEMO_ACTS := {20: 0, 30: 1, 40: 2, 50: 3, 60: 4}   # frame -> bench index (the rest queue)

var def: LevelDef
var level_index := 0   # position in Levels.PATHS; -1 when --level points outside the list
var sim: LevelSim
var _demo := false
var _frame := 0
var _won_emitted := false
var _lost_emitted := false
var _last_penned := 0
var _play_ticks := 0   # game time since the first release, pauses excluded (stars)
var _timing := false
var _aiming := false   # stone aiming mode (T7): the next field tap throws the stone

@onready var field_view: FieldView = $FieldView
@onready var bench: DogBench = $Bench
@onready var hud: Hud = $Hud

func _ready() -> void:
	Engine.physics_ticks_per_second = 60
	field_view.position = Vector2.ZERO   # the field draws itself scaled inside _draw (FIELD_K); sim coordinates stay as authored
	_demo = "--demo" in OS.get_cmdline_user_args()
	var args := OS.get_cmdline_user_args()
	var at := args.find("--level")
	var arg_path: String = args[at + 1] if at >= 0 and at + 1 < args.size() else ""
	level_index = Progression.start_index(arg_path)
	if level_index < 0:
		level_path = arg_path   # outside the list: played alone
		if not _load_level():
			printerr("error: --level is not a LevelDef: ", arg_path, " (starting at level 1)")
			level_index = 0
	if level_index >= 0:
		_load_level()
	bench.tapped.connect(_on_tapped)
	bench.hold_started.connect(func(i: int): field_view.hold_dog = i; Audio.sfx("tap"))
	bench.hold_ended.connect(func(): field_view.hold_dog = -1)
	hud.action_pressed.connect(_on_action)
	hud.back_pressed.connect(func(): back_pressed.emit())
	hud.restart_pressed.connect(_restart)
	visibility_changed.connect(_sync_hud_visibility)   # the HUD is a CanvasLayer: it ignores our visibility
	_sync_hud_visibility()
	_restart()

# Start playing the level at `index` (used by Root when a screen asks for it).
func start_at(index: int) -> void:
	hud.close_menu()
	level_index = index
	_load_level()
	_restart()

# Loads the level at level_index (or level_path when -1). False if it is not a LevelDef.
func _load_level() -> bool:
	if level_index >= 0:
		level_path = Levels.PATHS[level_index]
	var loaded = load(level_path) if ResourceLoader.exists(level_path) else null
	if not loaded is LevelDef:
		return false
	def = loaded
	return true

# Overlay button: "Siguiente" after a win (wraps after the last level), "Reintentar" after a loss.
func _on_action() -> void:
	var next := Progression.next_level(level_index, sim.status() == LevelSim.WON)
	if next != level_index:
		level_index = next
		_load_level()
	_restart()

func _restart() -> void:
	sim = LevelSim.new(def.to_sim_def())
	_frame = 0
	_won_emitted = false
	_lost_emitted = false
	_last_penned = 0
	_play_ticks = 0
	_timing = false
	_set_aiming(false)
	field_view.reset(sim)
	bench.dogs = sim.bench
	bench.lanes = sim.lanes()
	bench.show_hint = true
	bench.reset_gates()
	_publish()

func _on_tapped(i: int) -> void:
	bench.show_hint = false
	var r := sim.act(i)
	if r["accepted"]:
		_timing = true
		Audio.sfx("release")
	else:
		bench.shake(i)
		Settings.vibrate_if_enabled()
		if r["reason"] == "no_target" and sim.jump_level() and sim.jumps_left() > 0 and not sim.jump_armed() and _leap_would_help(i):
			bench.shake_power("jump")

# True when some sheep of dog `i`'s colour hides behind exactly one hedge from its gate: arming the
# jump would let that dog out, so a refused tap flashes the jump power-up instead of only shaking.
func _leap_would_help(i: int) -> bool:
	var dog: Dog = sim.bench[i]
	for s in sim.flock.sheep:
		if s.colour != dog.colour:
			continue
		if Flock.segment_hits(dog.gate, s.position, sim.blockers()).size() == 1:
			return true
	return false

# Power-up input (T7): the stone button toggles aiming (the next field tap throws the stone at the
# tapped field coordinate); the whistle button recalls the dog out at once. Tapping a button again
# cancels aiming; a refused action (no charges, no dog out) shakes the button and vibrates, like a
# refused dog tap. A field tap outside the field does nothing (aiming stays on).
func _unhandled_input(event: InputEvent) -> void:
	if not visible or hud.menu_open or sim == null or sim.status() != LevelSim.PLAYING:
		return
	if not (event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed):
		return
	var p: Vector2 = bench.make_input_local(event).position   # screen px: the bench sits at the origin
	if bench.power_rect("stone").has_point(p):
		_on_stone_pressed()
		return
	if bench.power_rect("whistle").has_point(p):
		_on_whistle_pressed()
		return
	if bench.power_rect("jump").has_point(p):
		_on_jump_pressed()
		return
	if not _aiming:
		return
	var sp: Vector2 = field_view.to_sim(p)
	if sim.status() == LevelSim.PLAYING and sim.flock.field.has_point(sp):
		_set_aiming(false)
		sim.throw_stone(sp)

func _on_stone_pressed() -> void:
	if _aiming:
		_set_aiming(false)   # tapping the stone button again cancels the aim
		return
	if sim.status() != LevelSim.PLAYING or sim.stone_charges() <= 0:
		bench.shake_power("stone")
		Settings.vibrate_if_enabled()
		return
	_set_aiming(true)

func _on_whistle_pressed() -> void:
	_set_aiming(false)
	if sim.whistle():
		return
	bench.shake_power("whistle")
	Settings.vibrate_if_enabled()

# The jump button arms or disarms the leap: the next released dog crosses one hedge (T10). While armed
# the field's visibility follows the leap (sight rings and the shown shadow exempt the jumpable hedge).
func _on_jump_pressed() -> void:
	if sim.jumps_left() <= 0 and not sim.jump_armed():
		bench.shake_power("jump")
		Settings.vibrate_if_enabled()
		return
	sim.set_jump_armed(not sim.jump_armed())

# Stone aiming mode: while it is on the bench shows its ring and the next field tap throws. It never
# stays on a level that is not playing (a win/loss covers or ends the field).
func _set_aiming(on: bool) -> void:
	_aiming = on and sim != null and sim.status() == LevelSim.PLAYING
	bench.aiming = _aiming

func _sync_hud_visibility() -> void:
	hud.visible = visible
	if not visible:
		hud.close_menu()

func _physics_process(_delta: float) -> void:
	bench.locked = hud.menu_open
	if hud.menu_open:
		return
	_frame += 1
	if _demo and DEMO_ACTS.has(_frame):
		bench.show_hint = false
		if sim.act(DEMO_ACTS[_frame])["accepted"]:
			_timing = true
	if _timing and sim.status() == LevelSim.PLAYING:
		_play_ticks += 1
	sim.tick()
	_publish()

func _publish() -> void:
	var snap := sim.snapshot()
	if _aiming and snap["status"] != LevelSim.PLAYING:
		_set_aiming(false)
	field_view.snap = snap
	bench.snap = snap
	bench.shown_dog = field_view.shown_dog()
	bench.playing = snap["status"] == LevelSim.PLAYING
	hud.show_progress(_level_label(), def.sheep.size() - int(snap["penned_total"]))
	var penned: int = int(snap["penned_total"])
	if penned > _last_penned:
		Audio.sfx("pen")
	_last_penned = penned
	var stars := _stars_for(snap)
	hud.show_status(snap["status"], _is_last(), sim.loss_colour(), sim.loss_is_blocked(), stars, _summary(snap), def.sheep.size())
	if snap["status"] == LevelSim.WON and not _won_emitted:
		_won_emitted = true
		Audio.sfx("win")
		won.emit(level_index, stars)
	if snap["status"] == LevelSim.LOST and not _lost_emitted:
		_lost_emitted = true
		Audio.sfx("lose")

# Stars earned this run: game time (60 ticks per second) against the level's dog count.
func _stars_for(snap: Dictionary) -> int:
	if snap["status"] != LevelSim.WON:
		return 0
	return Stars.for_time(float(_play_ticks) / 60.0, def.dogs.size())

# {colour: [penned, total]} for the victory modal's summary cards.
func _summary(snap: Dictionary) -> Dictionary:
	var totals := {}
	for s in def.sheep:
		totals[s["colour"]] = int(totals.get(s["colour"], 0)) + 1
	var out := {}
	for c in totals:
		out[c] = [int(snap["penned"].get(c, 0)), totals[c]]
	return out

func _is_last() -> bool:
	return Progression.is_last(level_index)

func _level_label() -> String:
	if level_index < 0:
		return "–"   # a level outside the list has no number
	return str(level_index + 1)
