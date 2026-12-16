class_name LevelSelect
extends Node2D
## The level picker: a 3-column grid of the ten levels with done / playable / locked states and a back
## arrow. It only draws and asks; Root decides.

signal level_chosen(index: int)
signal back_pressed

const BG := Color("8fbf82")
const CREAM := Color("fff6e8")
const WOOD_DARK := Color("8a6238")
const INK := Color("241f1a")
const LOCKED_BG := Color("d9d2c4")
const LOCKED_INK := Color("8f867a")

const COLS := 3
const TILE := Vector2(190, 168)
const GAP := 20.0
const ORIGIN := Vector2(55, 250)
const BACK := Vector2(64, 64)
const BACK_R := 36.0

var completed := 0

func _ready() -> void:
	completed = Progress.load_completed()

func tile_rect(i: int) -> Rect2:
	var col := i % COLS
	var row := floori(float(i) / COLS)
	return Rect2(ORIGIN + Vector2(col * (TILE.x + GAP), row * (TILE.y + GAP)), TILE)

func _unhandled_input(event: InputEvent) -> void:
	if not visible or not (event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed):
		return
	var p: Vector2 = get_viewport().get_canvas_transform().affine_inverse() * (event as InputEventMouse).position
	if p.distance_to(BACK) <= BACK_R:
		back_pressed.emit()
		return
	for i in Levels.PATHS.size():
		if Progress.state_for(i, completed) >= 1 and tile_rect(i).has_point(p):
			level_chosen.emit(i)
			return

func _draw() -> void:
	draw_rect(Rect2(0, 0, 720, 1280), BG)
	var font := ThemeDB.fallback_font
	draw_string(font, Vector2(0, 174), "Elige un nivel", HORIZONTAL_ALIGNMENT_CENTER, 720, 40, Color(WOOD_DARK, 0.9))
	draw_string(font, Vector2(0, 170), "Elige un nivel", HORIZONTAL_ALIGNMENT_CENTER, 720, 40, CREAM)
	_back_arrow()
	for i in Levels.PATHS.size():
		_tile(i)

func _back_arrow() -> void:
	draw_circle(BACK, BACK_R, Color("b5885a"))
	draw_arc(BACK, BACK_R, 0, TAU, 32, WOOD_DARK, 4.0)
	var pts := PackedVector2Array([BACK + Vector2(8, -14), BACK + Vector2(-8, 0), BACK + Vector2(8, 14)])
	draw_polyline(pts, CREAM, 5.0)

func _tile(i: int) -> void:
	var r := tile_rect(i)
	var state := Progress.state_for(i, completed)
	var font := ThemeDB.fallback_font
	var def: LevelDef = load(Levels.PATHS[i])
	if state == 0:
		_panel(r, LOCKED_BG, Color(0.71, 0.68, 0.62), true)
		_lock(r)
		draw_string(font, r.position + Vector2(0, r.size.y / 2 + 8), str(i + 1), HORIZONTAL_ALIGNMENT_CENTER, int(r.size.x), 34, LOCKED_INK)
		draw_string(font, r.position + Vector2(0, r.size.y - 26), def.title, HORIZONTAL_ALIGNMENT_CENTER, int(r.size.x), 15, LOCKED_INK)
		return
	_panel(r, CREAM, WOOD_DARK, false)
	draw_string(font, r.position + Vector2(0, r.size.y / 2 + 8), str(i + 1), HORIZONTAL_ALIGNMENT_CENTER, int(r.size.x), 34, INK)
	draw_string(font, r.position + Vector2(0, r.size.y - 26), def.title, HORIZONTAL_ALIGNMENT_CENTER, int(r.size.x), 15, Color(0.42, 0.38, 0.33))
	if state == 2:
		draw_string(font, r.position + Vector2(r.size.x - 34, 34), "✓", HORIZONTAL_ALIGNMENT_LEFT, 40, 26, Color(0.18, 0.49, 0.2))

func _panel(r: Rect2, bg: Color, border: Color, dashed: bool) -> void:
	var style := StyleBoxFlat.new()
	style.bg_color = bg
	style.border_color = border
	style.set_border_width_all(4)
	style.set_corner_radius_all(16)
	if dashed:
		style.border_width_bottom = 0
	draw_style_box(style, r)

func _lock(r: Rect2) -> void:
	var c := r.position + Vector2(r.size.x / 2, 46)
	draw_arc(c + Vector2(0, -8), 10, PI, TAU, 16, LOCKED_INK, 4.0)   # the shackle
	draw_rect(Rect2(c + Vector2(-14, -8), Vector2(28, 22)), LOCKED_INK)  # the body
