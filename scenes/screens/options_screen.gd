class_name OptionsScreen
extends Node2D
## The options screen: same sky/grass/wooden-button look as the start screen, a big vibration switch and
## a Volver button. It saves the setting itself; Root only decides when it shows.

signal back_pressed

const SKY_TOP := Color("cfe9ff")
const SKY_LOW := Color("e7f5d9")
const GRASS := Color("a8d89a")
const WOOD := Color("b5885a")
const WOOD_DARK := Color("8a6238")
const CREAM := Color("fff6e8")

const BTN_VIBRATION := Rect2(110, 520, 500, 120)
const BTN_BACK := Rect2(130, 790, 460, 100)

var vibration := true

func _ready() -> void:
	vibration = Settings.load_vibration()

# Called by Root each time the screen is shown, so it reflects the saved value.
func refresh() -> void:
	vibration = Settings.load_vibration()
	queue_redraw()

func toggle_vibration() -> void:
	vibration = not vibration
	Settings.save_vibration(vibration)
	queue_redraw()

func _unhandled_input(event: InputEvent) -> void:
	if not visible or not (event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed):
		return
	var p: Vector2 = get_viewport().get_canvas_transform().affine_inverse() * (event as InputEventMouse).position
	if BTN_VIBRATION.has_point(p):
		toggle_vibration()
		Settings.vibrate_if_enabled()   # feedback when turning it on; silent when off
	elif BTN_BACK.has_point(p):
		back_pressed.emit()

func _draw() -> void:
	var horizon := 470.0
	var bands := 10
	for i in bands:
		var f := float(i) / float(bands - 1)
		draw_rect(Rect2(0, horizon * i / bands, 720, horizon / bands + 1), SKY_TOP.lerp(SKY_LOW, f))
	draw_rect(Rect2(0, horizon, 720, 1280 - horizon), GRASS)
	draw_circle(Vector2(620, 120), 46, Color("ffd66b"))
	draw_circle(Vector2(620, 120), 60, Color(1, 0.84, 0.42, 0.3))
	var font := ThemeDB.fallback_font
	draw_string(font, Vector2(0, 404), "Opciones", HORIZONTAL_ALIGNMENT_CENTER, 720, 64, Color(WOOD_DARK, 0.9))
	draw_string(font, Vector2(0, 400), "Opciones", HORIZONTAL_ALIGNMENT_CENTER, 720, 64, CREAM)
	_button(BTN_VIBRATION, "Vibración: " + ("Sí" if vibration else "No"), 40, WOOD if vibration else WOOD.darkened(0.25))
	_button(BTN_BACK, "Volver", 38, WOOD)

func _button(r: Rect2, label: String, size: int, fill: Color) -> void:
	var style := StyleBoxFlat.new()
	style.bg_color = fill
	style.border_color = WOOD_DARK
	style.set_border_width_all(4)
	style.set_corner_radius_all(18)
	style.shadow_color = Color(WOOD_DARK, 0.5)
	style.shadow_size = 6
	draw_style_box(style, r)
	draw_string(ThemeDB.fallback_font, r.position + Vector2(0, r.size.y / 2 + size * 0.35), label,
		HORIZONTAL_ALIGNMENT_CENTER, int(r.size.x), size, CREAM)
