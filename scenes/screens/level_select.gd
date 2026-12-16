class_name LevelSelect
extends Node2D
## The level picker: a 3-column grid of cream tiles (number, 3-star slot, done / current / locked) and a Volver
## button. It only draws and asks; Root decides.

signal level_chosen(index: int)
signal back_pressed

const COLS := 3
const GAP := 20.0
# Tile area: below the title, above Volver. tile_rect derives the tile size from the level count,
# so the grid fits whatever Levels.PATHS holds (13 now; reworked again for 22 in T8).
const GRID := Rect2(40, 320, 640, 1060)
const BTN_BACK := Rect2(120, 1390, 480, 116)
const TITLE_BASE := Vector2(0, 230)

var completed := 0
# Best stars per level index (0..3); T3 fills it. Missing = 0 (empty slots).
var stars: Dictionary = {}

func _ready() -> void:
	completed = Progress.load_completed()

func tile_rect(i: int) -> Rect2:
	var rows := ceili(float(Levels.PATHS.size()) / float(COLS))
	var col := i % COLS
	var row := floori(float(i) / COLS)
	var tw := (GRID.size.x - float(COLS - 1) * GAP) / float(COLS)
	var th := (GRID.size.y - float(rows - 1) * GAP) / float(rows)
	return Rect2(GRID.position + Vector2(col * (tw + GAP), row * (th + GAP)), Vector2(tw, th))

func _unhandled_input(event: InputEvent) -> void:
	if not visible or not (event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed):
		return
	var p := Buttons.point(self, event)
	if BTN_BACK.has_point(p):
		back_pressed.emit()
		return
	for i in Levels.PATHS.size():
		if Progress.state_for(i, completed) >= 1 and tile_rect(i).has_point(p):
			level_chosen.emit(i)
			return

func _draw() -> void:
	Buttons.meadow(self)
	Buttons.title(self, TITLE_BASE, "Elige un nivel", 78)
	for i in Levels.PATHS.size():
		_tile(i)
	Buttons.secondary(self, BTN_BACK, "Volver", 52)

func _tile(i: int) -> void:
	var r := tile_rect(i)
	var state := Progress.state_for(i, completed)   # 0 locked, 1 current, 2 done
	var fill := Color("D9D2BF") if state == 0 else (Color("FFE9A8") if state == 1 else Kit.CREMA)
	Buttons.card(self, r, fill)
	var ink := Color(Kit.TINTA, 0.4) if state == 0 else Kit.TINTA
	# Vertical offsets are fractions of the tile height (proportions of the original 200x230 tile)
	# so the look holds as tile_rect sizes the grid to the level count.
	draw_string(Kit.title_font(700), r.position + Vector2(0, r.size.y * 0.52), str(i + 1), HORIZONTAL_ALIGNMENT_CENTER, r.size.x, r.size.y * 0.40, ink)
	if state == 0:
		var c := r.position + Vector2(r.size.x / 2.0, r.size.y * 0.21)
		draw_arc(c + Vector2(0, -6), 14, PI, TAU, 16, ink, 6.0)
		draw_rect(Rect2(c + Vector2(-20, -6), Vector2(40, 30)), ink)
	elif state == 2:
		var c := r.position + Vector2(r.size.x - 34, 34)
		draw_circle(c, 20, Kit.VERDE)
		draw_polyline(PackedVector2Array([c + Vector2(-9, 0), c + Vector2(-3, 7), c + Vector2(10, -8)]), Kit.TINTA, 5.0, true)
	var got := int(stars.get(i, 0))
	for s in 3:
		_star(r.position + Vector2(r.size.x / 2.0 + (s - 1) * 56, r.size.y * 0.78), 24.0, s < got, state == 0)

func _star(c: Vector2, r: float, filled: bool, locked: bool) -> void:
	var pts := PackedVector2Array()
	for k in 10:
		var rad := r if k % 2 == 0 else r * 0.45
		pts.append(c + Vector2.from_angle(-PI / 2 + k * PI / 5) * rad)
	draw_colored_polygon(pts, Kit.ACENTO if filled else Color(Kit.TINTA, 0.12 if locked else 0.2))
	draw_polyline(pts + PackedVector2Array([pts[0]]), Kit.TINTA if filled else Color(Kit.TINTA, 0.35), 3.0, true)
