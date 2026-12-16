class_name DogBench
extends Node2D
## The dog bench at the bottom: draws lane columns (front dog + queued colours) and queue badges, and turns touches into
## `tapped` / `hold_started` / `hold_ended`. It never decides: Game asks the sim.

signal tapped(index: int)
signal hold_started(index: int)
signal hold_ended

const SLOT_WIDTH := 104.0     # a lane column
const SIDE_MARGIN := 24.0
const VISIBLE := 3            # dogs drawn per lane: the front one + the next two
const ROW_Y := [1131.0, 1195.0, 1253.0]   # centre of row 0 (front dog, top) .. row 2; field ends ~y=1070
const FRONT_SCALE := 1.45
const QUEUE_SCALE := 1.05
const FRONT_SIZE := 100.0     # front dog's tap box (square)
const HINT_Y := 1080.0
const HOLD_TIME := 0.4
const SHAKE_TIME := 0.35      # a refused dog shakes this long
const SHAKE_AMPLITUDE := 9.0

var snap: Dictionary = {}     # LevelSim.snapshot(), set by Game
var dogs: Array[Dog] = []
var lanes: Array = []         # LevelSim.lanes(): bench indices per lane, front first
var playing := true
var locked := false   # set while a menu covers the field: touches are ignored
var show_hint := true
var shown_dog := -1   # bench index whose sight the field shows (held, or the blocked-loss rotation): framed with a pulsing halo
var _press := -1
var _hold := 0.0
var _holding := false
var _shake_dog := -1
var _shake_left := 0.0

# Centres of n lane columns, evenly spread over the screen width, each at least SLOT_WIDTH apart and inside it.
static func slot_xs(n: int, width := 720.0) -> Array[float]:
	var xs: Array[float] = []
	var step := (width - 2.0 * SIDE_MARGIN) / maxf(n, 1)
	for i in n:
		xs.append(SIDE_MARGIN + step * (i + 0.5))
	return xs

# Centre y of row `k` (0 = front dog on top, then the queued ones below it in order).
static func row_y(k: int) -> float:
	return ROW_Y[k]

# Vertical extent (top, bottom) of the dog sprite drawn on row `k`.
static func row_span(k: int) -> Vector2:
	var sc := FRONT_SCALE if k == 0 else QUEUE_SCALE
	return Vector2(row_y(k) - 30.0 * sc, row_y(k) + 21.0 * sc)

func front_pos(lane: int) -> Vector2:
	return Vector2(slot_xs(lanes.size())[lane], row_y(0))

# Bench index of the front dog of `lane`, or -1.
func _front(lane: int) -> int:
	if snap.is_empty():
		return -1
	return snap["fronts"][lane]

# Bench index of the FRONT dog under `p` (queued dogs behind are not tappable), or -1.
func dog_at(p: Vector2) -> int:
	for l in lanes.size():
		var f := _front(l)
		if f >= 0 and Rect2(front_pos(l) - Vector2(SLOT_WIDTH, FRONT_SIZE) / 2.0, Vector2(SLOT_WIDTH, FRONT_SIZE)).has_point(p):
			return f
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
	_shake_left = maxf(_shake_left - delta, 0.0)
	queue_redraw()

# Shakes the dog at bench index `i` briefly (refused: it sees no sheep). Purely visual.
func shake(i: int) -> void:
	_shake_dog = i
	_shake_left = SHAKE_TIME

# Horizontal offset of dog `i` at this moment of its shake (0 when it is not shaking).
func shake_offset(i: int) -> float:
	if i != _shake_dog or _shake_left <= 0.0:
		return 0.0
	return sin(_shake_left / SHAKE_TIME * TAU * 3.0) * SHAKE_AMPLITUDE * (_shake_left / SHAKE_TIME)

func held_dog() -> int:
	return _press if _holding else -1

func _draw() -> void:
	if lanes.is_empty() or snap.is_empty():
		return
	var font := ThemeDB.fallback_font
	var pulse := 0.5 + 0.5 * sin(Time.get_ticks_msec() / 1000.0 * 5.0)
	for l in lanes.size():
		var x: float = slot_xs(lanes.size())[l]
		var waiting: Array[int] = []
		for i in lanes[l]:
			if not snap["used"][i]:
				waiting.append(i)
		if waiting.is_empty():
			continue
		for k in range(mini(waiting.size(), VISIBLE) - 1, -1, -1):   # far rows first
			var i := waiting[k]
			var fcol: Color = Palette.COLOURS[dogs[i].colour]
			var c := Vector2(x + shake_offset(i), row_y(k))
			var stuck: bool = k == 0 and snap["no_target"].has(i)   # sees no sheep of its colour: cannot go out
			if stuck:
				fcol = fcol.lerp(Color(0.6, 0.6, 0.6), 0.7)
			var sc := FRONT_SCALE if k == 0 else QUEUE_SCALE
			draw_set_transform(c + Vector2(0, 17.0 * sc), 0.0, Vector2(1.0, 0.3))
			draw_circle(Vector2.ZERO, 31.0 * sc, fcol.darkened(0.45))
			draw_circle(Vector2.ZERO, 28.0 * sc, fcol)
			draw_circle(Vector2(0, -3), 22.0 * sc, fcol.lightened(0.25))
			draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
			if k == 0:
				if i == shown_dog:
					draw_circle(c, 62.0 + pulse * 6.0, Color(1, 1, 1, 0.25 + 0.2 * pulse))
					draw_arc(c, 62.0, 0.0, TAU, 40, Color.WHITE, 5.0)
				if show_hint and playing and not stuck:
					draw_arc(c + Vector2(0, 0), 58.0 + pulse * 6.0, PI, TAU, 32, Color(1, 1, 1, 0.9 - pulse * 0.5), 4.0)
				var qpos: int = snap["queue"].find(i)
				if qpos >= 0:
					draw_arc(c + Vector2(0, 0), 58.0, PI, TAU, 32, Color(1, 0.95, 0.4, 0.55 + 0.35 * pulse), 4.0)
			DogArt.draw(self, c, 1.0, sc, fcol, stuck)
			if k == 0:
				var qpos2: int = snap["queue"].find(i)
				if qpos2 >= 0:
					var qb := c + Vector2(-44, -24)
					draw_circle(qb, 18.0, Palette.INK)
					draw_circle(qb, 15.5, Color(1, 0.92, 0.35))
					draw_string(font, qb + Vector2(-18, 7), "%dº" % (qpos2 + 1), HORIZONTAL_ALIGNMENT_CENTER, 36, 20, Palette.INK)
		if waiting.size() > VISIBLE:
			draw_string(font, Vector2(x + 24, row_y(VISIBLE - 1) + 30), "+%d" % (waiting.size() - VISIBLE), HORIZONTAL_ALIGNMENT_LEFT, 40, 18, Palette.INK)
	if show_hint and playing:
		draw_string(font, Vector2(0, HINT_Y), "¡Toca un perro!", HORIZONTAL_ALIGNMENT_CENTER, 720, 24, Color(0.1, 0.25, 0.1, 0.6 + 0.4 * pulse))
