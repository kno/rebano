class_name StartScreen
extends Node2D
## The title screen: meadow, big logo sheep, "Rebaño" title and the Jugar/Niveles/Opciones buttons, with a few
## sheep wandering the grass below. It only draws and asks; Root decides what to do.

signal play_pressed
signal levels_pressed
signal options_pressed

const BTN_PLAY := Rect2(100, 800, 520, 140)
const BTN_LEVELS := Rect2(110, 1000, 500, 116)
const BTN_OPTIONS := Rect2(110, 1150, 500, 116)
const LOGO := Vector2(360, 330)

var _t := 0.0
var _sheep := []   # {x, dir, speed, colour, y, phase}

func _ready() -> void:
	_sheep = [
		{"x": 120.0, "dir": 1.0, "speed": 40.0, "colour": "coral", "y": 1345.0, "phase": 0.0},
		{"x": 420.0, "dir": -1.0, "speed": 32.0, "colour": "sky", "y": 1415.0, "phase": 2.1},
		{"x": 260.0, "dir": 1.0, "speed": 46.0, "colour": "lime", "y": 1485.0, "phase": 4.2},
	]

func _process(delta: float) -> void:
	_t += delta
	for s in _sheep:
		s["x"] += s["dir"] * s["speed"] * delta
		if s["x"] < 80.0:
			s["x"] = 80.0
			s["dir"] = 1.0
		elif s["x"] > 640.0:
			s["x"] = 640.0
			s["dir"] = -1.0
	queue_redraw()

func _unhandled_input(event: InputEvent) -> void:
	if not visible or not (event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed):
		return
	var p := Buttons.point(self, event)
	if BTN_PLAY.has_point(p):
		play_pressed.emit()
	elif BTN_LEVELS.has_point(p):
		levels_pressed.emit()
	elif BTN_OPTIONS.has_point(p):
		options_pressed.emit()

func _draw() -> void:
	Buttons.meadow(self)
	Buttons.sheep(self, LOGO, "coral", 1.0, absf(sin(_t * 3.0)) * 6.0, 5.0)
	Buttons.title(self, Vector2(0, 640), "Rebaño", 150)
	draw_string(Kit.text_font(800), Vector2(0, 710), "Lleva cada oveja a su corral", HORIZONTAL_ALIGNMENT_CENTER, 720, 36, Kit.TINTA)
	Buttons.primary(self, BTN_PLAY, "Jugar", 72)
	Buttons.secondary(self, BTN_LEVELS, "Niveles", 52)
	Buttons.secondary(self, BTN_OPTIONS, "Opciones", 52)
	for s in _sheep:
		var bob := absf(sin(_t * 8.0 + s["phase"])) * 4.0
		Buttons.sheep(self, Vector2(s["x"], s["y"]), s["colour"], s["dir"], bob, 2.4)
