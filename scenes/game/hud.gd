class_name Hud
extends CanvasLayer
## Header (level + pending sheep), gear button with pause menu, and end overlay.
## Emits `action_pressed` (overlay button), `restart_pressed` and `back_pressed` (pause menu).

signal action_pressed
signal back_pressed
signal restart_pressed

const HEADER_HEIGHT := 100.0
const GEAR_SIZE := 80.0
const OVERLAY_HEIGHT := 190.0

var menu_open := false
var _level_label: Label
var _sheep_label: Label
var _menu: Control
var _overlay: Control
var _overlay_title: Label
var _overlay_sub: Label
var _overlay_button: Button

const COLOUR_PLURALS := {"coral": "rojizos", "sky": "azules", "lime": "limas"}   # dog colour, plural, for the loss message

func _ready() -> void:
	layer = 10
	var banner := ColorRect.new()
	banner.color = Color(0.1, 0.2, 0.12, 0.88)
	banner.size = Vector2(720, HEADER_HEIGHT)
	banner.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(banner)
	_level_label = _game_label(banner, Vector2(24, 0), Vector2(300, HEADER_HEIGHT))
	_sheep_label = _game_label(banner, Vector2(330, 0), Vector2(280, HEADER_HEIGHT))
	_build_gear()
	_build_menu()
	_overlay = ColorRect.new()
	(_overlay as ColorRect).color = Color(0, 0, 0, 0.45)
	_overlay.position = Vector2(0, HEADER_HEIGHT)   # a band under the header: the field below stays visible
	_overlay.size = Vector2(720, OVERLAY_HEIGHT)
	add_child(_overlay)
	_overlay_title = _label(_overlay, Vector2(0, 4), 56, Color.WHITE)
	_overlay_sub = _label(_overlay, Vector2(0, 70), 22, Color(1, 0.9, 0.8))
	_overlay_button = Button.new()
	_overlay_button.position = Vector2(210, 108)
	_overlay_button.size = Vector2(300, 72)
	_overlay_button.add_theme_font_size_override("font_size", 32)
	_overlay_button.focus_mode = Control.FOCUS_NONE
	_overlay_button.pressed.connect(func(): action_pressed.emit())
	_overlay.add_child(_overlay_button)
	_overlay.visible = false

# Big white text with a dark outline, left aligned.
func _game_label(parent: Node, pos: Vector2, sz: Vector2) -> Label:
	var l := Label.new()
	l.position = pos
	l.size = sz
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	l.add_theme_font_size_override("font_size", 44)
	l.add_theme_color_override("font_color", Color.WHITE)
	l.add_theme_color_override("font_outline_color", Color(0.05, 0.1, 0.05))
	l.add_theme_constant_override("outline_size", 10)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(l)
	return l

# Icon-only gear button, drawn by code so it needs no font or texture.
func _build_gear() -> void:
	var gear := Button.new()
	gear.position = Vector2(720 - GEAR_SIZE - 10, (HEADER_HEIGHT - GEAR_SIZE) / 2.0)
	gear.size = Vector2(GEAR_SIZE, GEAR_SIZE)
	gear.focus_mode = Control.FOCUS_NONE
	gear.flat = true
	gear.pressed.connect(toggle_menu)
	gear.draw.connect(func():
		var c := gear.size / 2.0
		var col := Color.WHITE
		for i in 8:
			var a := i * TAU / 8.0
			gear.draw_line(c + Vector2.from_angle(a) * 22.0, c + Vector2.from_angle(a) * 33.0, col, 12.0)
		gear.draw_circle(c, 27.0, col)
		gear.draw_circle(c, 11.0, Color(0.1, 0.2, 0.12)))
	add_child(gear)

func _build_menu() -> void:
	_menu = ColorRect.new()
	(_menu as ColorRect).color = Color(0, 0, 0, 0.6)
	_menu.size = Vector2(720, 1280)
	_menu.mouse_filter = Control.MOUSE_FILTER_STOP   # swallows every touch aimed at the field
	add_child(_menu)
	var title := _label(_menu, Vector2(0, 340), 72, Color.WHITE)
	title.text = "Pausa"
	var entries := [["Continuar", 450.0, close_menu], ["Reiniciar", 590.0, _on_restart], ["Salir", 730.0, _on_exit]]
	for e in entries:
		var b := Button.new()
		b.text = e[0]
		b.position = Vector2(130, e[1])
		b.size = Vector2(460, 110)
		b.add_theme_font_size_override("font_size", 44)
		b.focus_mode = Control.FOCUS_NONE
		b.pressed.connect(e[2])
		_menu.add_child(b)
	_menu.visible = false

func toggle_menu() -> void:
	set_menu_open(not menu_open)

func close_menu() -> void:
	set_menu_open(false)

func set_menu_open(open: bool) -> void:
	menu_open = open
	_menu.visible = open

func _on_restart() -> void:
	close_menu()
	restart_pressed.emit()

func _on_exit() -> void:
	close_menu()
	back_pressed.emit()

func _label(parent: Node, pos: Vector2, font_size: int, colour: Color) -> Label:
	var l := Label.new()
	l.position = pos
	l.size = Vector2(720, font_size + 8)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.add_theme_font_size_override("font_size", font_size)
	l.add_theme_color_override("font_color", colour)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(l)
	return l

func show_progress(level_text: String, pending: int) -> void:
	_level_label.text = level_text
	_sheep_label.text = "Ovejas: %d" % pending

# status: LevelSim.PLAYING hides the overlay; WON/LOST show it with their title and button.
# `last`: the level just won is the final one, so the message says the game is finished.
# `blocked`: the loss is "no dog can see the sheep left" instead of "not enough dogs of a colour".
func show_status(status: String, last := false, loss := "", blocked := false) -> void:
	_overlay.visible = status != LevelSim.PLAYING
	var won_text := "¡Has terminado!" if last else "¡Ganado!"
	_overlay_title.text = won_text if status == LevelSim.WON else "Perdido"
	_overlay_button.text = "Siguiente" if status == LevelSim.WON else "Reintentar"
	var lost := status == LevelSim.LOST and loss != ""
	_overlay_sub.visible = lost
	if lost:
		_overlay_sub.text = "Ningún perro puede ver las ovejas que quedan" if blocked else "No quedan perros %s suficientes para las ovejas que faltan" % COLOUR_PLURALS.get(loss, loss)
