class_name StartScreen
extends Node2D
## The title screen: sky, sun, clouds, logo sheep, title and the Jugar/Niveles/Opciones buttons, with a
## few sheep wandering the grass below. It only draws and asks; Root decides what to do.

signal play_pressed
signal levels_pressed
signal options_pressed

const SKY_TOP := Color("cfe9ff")
const SKY_LOW := Color("e7f5d9")
const GRASS := Color("a8d89a")
const WOOD := Color("b5885a")
const WOOD_DARK := Color("8a6238")
const CREAM := Color("fff6e8")

const BTN_PLAY := Rect2(130, 490, 460, 120)
const BTN_LEVELS := Rect2(130, 650, 460, 100)
const BTN_OPTIONS := Rect2(130, 790, 460, 100)

var _t := 0.0
var _sheep := []   # {x, dir, speed, colour, y, phase}
var _scenery: Array = []

func _ready() -> void:
	_sheep = [
		{"x": 120.0, "dir": 1.0, "speed": 40.0, "colour": "coral", "y": 990.0, "phase": 0.0},
		{"x": 420.0, "dir": -1.0, "speed": 32.0, "colour": "sky", "y": 1080.0, "phase": 2.1},
		{"x": 260.0, "dir": 1.0, "speed": 46.0, "colour": "lime", "y": 1170.0, "phase": 4.2},
	]
	var rng := RandomNumberGenerator.new()
	rng.seed = 77
	for i in 22:
		_scenery.append({"p": Vector2(rng.randf_range(50, 670), rng.randf_range(480, 1240)), "k": rng.randi_range(0, 2), "r": rng.randf()})

func _process(delta: float) -> void:
	_t += delta
	for s in _sheep:
		s["x"] += s["dir"] * s["speed"] * delta
		if s["x"] < 60.0:
			s["x"] = 60.0
			s["dir"] = 1.0
		elif s["x"] > 660.0:
			s["x"] = 660.0
			s["dir"] = -1.0
	queue_redraw()

func _unhandled_input(event: InputEvent) -> void:
	if not visible or not (event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed):
		return
	var p: Vector2 = get_viewport().get_canvas_transform().affine_inverse() * (event as InputEventMouse).position
	if BTN_PLAY.has_point(p):
		play_pressed.emit()
	elif BTN_LEVELS.has_point(p):
		levels_pressed.emit()
	elif BTN_OPTIONS.has_point(p):
		options_pressed.emit()

func _draw() -> void:
	# Sky bands then grass.
	var horizon := 470.0
	var bands := 10
	for i in bands:
		var f := float(i) / float(bands - 1)
		draw_rect(Rect2(0, horizon * i / bands, 720, horizon / bands + 1), SKY_TOP.lerp(SKY_LOW, f))
	draw_rect(Rect2(0, horizon, 720, 1280 - horizon), GRASS)
	for s in _scenery:
		var p: Vector2 = s["p"]
		match int(s["k"]):
			0:
				var g := Palette.GRASS.darkened(0.12)
				draw_line(p, p + Vector2(-4, -9), g, 2.5)
				draw_line(p, p + Vector2(0, -11), g, 2.5)
				draw_line(p, p + Vector2(4, -9), g, 2.5)
			1:
				for a in 5:
					draw_circle(p + Vector2.from_angle(a * TAU / 5.0 + s["r"] * TAU) * 3.4, 2.6, Palette.FLOWER_PINK)
				draw_circle(p, 2.2, Palette.FLOWER_YELLOW)
			2:
				for a in 5:
					draw_circle(p + Vector2.from_angle(a * TAU / 5.0 + s["r"] * TAU) * 3.0, 2.2, Palette.FLOWER_WHITE)
				draw_circle(p, 1.8, Palette.FLOWER_YELLOW)
	# Sun and clouds.
	draw_circle(Vector2(620, 120), 46, Color("ffd66b"))
	draw_circle(Vector2(620, 120), 60, Color(1, 0.84, 0.42, 0.3))
	_cloud(Vector2(120, 150))
	_cloud(Vector2(430, 240))
	# Logo sheep + title.
	SheepArt.draw(self, Vector2(360, 300), -PI / 2, Palette.COLOURS["coral"].lerp(Color.WHITE, 0.25), sin(_t * 3.0) * 1.5, Vector2(2.6, 2.6))
	var font := ThemeDB.fallback_font
	draw_string(font, Vector2(0, 424), "Rebaño", HORIZONTAL_ALIGNMENT_CENTER, 720, 64, Color(WOOD_DARK, 0.9))
	draw_string(font, Vector2(0, 420), "Rebaño", HORIZONTAL_ALIGNMENT_CENTER, 720, 64, CREAM)
	draw_string(font, Vector2(0, 452), "Lleva cada oveja a su redil", HORIZONTAL_ALIGNMENT_CENTER, 720, 22, Color(0.24, 0.32, 0.2))
	# Buttons.
	_button(BTN_PLAY, "Jugar", 44)
	_button(BTN_LEVELS, "Niveles", 38)
	_button(BTN_OPTIONS, "Opciones", 38)
	# Wandering sheep.
	for s in _sheep:
		var bob := sin(_t * 8.0 + s["phase"]) * 2.0
		var heading := 0.0 if s["dir"] > 0 else PI
		SheepArt.draw(self, Vector2(s["x"], s["y"]), heading, Palette.COLOURS[s["colour"]].lerp(Color.WHITE, 0.25), bob)

func _cloud(c: Vector2) -> void:
	draw_circle(c, 22, Color(1, 1, 1, 0.95))
	draw_circle(c + Vector2(26, 4), 16, Color(1, 1, 1, 0.95))
	draw_circle(c + Vector2(-26, 6), 15, Color(1, 1, 1, 0.95))

func _button(r: Rect2, label: String, size: int) -> void:
	var style := StyleBoxFlat.new()
	style.bg_color = WOOD
	style.border_color = WOOD_DARK
	style.set_border_width_all(4)
	style.set_corner_radius_all(18)
	style.shadow_color = Color(WOOD_DARK, 0.5)
	style.shadow_size = 6
	draw_style_box(style, r)
	draw_string(ThemeDB.fallback_font, r.position + Vector2(0, r.size.y / 2 + size * 0.35), label,
		HORIZONTAL_ALIGNMENT_CENTER, int(r.size.x), size, CREAM)
