extends Node2D
## Routes between the start screen, the level picker and the game, and keeps the saved progress. It only
## decides which screen shows; the screens and the game only draw and ask.

var _start: StartScreen
var _levels: LevelSelect
var _options: OptionsScreen
var _game: Game
var _completed := 0

func _ready() -> void:
	Engine.physics_ticks_per_second = 60
	_completed = Progress.load_completed()
	_start = load("res://scenes/screens/start_screen.tscn").instantiate() as StartScreen
	_levels = load("res://scenes/screens/level_select.tscn").instantiate() as LevelSelect
	_options = load("res://scenes/screens/options_screen.tscn").instantiate() as OptionsScreen
	_game = load("res://scenes/game/game.tscn").instantiate() as Game
	_levels.stars = StarSave.load_all()
	add_child(_start)
	add_child(_levels)
	add_child(_options)
	add_child(_game)
	_start.play_pressed.connect(func(): _play(Progress.play_index(_completed)))
	_start.levels_pressed.connect(_show_levels)
	_start.options_pressed.connect(_show_options)
	_options.back_pressed.connect(_show_start)
	_levels.level_chosen.connect(_play)
	_levels.back_pressed.connect(_show_start)
	_game.won.connect(_on_won)
	_game.back_pressed.connect(_show_levels)
	var args := OS.get_cmdline_user_args()
	if "--level" in args or "--demo" in args:
		_show_game()   # dev/test bypass: the game already read the flags in its own _ready
	else:
		_show_start()

func _on_won(index: int, stars: int) -> void:
	if index >= 0:
		StarSave.save_best(index, stars)
	_completed = maxi(_completed, index + 1)
	Progress.save_completed(_completed)
	_levels.completed = _completed
	_levels.stars = StarSave.load_all()

func _play(index: int) -> void:
	_show_game()
	_game.start_at(index)

func _show_game() -> void:
	_start.visible = false
	_levels.visible = false
	_options.visible = false
	_game.visible = true

func _show_start() -> void:
	_game.visible = false
	_levels.visible = false
	_options.visible = false
	_start.visible = true

func _show_levels() -> void:
	_game.visible = false
	_start.visible = false
	_options.visible = false
	_levels.visible = true

func _show_options() -> void:
	_game.visible = false
	_start.visible = false
	_levels.visible = false
	_options.refresh()
	_options.visible = true
