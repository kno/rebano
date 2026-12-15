extends Node2D
## Plays a LevelDef: ticks LevelSim from _physics_process and hands its state to the views. It only draws and asks.

@export_file("*.tres") var level_path := "res://levels/level_01.tres"

const DEMO_ACTS := {20: 0, 30: 1, 40: 2, 50: 3, 60: 4}   # frame -> bench index (the rest queue)

var def: LevelDef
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
	def = load(level_path) as LevelDef
	bench.tapped.connect(_on_tapped)
	bench.hold_started.connect(func(i: int): _held = i)
	bench.hold_ended.connect(func(): _held = -1; field_view.preview_ids = [] as Array[int])
	hud.action_pressed.connect(_restart)   # "Siguiente" is a stub: reloads the same level until T6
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
	hud.show_progress(def.title, snap["penned_total"], def.sheep.size())
	hud.show_status(snap["status"])
