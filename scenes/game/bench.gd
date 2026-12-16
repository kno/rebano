class_name DogBench
extends Node2D
## The dog bench at the bottom: draws cushions, dogs, capacity and queue badges, and turns touches into
## `tapped` / `hold_started` / `hold_ended`. It never decides: Game asks the sim.

signal tapped(index: int)
signal hold_started(index: int)
signal hold_ended

const SLOT_WIDTH := 96.0      # a cushion plus its badges
const SIDE_MARGIN := 24.0
const Y := 1190.0
const HOLD_TIME := 0.4

var snap: Dictionary = {}     # LevelSim.snapshot(), set by Game
var dogs: Array[Dog] = []
var playing := true
var locked := false   # set while a menu covers the field: touches are ignored
var show_hint := true
var _press := -1
var _hold := 0.0
var _holding := false

# Centres of n slots, evenly spread over the screen width, each at least SLOT_WIDTH apart and inside it.
static func slot_xs(n: int, width := 720.0) -> Array[float]:
	var xs: Array[float] = []
	var step := (width - 2.0 * SIDE_MARGIN) / maxf(n, 1)
	for i in n:
		xs.append(SIDE_MARGIN + step * (i + 0.5))
	return xs

func slot_pos(i: int) -> Vector2:
	return Vector2(slot_xs(dogs.size())[i], Y)

func dog_at(p: Vector2) -> int:
	for i in dogs.size():
		if Rect2(slot_pos(i) - Vector2(SLOT_WIDTH, SLOT_WIDTH) / 2.0, Vector2(SLOT_WIDTH, SLOT_WIDTH)).has_point(p):
			return i
	return -1

func _unhandled_input(event: InputEvent) -> void:
	if locked:
		return
	if not (event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT):
		return
	if event.pressed:
		_press = dog_at(make_input_local(event).position)
		_hold = 0.0
		_holding = false
	else:
		var was_hold := _holding
		if _press >= 0 and not was_hold:
			tapped.emit(_press)
		_press = -1
		_holding = false
		if was_hold:
			hold_ended.emit()

func _process(delta: float) -> void:
	if _press >= 0 and not _holding:
		_hold += delta
		if _hold >= HOLD_TIME:
			_holding = true
			hold_started.emit(_press)
	queue_redraw()

func held_dog() -> int:
	return _press if _holding else -1

func _draw() -> void:
	if dogs.is_empty() or snap.is_empty():
		return
	var font := ThemeDB.fallback_font
	var pulse := 0.5 + 0.5 * sin(Time.get_ticks_msec() / 1000.0 * 5.0)
	for i in dogs.size():
		var d := dogs[i]
		var used: bool = snap["used"][i]
		var col: Color = Palette.COLOURS[d.colour]
		var c := slot_pos(i)
		var cush := col if not used else Color(0.6, 0.6, 0.6)
		draw_set_transform(c + Vector2(0, 30), 0.0, Vector2(1.0, 0.38))
		draw_circle(Vector2.ZERO, 44.0, cush.darkened(0.45))
		draw_circle(Vector2.ZERO, 40.0, cush)
		draw_circle(Vector2(0, -4), 28.0, cush.lightened(0.25))
		draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
		if not used and show_hint and playing:
			draw_arc(c + Vector2(0, 8), 46.0 + pulse * 8.0, 0.0, TAU, 32, Color(1, 1, 1, 0.9 - pulse * 0.5), 4.0)
		var qpos: int = snap["queue"].find(i)
		if qpos >= 0:
			draw_arc(c + Vector2(0, 8), 50.0, 0.0, TAU, 32, Color(1, 0.95, 0.4, 0.55 + 0.35 * pulse), 4.0)
		DogArt.draw(self, c + Vector2(0, 2 + (4.0 if used else 0.0)), 1.0, 0.95, col, used)
		var bc := c + Vector2(30, -34)
		draw_circle(bc, 15.0, Palette.INK if not used else Color(0.45, 0.45, 0.45))
		draw_circle(bc, 12.5, Color.WHITE)
		draw_string(font, bc + Vector2(-15, 8), str(d.capacity), HORIZONTAL_ALIGNMENT_CENTER, 30, 22, Palette.INK)
		if qpos >= 0:
			var qb := c + Vector2(-30, -34)
			draw_circle(qb, 18.0, Palette.INK)
			draw_circle(qb, 15.5, Color(1, 0.92, 0.35))
			draw_string(font, qb + Vector2(-18, 7), "%dº" % (qpos + 1), HORIZONTAL_ALIGNMENT_CENTER, 36, 20, Palette.INK)
	if show_hint and playing:
		draw_string(font, Vector2(0, 1120), "¡Toca un perro!", HORIZONTAL_ALIGNMENT_CENTER, 720, 28, Color(0.1, 0.25, 0.1, 0.6 + 0.4 * pulse))
