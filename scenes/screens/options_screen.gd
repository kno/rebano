class_name OptionsScreen
extends Node2D
## The options screen: a cream card with the vibration switch (ON green / OFF grey pill) and a Volver button.
## It saves the setting itself; Root only decides when it shows.

signal back_pressed

const CARD := Rect2(60, 620, 600, 420)
const BTN_VIBRATION := Rect2(100, 760, 520, 180)   # clickable row: label + pill
const PILL := Rect2(430, 810, 160, 80)
const BTN_BACK := Rect2(120, 1140, 480, 116)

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
	var p := Buttons.point(self, event)
	if BTN_VIBRATION.has_point(p):
		toggle_vibration()
		Settings.vibrate_if_enabled()   # feedback when turning it on; silent when off
	elif BTN_BACK.has_point(p):
		back_pressed.emit()

func _draw() -> void:
	Buttons.meadow(self)
	Buttons.sheep(self, Vector2(360, 260), "sky", 1.0, 0.0, 4.0)
	for k in 3:
		Buttons.sheep(self, Vector2(150 + k * 210, 1420), ["coral", "sky", "lime"][k], 1.0 if k != 1 else -1.0, 0.0, 2.4)
	Buttons.title(self, Vector2(0, 500), "Opciones", 110)
	Buttons.card(self, CARD)
	draw_string(Kit.title_font(600), Vector2(100, 700), "Ajustes", HORIZONTAL_ALIGNMENT_LEFT, 520, 40, Color(Kit.TINTA, 0.6))
	draw_string(Kit.title_font(600), Vector2(100, PILL.position.y + 56), "Vibración", HORIZONTAL_ALIGNMENT_LEFT, 320, 54, Kit.TINTA)
	_switch()
	Buttons.secondary(self, BTN_BACK, "Volver", 52)

func _switch() -> void:
	var s := StyleBoxFlat.new()
	s.set_corner_radius_all(40)
	s.bg_color = Color("8EDB48") if vibration else Color("B9B5A8")
	s.border_color = Kit.TINTA
	s.set_border_width_all(6)
	draw_style_box(s, PILL)
	var knob := PILL.position + Vector2(PILL.size.x - 40 if vibration else 40, 40)
	draw_circle(knob, 26, Kit.CREMA)
	draw_arc(knob, 26, 0, TAU, 24, Kit.TINTA, 5.0)
	var txt := PILL.position + Vector2(18 if vibration else 62, 52)
	draw_string(Kit.title_font(700), txt, "ON" if vibration else "OFF", HORIZONTAL_ALIGNMENT_LEFT, 80, 34, Kit.TINTA)
