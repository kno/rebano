class_name DogBench
extends Node2D
## The dog bench at the bottom (wooden panel of the proposal): a cream card per lane with its front dog big on a coloured
## cushion, up to two dark tiles below with the next dogs, a wooden gate above it and a "+N" badge for the rest.
## Turns touches into `tapped` / `hold_started` / `hold_ended`. It never decides: Game asks the sim.

signal tapped(index: int)
signal hold_started(index: int)
signal hold_ended

const S := Kit.SCALE
const PANEL_TOP := 664.0 * S    # the wooden panel runs from here to the bottom of the screen
const LANE_PITCH := 94.0 * S
const SLOT_WIDTH := 88.0 * S    # a lane card
const CARD_Y := 688.0 * S
const CARD_HEIGHT := 92.0 * S
const ZONE_Y := 638.0 * S       # the front dog's tap zone: the proposal's button over the gate and the card
const ZONE_HEIGHT := 142.0 * S
const VISIBLE := 3              # dogs drawn per lane: the front one + the next two
const FRONT_SCALE := 0.8 * S    # px per art unit of the front dog (80x68 box of the proposal)
const TILE_COLOUR := Color("6B4326")
const HINT_RECT := Rect2(185.0, 1112.0, 350.0, 50.0)
const HOLD_TIME := 0.4
const SHAKE_TIME := 0.35      # a refused dog shakes this long
const SHAKE_AMPLITUDE := 9.0

var snap: Dictionary = {}     # LevelSim.snapshot(), set by Game
var dogs: Array[Dog] = []
var lanes: Array = []         # LevelSim.lanes(): bench indices per lane, front first
var playing := true
var locked := false   # set while a menu covers the field: touches are ignored
var show_hint := true
var shown_dog := -1   # bench index whose sight the field shows (held, or the blocked-loss rotation): framed with a halo
var _press := -1
var _hold := 0.0
var _holding := false
var _shake_dog := -1
var _shake_left := 0.0
var _gates: Array[float] = []   # openness of each lane's gate, 0 closed .. 1 open (view state, frame time)

# Left edge of lane `l`'s card with `n` lanes: the proposal's 94 px pitch, centred (the 4 lanes of level 10 sit as in the design).
static func card_left(n: int, l: int) -> float:
	return (390.0 - (n * 94.0 - 6.0)) / 2.0 * S + l * LANE_PITCH

# Centres of the n lane cards.
static func slot_xs(n: int) -> Array[float]:
	var xs: Array[float] = []
	for i in n:
		xs.append(card_left(n, i) + SLOT_WIDTH / 2.0)
	return xs

static func card_rect(n: int, l: int) -> Rect2:
	return Rect2(card_left(n, l), CARD_Y, SLOT_WIDTH, CARD_HEIGHT)

static func zone_rect(n: int, l: int) -> Rect2:
	return Rect2(card_left(n, l), ZONE_Y, SLOT_WIDTH, ZONE_HEIGHT)

# Centre of the front dog's art (the 80x68 box at card x+4, y 700).
static func front_pos_of(n: int, l: int) -> Vector2:
	return Vector2(card_left(n, l) + 44.0 * S, 700.0 * S + 34.0 * S)

# Dark tile of the dog on row `k` (1 or 2). A lane of three dogs gets two thinner tiles so all fit above the screen's bottom;
# a lane of one or two dogs has the proposal's 68x48 tile.
static func tile_rect(n: int, l: int, k: int, three: bool) -> Rect2:
	var x := card_left(n, l)
	if not three:
		return Rect2(x + 10.0 * S, 786.0 * S, 68.0 * S, 48.0 * S)
	if k == 1:
		return Rect2(x + 10.0 * S, 784.0 * S, 68.0 * S, 29.0 * S)
	return Rect2(x + 18.0 * S, 816.0 * S, 52.0 * S, 25.0 * S)

# Px per art unit of the dog drawn on the tile of row `k`.
static func tile_scale(k: int, three: bool) -> float:
	if not three:
		return 39.0 / 82.0 * S
	return (24.0 if k == 1 else 20.0) / 82.0 * S

func front_pos(lane: int) -> Vector2:
	return front_pos_of(lanes.size(), lane)

# Bench index of the front dog of `lane`, or -1.
func _front(lane: int) -> int:
	if snap.is_empty():
		return -1
	return snap["fronts"][lane]

# Bench index of the FRONT dog under `p` (queued dogs behind are not tappable), or -1.
func dog_at(p: Vector2) -> int:
	for l in lanes.size():
		var f := _front(l)
		if f >= 0 and zone_rect(lanes.size(), l).has_point(p):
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
	_gates.resize(lanes.size())
	for l in lanes.size():
		_gates[l] = GateArt.step(_gates[l], 1.0 if GateArt.is_open(snap, dogs, l) else 0.0, delta)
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

# Closes every gate at once (a level starts or restarts).
func reset_gates() -> void:
	_gates.clear()
	_gates.resize(lanes.size())

# Openness (0..1) of lane `l`'s gate.
func gate_openness(l: int) -> float:
	return _gates[l] if l < _gates.size() else 0.0

func held_dog() -> int:
	return _press if _holding else -1

func _draw() -> void:
	if lanes.is_empty() or snap.is_empty():
		return
	var n := lanes.size()
	var pulse := 0.5 + 0.5 * sin(Time.get_ticks_msec() / 1000.0 * 5.0)
	draw_rect(Rect2(0, PANEL_TOP, 720.0, FieldView.SCREEN.y - PANEL_TOP), Kit.MADERA)
	var lefts := []
	var open := []
	for l in n:
		lefts.append(card_left(n, l))
		open.append(gate_openness(l))
		var waiting: Array[int] = []
		for i in lanes[l]:
			if not snap["used"][i]:
				waiting.append(i)
		_draw_lane(l, n, waiting, pulse)
	GateArt.draw_strip(self, lefts, open)
	if show_hint and playing:
		var a := 0.6 + 0.4 * pulse
		Kit.draw_pill(self, HINT_RECT)
		draw_string(Kit.text_font(800), HINT_RECT.position + Vector2(0, 33.0), "¡Toca un perro!", HORIZONTAL_ALIGNMENT_CENTER, HINT_RECT.size.x, 26, Color(Kit.TINTA, a))

func _draw_lane(l: int, n: int, waiting: Array[int], pulse: float) -> void:
	var card := card_rect(n, l)
	var border := Kit.TINTA
	if not waiting.is_empty() and waiting[0] == shown_dog:
		border = Kit.ACENTO   # the shown dog's card wears the active colour as its own border: no extra frame
	Cards.lane_card(self, card, border)
	if waiting.is_empty():
		return
	var three: bool = lanes[l].size() >= VISIBLE
	for k in range(mini(waiting.size(), VISIBLE) - 1, 0, -1):   # queued dogs, on their dark tiles
		var tile := tile_rect(n, l, k, three)
		var ts := StyleBoxFlat.new()
		ts.bg_color = TILE_COLOUR
		ts.set_corner_radius_all(int(round(14.0 * S * (tile.size.y / (48.0 * S)))))
		draw_style_box(ts, tile)
		DogArt.draw(self, tile.get_center(), 1.0, tile_scale(k, three), dogs[waiting[k]].colour)
	var i := waiting[0]
	var stuck: bool = snap["no_target"].has(i)   # sees no sheep of its colour: cannot go out
	DogArt.draw(self, front_pos_of(n, l) + Vector2(shake_offset(i), 0.0), 1.0, FRONT_SCALE, dogs[i].colour, stuck)
	var qpos: int = snap["queue"].find(i)
	if qpos >= 0:   # tapped while another dog is out: its turn number
		var qb := card.position + Vector2(17.0, 16.0) * S
		draw_circle(qb, 12.0 * S, Kit.TINTA)
		draw_circle(qb, 10.0 * S, Kit.ACENTO)
		draw_string(Kit.title_font(700), qb + Vector2(-18.0, 4.5 * S), "%dº" % (qpos + 1), HORIZONTAL_ALIGNMENT_CENTER, 36, int(13.0 * S), Kit.TINTA)
	if waiting.size() > VISIBLE:   # more dogs than rows: "+N" at the corner of the last tile
		var last := tile_rect(n, l, VISIBLE - 1, three)
		var bc := last.end - Vector2(2.0, 2.0) * S
		draw_circle(bc, 11.0 * S, Kit.TINTA)
		draw_circle(bc, 9.0 * S, Kit.ACENTO)
		draw_string(Kit.title_font(700), bc + Vector2(-20.0, 4.0 * S), "+%d" % (waiting.size() - VISIBLE), HORIZONTAL_ALIGNMENT_CENTER, 40, int(11.0 * S), Kit.TINTA)
