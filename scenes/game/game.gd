extends Node2D
## Plays a LevelDef: ticks LevelSim from _physics_process and hands its state to the views. It only draws and asks.

@export_file("*.tres") var level_path := "res://levels/level_01.tres"

const DEMO_ACTS := {20: 0, 30: 1, 40: 2, 50: 3, 60: 4}   # frame -> bench index (the rest queue)

var def: LevelDef
var level_index := 0   # position in Levels.PATHS; -1 when --level points outside the list
var sim: LevelSim
var _demo := false
var _frame := 0
var _held := -1

@onready var field_view: FieldView = $FieldView
@onready var bench: DogBench = $Bench
@onready var hud: Hud = $Hud

func _ready() -> void:
	Engine.physics_ticks_per_second = 60
	_demo = "--demo" in OS.get_cmdline_user_args()
	var args := OS.get_cmdline_user_args()
	var at := args.find("--level")
	if at >= 0 and at + 1 < args.size():
		level_path = args[at + 1]
	level_index = Levels.PATHS.find(level_path)
	_load_level()
	bench.tapped.connect(_on_tapped)
	bench.hold_started.connect(func(i: int): _held = i)
	bench.hold_ended.connect(func(): _held = -1; field_view.preview_ids = [] as Array[int])
	hud.action_pressed.connect(_on_action)
	_restart()

func _load_level() -> void:
	level_path = Levels.PATHS[level_index] if level_index >= 0 else level_path
	def = load(level_path) as LevelDef

# Overlay button: "Siguiente" after a win (wraps after the last level), "Reintentar" after a loss.
func _on_action() -> void:
	if sim.status() == LevelSim.WON:
		level_index = Levels.next_index(level_index)
		_load_level()
	_restart()

func _restart() -> void:
	sim = LevelSim.new(def.to_sim_def())
	_frame = 0
	_held = -1
	field_view.reset(sim)
	bench.dogs = sim.bench
	bench.show_hint = true
	_publish()

func _on_tapped(i: int) -> void:
	bench.show_hint = false
	sim.act(i)

func _physics_process(_delta: float) -> void:
	_frame += 1
	if _demo and DEMO_ACTS.has(_frame):
		bench.show_hint = false
		sim.act(DEMO_ACTS[_frame])
	sim.tick()
	if _held >= 0:
		field_view.preview_ids = sim.preview(_held)
	_publish()

func _publish() -> void:
	var snap := sim.snapshot()
	field_view.snap = snap
	bench.snap = snap
	bench.playing = snap["status"] == LevelSim.PLAYING
	hud.show_progress(_level_label(), snap["penned_total"], def.sheep.size())
	hud.show_status(snap["status"], _is_last())

func _is_last() -> bool:
	return level_index == Levels.PATHS.size() - 1

func _level_label() -> String:
	if level_index < 0:
		return def.title
	return "Nivel %d/%d · %s" % [level_index + 1, Levels.PATHS.size(), def.title]
