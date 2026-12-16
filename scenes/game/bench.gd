class_name DogBench
extends Node2D
## The dog bench at the bottom (wooden panel of the proposal): a cream card per lane with its front dog big on a coloured
## cushion, up to two dark tiles below with the next dogs, a wooden gate above it and a "+N" badge for the rest.
## Turns touches into `tapped` / `hold_started` / `hold_ended`. It never decides: Game asks the sim.

signal tapped(index: int)
signal hold_started(index: int)
signal hold_ended

const S := Kit.SCALE
const PANEL_TOP := 1152.0   # the wooden panel runs from here to the bottom of the screen
const LANE_PITCH := 94.0 * S
const SLOT_WIDTH := 88.0 * S    # a lane card
const CARD_Y := 1156.0
const CARD_HEIGHT := 170.0
const ZONE_Y := 1112.0       # the front dog's tap zone: just below the gate posts, over the card
const ZONE_HEIGHT := 214.0
const VISIBLE := 3              # dogs drawn per lane: the front one + the next two
const FRONT_SCALE := 0.8 * S    # px per art unit of the front dog (80x68 box of the proposal)
const TILE_COLOUR := Color("6B4326")
const HINT_RECT := Rect2(185.0, 1046.0, 350.0, 50.0)
const POWER_SIZE := 96.0      # power-up box: square and thumb-sized (user: below the lanes)
const POWER_Y := 1430.0
const POWER_GAP := 24.0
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
var aiming := false   # set by Game while the stone aims: the ring follows the touch/cursor (T7)
var _press := -1
var _hold := 0.0
var _holding := false
var _shake_dog := -1
var _shake_left := 0.0
var _shake_power := ""        # kind of the power button shaking (refused: no charges, or no dog out)
var _power_shake_left := 0.0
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

# Power-up boxes (user: below the lanes, square, thumb-sized): one per power-up the level carries,
# in jump/stone/whistle order; Game reads them to route taps.
static func _power_kinds(jumps: int, stones: int, whistles: int) -> Array[String]:
	var kinds: Array[String] = []
	if jumps > 0:
		kinds.append("jump")
	if stones > 0:
		kinds.append("stone")
	if whistles > 0:
		kinds.append("whistle")
	return kinds

static func power_rects_for(jumps: int, stones: int, whistles: int) -> Array[Rect2]:
	var kinds := _power_kinds(jumps, stones, whistles)
	var total := kinds.size() * POWER_SIZE + maxi(kinds.size() - 1, 0) * POWER_GAP
	var x := (720.0 - total) / 2.0
	var out: Array[Rect2] = []
	for k in kinds.size():
		out.append(Rect2(x, POWER_Y, POWER_SIZE, POWER_SIZE))
		x += POWER_SIZE + POWER_GAP
	return out

# Rect of one power-up box in bench-local px (the bench sits at the origin), empty when the level has none.
func power_rect(kind: String) -> Rect2:
	var jumps := int(snap.get("jumps", 0))
	var stones := int(snap.get("stones", 0))
	var whistles := int(snap.get("whistles", 0))
	var i := _power_kinds(jumps, stones, whistles).find(kind)
	var rects := power_rects_for(jumps, stones, whistles)
	return rects[i] if i >= 0 else Rect2()

# Centre of the front dog's art (the 80x68 box at card x+4, y 700).
static func front_pos_of(n: int, l: int) -> Vector2:
	return Vector2(card_left(n, l) + 44.0 * S, 1241.0)

# Dark tile of the dog on row `k` (1 or 2). A lane of three dogs gets two thinner tiles so all fit above the screen's bottom;
# a lane of one or two dogs has the proposal's 68x48 tile.
static func tile_rect(n: int, l: int, k: int, three: bool) -> Rect2:
	var x := card_left(n, l)
	if not three:
		return Rect2(x + 10.0 * S, 1333.0, 68.0 * S, 48.0 * S)
	if k == 1:
		return Rect2(x + 10.0 * S, 1330.0, 68.0 * S, 26.0 * S)
	return Rect2(x + 18.0 * S, 1380.0, 52.0 * S, 24.0 * S)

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
	_power_shake_left = maxf(_power_shake_left - delta, 0.0)
	_gates.resize(lanes.size())
	for l in lanes.size():
		_gates[l] = GateArt.step(_gates[l], 1.0 if GateArt.is_open(snap, dogs, l) else 0.0, delta)
	queue_redraw()

# Shakes the dog at bench index `i` briefly (refused: it sees no sheep). Purely visual.
func shake(i: int) -> void:
	_shake_dog = i
	_shake_left = SHAKE_TIME

# Shakes a power button briefly (refused: no charges, or no dog out to whistle). Purely visual.
func shake_power(kind: String) -> void:
	_shake_power = kind
	_power_shake_left = SHAKE_TIME

# Horizontal offset of dog `i` at this moment of its shake (0 when it is not shaking).
func shake_offset(i: int) -> float:
	if i != _shake_dog or _shake_left <= 0.0:
		return 0.0
	return sin(_shake_left / SHAKE_TIME * TAU * 3.0) * SHAKE_AMPLITUDE * (_shake_left / SHAKE_TIME)

# Horizontal offset of the `kind` power button at this moment of its shake (0 when it is not shaking).
func power_shake_offset(kind: String) -> float:
	if kind != _shake_power or _power_shake_left <= 0.0:
		return 0.0
	return sin(_power_shake_left / SHAKE_TIME * TAU * 3.0) * SHAKE_AMPLITUDE * (_power_shake_left / SHAKE_TIME)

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
	_draw_power_buttons()
	if aiming:
		_draw_aim_ring()

# The power-up boxes below the lanes (user): a kit card each, its icon, and one pip per remaining
# charge (the box dims at 0 charges). While the stone aims, its box wears the accent border and the
# ring follows the touch/cursor.
func _draw_power_buttons() -> void:
	for kind in _power_kinds(int(snap.get("jumps", 0)), int(snap.get("stones", 0)), int(snap.get("whistles", 0))):
		var charges := int(snap.get("jumps_left", 0)) if kind == "jump" else int(snap.get(kind + "s", 0))
		_draw_power_button(kind, power_rect(kind), charges)

func _draw_power_button(kind: String, rect: Rect2, charges: int) -> void:
	var r := rect
	r.position.x += power_shake_offset(kind)
	var dim := charges <= 0
	var shadow := StyleBoxFlat.new()
	shadow.bg_color = Color(Kit.TINTA, 0.35)
	shadow.set_corner_radius_all(14)
	draw_style_box(shadow, Rect2(r.position + Vector2(0, 4.0), r.size))
	var card := StyleBoxFlat.new()
	card.bg_color = Kit.CREMA.darkened(0.1) if dim else Kit.CREMA
	card.border_color = Kit.ACENTO if (aiming and kind == "stone") or (kind == "jump" and bool(snap.get("jump_armed", false))) else Kit.TINTA
	card.set_border_width_all(3)
	card.set_corner_radius_all(14)
	draw_style_box(card, r)
	if kind == "stone":
		_draw_stone_icon(r.get_center(), dim)
	elif kind == "jump":
		_draw_jump_icon(r.get_center(), dim)
	else:
		_draw_whistle_icon(r.get_center(), dim)
	for i in charges:   # one pip per remaining charge, as the queue badges (ink ring, yellow core)
		var p := Vector2(r.position.x + 15.0 + i * 14.0, r.end.y - 11.0)
		draw_circle(p, 5.0, Kit.TINTA)
		draw_circle(p, 3.4, Kit.ACENTO)

# The jump: a white hop arc with an arrowhead over an ink pad (the leap mark, as a button glyph).
func _draw_jump_icon(c: Vector2, dim: bool) -> void:
	var a := 0.35 if dim else 1.0
	var col := Color(Kit.TINTA, a)   # ink: the button face is cream, a lightened tint vanishes on it
	draw_arc(c + Vector2(0, 4.0), 13.0, PI, TAU, 16, col, 3.5)
	draw_colored_polygon(PackedVector2Array([c + Vector2(13, 4.0), c + Vector2(20, -2.0), c + Vector2(11, -6.0)]), col)
	draw_circle(c + Vector2(-13, 4.0), 3.0, col)

# The stone: a grey pebble (kit tones, ink outline, hard shadow), dimmed without charges.
func _draw_stone_icon(c: Vector2, dim: bool) -> void:
	var a := 0.35 if dim else 1.0
	draw_circle(c + Vector2(0, 2.0), 15.0, Color(Kit.TINTA, 0.3 * a))                    # hard shadow
	draw_circle(c, 15.0, Color(Kit.TINTA, a))                                             # ink outline
	draw_circle(c, 12.5, Color(Kit.TINTA.lightened(0.5), a))                              # grey fill
	draw_circle(c + Vector2(-4.0, -4.0), 3.5, Color(Kit.TINTA.lightened(0.8), a))         # highlight

# The whistle: an accent body with its mouthpiece and air hole (kit flat shapes, ink outline).
func _draw_whistle_icon(c: Vector2, dim: bool) -> void:
	var a := 0.35 if dim else 1.0
	var part := StyleBoxFlat.new()
	part.bg_color = Color(Kit.ACENTO, a)
	part.border_color = Color(Kit.TINTA, a)
	part.set_border_width_all(3)
	part.set_corner_radius_all(8)
	draw_style_box(part, Rect2(c - Vector2(17.0, 9.0), Vector2(26.0, 18.0)))   # body
	var mouth := StyleBoxFlat.new()
	mouth.bg_color = Color(Kit.ACENTO, a)
	mouth.border_color = Color(Kit.TINTA, a)
	mouth.set_border_width_all(3)
	mouth.set_corner_radius_all(4)
	draw_style_box(mouth, Rect2(c + Vector2(8.0, -5.0), Vector2(11.0, 10.0)))   # mouthpiece
	draw_circle(c + Vector2(-6.0, 0), 3.5, Color(Kit.TINTA, a))                  # air hole

# The aiming ring while the stone aims: the sight-ring look (accent arc + thin ink contour) at the
# touch/cursor, with the stone's grey pebble at its centre.
func _draw_aim_ring() -> void:
	var mp := to_local(get_global_mouse_position())
	var pulse := 0.5 + 0.5 * sin(Time.get_ticks_msec() / 1000.0 * 5.0)
	var a := 0.55 + 0.45 * pulse
	draw_circle(mp, 30.0, Color(1, 1, 1, 0.16 * a))
	draw_circle(mp, 8.0, Color(Kit.TINTA.lightened(0.5), a))
	draw_arc(mp, 26.0, 0.0, TAU, 48, Color(Kit.ACENTO, a), 4.0)
	draw_arc(mp, 26.0, 0.0, TAU, 48, Color(Kit.TINTA, 0.5), 1.5)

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
