class_name FieldView
extends Node2D
## Draws the field: background, fenced pens, mud patches, sheep, the active dog with its dotted arrow, closed gates as
## wooden door segments (opened gates draw nothing), and a dog's sight: the part of the field its gate cannot see is
## shaded (long-press, or the remaining front dogs after a blocked loss). Reads the sim, never changes it.

const FLASH_TIME := 0.7
const SHADOW := Color(0, 0, 0, 0.45)
# Mud patches: dark olive-brown (Kit.MADERA darkened) at ~0.5 alpha, with a darker 2 px outline.
const MUD_FILL := Color("5C4A2880")
const MUD_EDGE := Color("3F331B")
const SHADOW_REACH := 5000.0            # hedge corners are projected this far from the gate (well outside the field)
const ROTATE_TIME := 1.0                # after a blocked loss, the dog whose sight shows changes every second
# The sim field (70,130)-(650,1070) is drawn OFFSET px lower (the node sits at (0, OFFSET)): the proposal (x1.846) puts the top
# pens at y~233 and the bench from y~1226 on 720x1558. 130 + 100 = 230 (pens top) and 1070 + 100 = 1170 (dog gates), 56 px above
# the bench: the field stays inside its band and the 100 px also clears the header cards (bottom ~y 181).
const FIELD_K := 0.937   # field draw scale: a smaller field so the bench and its power row fit under it
const FIELD_T := 230.0 - 130.0 * FIELD_K   # screen y of sim y 0 under the scale (field top sim 130 -> 230)
const SCREEN := Vector2(720, 1558)
const PEN_SCALE := Kit.SCALE            # pen art is drawn at the proposal's scale
const PEN_CENTRE := Vector2(82, 46)     # interior centre inside pen_*.svg (units)
const PEN_INSET := {"side": 31.0, "top": 87.0}   # px from the pen's opening to the interior centre: as the proposal (side / top and bottom pens)
const HEDGE_SCALE := 1.25
const HEDGE_PITCH := 19.0               # bush spacing of hedge_long.svg (units)
const HEDGE_CAP := 25.5                 # end caps of hedge_long.svg up to the midpoint of the 1st/last bush gap

var sim: LevelSim
var snap: Dictionary = {}               # LevelSim.snapshot(), set by Game
var hold_dog := -1                      # bench index of the dog being held, or -1 (set by Game)
var _rot_t := 0.0                       # seconds since the blocked loss began
var _shadow_gate := Vector2.INF         # gate the cached shadow was computed for
var _shadow_rects: Array[Rect2] = []    # blockers the cached shadow was computed for
var _shadow: Array[PackedVector2Array] = []
var _t := 0.0
var _facing := {}                       # sheep id -> 1 looks right, -1 left
var _dog_dir := 1.0                     # 1 faces right, -1 left
var _last_dog := Vector2.ZERO
var _flash := {}                        # colour -> seconds left of the counter flash
var _last_penned := {}
var _puffs: Array = []                  # wool puffs when a sheep enters its pen

func reset(p_sim: LevelSim) -> void:
	sim = p_sim
	snap = {}
	hold_dog = -1
	_rot_t = 0.0
	_shadow_gate = Vector2.INF
	_shadow_rects = [] as Array[Rect2]
	_shadow = [] as Array[PackedVector2Array]
	_facing.clear()
	_flash.clear()
	_last_penned.clear()
	_puffs.clear()

func _process(delta: float) -> void:
	_t += delta
	if snap.is_empty():
		return
	_advance_rotation(delta)
	for c in snap["penned"]:
		if _last_penned.has(c) and snap["penned"][c] > _last_penned[c]:
			_flash[c] = FLASH_TIME
			_spawn_puffs(c)
		_last_penned[c] = snap["penned"][c]
	for c in _flash.keys():
		_flash[c] -= delta
	for i in range(_puffs.size() - 1, -1, -1):
		_puffs[i]["t"] += delta * 2.2
		if _puffs[i]["t"] >= 1.0:
			_puffs.remove_at(i)
	queue_redraw()

func _draw() -> void:
	draw_rect(Rect2(0, 0, SCREEN.x, SCREEN.y), Kit.PRADERA)
	draw_texture_rect(Kit.art("meadow"), Rect2(0, 0, SCREEN.x, SCREEN.y), false)   # whole screen, incl. under the header and bench
	if sim == null or snap.is_empty():
		return
	draw_set_transform(Vector2(0.0, FIELD_T), 0.0, Vector2(FIELD_K, FIELD_K))   # the field is drawn scaled: sim coords inside
	for colour in sim.pens:
		_draw_pen(colour, sim.pens[colour])
	for hi in sim.flock.hedges.size():
		_draw_hedge(sim.flock.hedges[hi])
	for i in sim.gate_rects().size():
		if sim.gate_open(i):
			_draw_open_field_gate(sim.gate_rects()[i])
		else:
			_draw_field_gate(sim.gate_rects()[i])
			_draw_gate_badge(sim, i)
	_draw_mud()
	var shown := shown_dog()
	var jh := -1
	if shown >= 0:
		jh = jump_hedge_for(sim.bench[shown])
		_draw_shadow(sim.bench[shown], jh)
	_draw_sheep()
	if shown >= 0:
		_draw_sight_marks(sim.bench[shown])
	_draw_active_dog()
	_draw_puffs()
	if shown >= 0 and jh >= 0:
		_draw_leap_mark(sim.flock.hedges[jh].get_center())
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
	_draw_jump_legend()

# Screen <-> sim: the field is drawn scaled by FIELD_K under FIELD_T (game taps convert through these).
func to_screen(p: Vector2) -> Vector2:
	return Vector2(0.0, FIELD_T) + p * FIELD_K

func to_sim(p: Vector2) -> Vector2:
	return (p - Vector2(0.0, FIELD_T)) / FIELD_K

# Pure: the zone a dog at `gate` cannot see, as non-overlapping polygons with straight edges. Per hedge: the convex hull of its
# corners and those corners projected away from the gate (the sim's sight rule, Flock.segment_blocked, is exactly this region),
# clipped to the field, plus the hedge itself; all merged so a translucent fill never darkens twice. Degenerate hulls (gate
# aligned with a hedge side) are dropped.
static func shadow_polygons(gate: Vector2, hedges: Array[Rect2], field: Rect2) -> Array[PackedVector2Array]:
	var field_poly := _rect_polygon(field)
	var pieces: Array[PackedVector2Array] = []
	for h in hedges:
		var pts := PackedVector2Array()
		for c in _rect_polygon(h):
			pts.append(c)
			if not c.is_equal_approx(gate):
				pts.append(gate + (c - gate).normalized() * SHADOW_REACH)
		for poly in Geometry2D.intersect_polygons(Geometry2D.convex_hull(pts), field_poly):
			pieces.append(poly)
		for poly in Geometry2D.intersect_polygons(_rect_polygon(h), field_poly):
			pieces.append(poly)
	var out: Array[PackedVector2Array] = []
	for piece in pieces:
		if absf(_area(piece)) < 0.01:
			continue
		var merged := piece
		var rest: Array[PackedVector2Array] = []
		for q in out:
			var m := Geometry2D.merge_polygons(merged, q)
			if m.size() == 1:
				merged = m[0]
			else:
				rest.append(q)
		rest.append(merged)
		out = rest
	return out

static func _rect_polygon(r: Rect2) -> PackedVector2Array:
	return PackedVector2Array([r.position, Vector2(r.end.x, r.position.y), r.end, Vector2(r.position.x, r.end.y)])

static func _area(poly: PackedVector2Array) -> float:
	var a := 0.0
	for i in poly.size():
		a += poly[i].cross(poly[(i + 1) % poly.size()])
	return a * 0.5

# Bench index of the dog whose sight is shown: the held one, else (blocked loss with front dogs left) the one the rotation
# is on, else -1. Not blocked (colour short of dogs) shows nothing.
func shown_dog() -> int:
	if hold_dog >= 0:
		return hold_dog
	if snap.is_empty() or snap["status"] != LevelSim.LOST or not sim.loss_is_blocked():
		return -1
	var fronts: Array = (snap["fronts"] as Array).filter(func(f): return f >= 0)
	if fronts.is_empty():
		return -1
	return fronts[int(_rot_t / ROTATE_TIME) % fronts.size()]

# The rotation clock runs only while a blocked loss is on screen.
func _advance_rotation(delta: float) -> void:
	if not snap.is_empty() and snap["status"] == LevelSim.LOST:
		_rot_t += delta
	else:
		_rot_t = 0.0

# True if the dog at bench index `dog` sees `sheep_id`: same rule as the sim (line from its gate to the sheep's centre,
# against the sim's blockers: hedges plus the gates not yet opened).
func sheep_visible(dog: int, sheep_id: int) -> bool:
	for s in sim.flock.sheep:
		if s.id == sheep_id:
			return not Flock.segment_blocked(sim.bench[dog].gate, s.position, sim.blockers()) \
				or not sim.jumpable_hedges(sim.bench[dog].gate, s.position).is_empty()
	return false

# The hedge the shown dog would cross for its nearest reachable sheep, or -1: the same per-line rule as
# sheep_visible (jumpable_hedges gates on the armed state and charges), so the shadow opening and the
# bright rings can never disagree. Independent of the front queue: a held queued dog previews its leap too.
func jump_hedge_for(dog: Dog) -> int:
	for s in sim.flock.sheep:
		if s.colour != dog.colour:
			continue
		var hits := sim.jumpable_hedges(dog.gate, s.position)
		if hits.size() == 1:
			return hits[0]
	return -1

# Hedges minus `jump_hedge` (the one a leaping dog crosses: it casts no shadow for it).
static func shadow_hedges(hedges: Array[Rect2], jump_hedge: int) -> Array[Rect2]:
	if jump_hedge < 0 or jump_hedge >= hedges.size():
		return hedges
	var out: Array[Rect2] = []
	for i in hedges.size():
		if i != jump_hedge:
			out.append(hedges[i])
	return out

var _shadow_jump := -1

func _draw_shadow(dog: Dog, jh: int) -> void:
	var hs := shadow_hedges(sim.blockers(), jh)
	if dog.gate != _shadow_gate or jh != _shadow_jump or hs != _shadow_rects:
		_shadow_gate = dog.gate
		_shadow_jump = jh
		_shadow_rects = hs
		_shadow = shadow_polygons(dog.gate, hs, sim.flock.field)
	for poly in _shadow:
		draw_colored_polygon(poly, SHADOW)
		draw_polyline(poly + PackedVector2Array([poly[0]]), SHADOW, 1.0, true)   # antialiased contour

# Gate marker plus a ring on each sheep of the dog's colour: seen = bright ring, hidden behind a hedge = dimmed, red dashed ring.
func _draw_sight_marks(dog: Dog) -> void:
	var col: Color = Palette.COLOURS[dog.colour]
	_draw_eye(dog.gate, col)
	for s in sim.flock.sheep:
		if s.colour != dog.colour:
			continue
		if sheep_visible(sim.bench.find(dog), s.id):
			draw_circle(s.position, 46.0, Color(1, 1, 0.85, 0.35))
			draw_arc(s.position, 36.0, 0.0, TAU, 32, Color.WHITE, 4.0)
			draw_arc(s.position, 36.0, 0.0, TAU, 32, Color(0, 0, 0, 0.5), 1.5)
		else:
			draw_circle(s.position, 33.0, Color(0, 0, 0, 0.4))
			for k in 8:
				draw_arc(s.position, 36.0, k * TAU / 8.0, k * TAU / 8.0 + TAU / 16.0, 6, Color(0.9, 0.15, 0.1), 4.0)

# The point of view of the shown dog: an eye at its gate (sclera, iris in the dog's colour, pupil).
func _draw_eye(p: Vector2, iris: Color) -> void:
	draw_set_transform(p, 0.0, Vector2(1.0, 0.62))
	draw_circle(Vector2.ZERO, 21.0, Palette.OUTLINE)
	draw_circle(Vector2.ZERO, 17.0, Color.WHITE)
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
	draw_circle(p, 10.0, iris)
	draw_circle(p, 4.5, Palette.OUTLINE)
	draw_circle(p + Vector2(-3.0, -3.0), 2.2, Color.WHITE)

func _draw_active_dog() -> void:
	var active: int = snap["active"]
	if active < 0:
		return
	var dp: Vector2 = snap["dog_pos"]
	var ccol: Color = Palette.COLOURS[sim.bench[active].colour]
	var dcol: String = sim.bench[active].colour
	var pen_pos: Vector2 = sim.pens[sim.bench[active].colour].position
	var to_pen := pen_pos - dp
	if absf(to_pen.x) > 1.0 and snap["phase"] == LevelSim.Phase.DRIVE:
		_dog_dir = 1.0 if to_pen.x > 0.0 else -1.0
	elif absf(dp.x - _last_dog.x) > 0.1:
		_dog_dir = 1.0 if dp.x > _last_dog.x else -1.0
	_last_dog = dp
	if snap["phase"] == LevelSim.Phase.DRIVE:
		var dir := to_pen.normalized()
		var end := pen_pos - dir * 40.0
		if (end - dp).length() > 60.0:
			draw_dashed_line(dp + dir * 36.0, end, ccol.darkened(0.25), 5.0, 14.0)
			draw_colored_polygon(PackedVector2Array([end + dir * 22.0, end + dir.orthogonal() * 12.0, end - dir.orthogonal() * 12.0]), ccol.darkened(0.25))
	draw_arc(dp, Flock.FEAR_RADIUS, 0.0, TAU, 64, Color(0, 0, 0, 0.18), 2.0)
	var gait := _t * 16.0 if snap["phase"] == LevelSim.Phase.DRIVE else 0.0
	var hop_scale := 1.1
	var jh := sim.jump_hedge_index()
	if jh >= 0 and jh < sim.hedges().size() and sim.hedges()[jh].grow(10.0).has_point(dp):
		hop_scale = 1.34   # mid-hop over the hedge it leapt
	DogArt.draw(self, dp, _dog_dir, hop_scale, dcol, false, gait)

# Wool puffs that expand and fade when a sheep is penned (render only).
func _spawn_puffs(colour: String) -> void:
	if sim == null or not sim.pens.has(colour):
		return
	var rng := RandomNumberGenerator.new()
	rng.seed = int(Time.get_ticks_msec()) ^ colour.hash()
	var base: Vector2 = sim.pens[colour].position
	for i in 7:
		_puffs.append({
			"p": base + Vector2(rng.randf_range(-26, 26), rng.randf_range(-20, 20)),
			"t": 0.0,
		})

func _draw_puffs() -> void:
	for pf in _puffs:
		var t: float = pf["t"]
		draw_circle(pf["p"], 5.0 + t * 13.0, Color(1, 1, 1, 0.75 * (1.0 - t)))

# Mud patches under the sheep and dogs: brown translucent rects with a darker outline (mud slows, it never blocks).
func _draw_mud() -> void:
	for m in sim.flock.mud:
		draw_rect(m, MUD_FILL, true)
		draw_rect(m, MUD_EDGE, false, 2.0)

# In jump levels a caption band under the header (above the pens), so the automatic leap reads as a
# level rule and not as a glitch — and never fights the bench buttons and hint pill for space.
func _draw_jump_legend() -> void:
	if not sim.jump_level():
		return
	var pill := Rect2(110.0, 990.0, 500.0, 32.0)   # screen px: free grass band between the sheep and the hint
	Kit.draw_pill(self, pill)
	draw_string(Kit.text_font(700), pill.position + Vector2(14.0, 22.0), "Salto: arma el power-up para cruzar un seto", HORIZONTAL_ALIGNMENT_LEFT, pill.size.x - 28.0, 18, Kit.TINTA)

# A hop arc with an arrowhead over a hedge a dog can leap: "this one jumps".
func _draw_leap_mark(c: Vector2) -> void:
	var r := 15.0
	draw_arc(c + Vector2(0, -6), r, PI, TAU, 16, Color.WHITE, 4.0)
	draw_colored_polygon(PackedVector2Array([c + Vector2(r, -6), c + Vector2(r + 8, -12), c + Vector2(r - 1, -16)]), Color.WHITE)
	draw_circle(c + Vector2(-r, -6), 3.5, Color.WHITE)

# Sheep of the kit: colour + symbol; the face flips with the horizontal heading (no rotation) and the sheep bobs while it moves.
func _draw_sheep() -> void:
	for s in sim.flock.sheep:
		var moving: bool = s.velocity.length() > 4.0
		if absf(s.velocity.x) > 4.0:
			_facing[s.id] = 1.0 if s.velocity.x > 0.0 else -1.0
		var bob := absf(sin(_t * 12.0 + s.id)) * 2.0 if moving else 0.0
		SheepArt.draw_team(self, s.position, s.colour, _facing.get(s.id, 1.0), bob)

# Hedge from hedge_long.svg: left cap + n-2 repeated one-bush strips + right cap, so any length keeps round bushes. Vertical
# hedges are the same strip turned 90 deg; a hedge shorter than two bushes is one hedge_round.svg.
func _draw_hedge(h: Rect2) -> void:
	var along_x := h.size.x >= h.size.y
	var length := h.size.x if along_x else h.size.y
	var u := minf(h.size.x, h.size.y) / 24.0 * HEDGE_SCALE   # a 24 px thick sim hedge draws bushes 37 px across (covers its rect)
	var n := roundi((length / u - 2.0 * HEDGE_CAP) / HEDGE_PITCH) + 2
	draw_set_transform(h.get_center(), 0.0 if along_x else PI / 2.0, Vector2(u, u))
	if n < 2:
		draw_texture_rect(Kit.art("hedge_round"), Rect2(-16, -17, 32, 40), false)
	else:
		var tex := Kit.art("hedge_long")
		var k := tex.get_width() / 127.0              # texture px per unit (import scale)
		var total := 2.0 * HEDGE_CAP + HEDGE_PITCH * (n - 2)
		var x := -total * 0.5
		draw_texture_rect_region(tex, Rect2(x, -17, HEDGE_CAP, 40), Rect2(0, 0, HEDGE_CAP * k, 40 * k))
		x += HEDGE_CAP
		for i in n - 2:
			draw_texture_rect_region(tex, Rect2(x, -17, HEDGE_PITCH, 40), Rect2(44.5 * k, 0, HEDGE_PITCH * k, 40 * k))
			x += HEDGE_PITCH
		draw_texture_rect_region(tex, Rect2(x, -17, HEDGE_CAP, 40), Rect2(101.5 * k, 0, HEDGE_CAP * k, 40 * k))
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

# A closed gate: a wooden door segment across its rect — plank door with a post at each end, as the bench gates
# (GateArt's wood), plus a badge cueing its pending trigger. An opened gate draws its posts, a faded
# threshold and the leaves folded open (_draw_open_field_gate).
func _draw_field_gate(g: Rect2) -> void:
	var along_x := g.size.x >= g.size.y
	var door := StyleBoxFlat.new()
	door.bg_color = GateArt.WOOD
	door.border_color = Kit.TINTA
	door.set_border_width_all(3)
	door.set_corner_radius_all(4)
	draw_style_box(door, g)
	var inner := g.grow(-4.0)
	var seam := Color(Kit.TINTA, 0.28)
	var x := inner.position.x + 24.0
	var y := inner.position.y + 24.0
	while (x if along_x else y) < (inner.end.x if along_x else inner.end.y):
		if along_x:
			draw_rect(Rect2(x, inner.position.y, 2.0, inner.size.y), seam)
			x += 24.0
		else:
			draw_rect(Rect2(inner.position.x, y, inner.size.x, 2.0), seam)
			y += 24.0
	if along_x:
		_draw_gate_post(Rect2(g.position.x - 7.0, g.position.y - 5.0, 7.0, g.size.y + 10.0))
		_draw_gate_post(Rect2(g.end.x, g.position.y - 5.0, 7.0, g.size.y + 10.0))
	else:
		_draw_gate_post(Rect2(g.position.x - 5.0, g.position.y - 7.0, g.size.x + 10.0, 7.0))
		_draw_gate_post(Rect2(g.position.x - 5.0, g.end.y, g.size.x + 10.0, 7.0))

func _draw_gate_post(r: Rect2) -> void:
	var post := StyleBoxFlat.new()
	post.bg_color = GateArt.RAIL
	post.border_color = Kit.TINTA
	post.set_border_width_all(2)
	post.set_corner_radius_all(2)
	draw_style_box(post, r)

# An opened gate keeps its posts but shows the passage: a faded threshold with dashed seams and the two
# leaves folded fully open, lying across the posts instead of filling the gate rect.
func _draw_open_field_gate(g: Rect2) -> void:
	var along_x := g.size.x >= g.size.y
	var thr := StyleBoxFlat.new()
	thr.bg_color = Color(Kit.CREMA, 0.26)
	thr.set_corner_radius_all(4)
	draw_style_box(thr, g)
	var seam := Color(Kit.TINTA, 0.20)
	var span := (g.size.x if along_x else g.size.y) - 12.0
	var k := 18.0
	while k < span:
		if along_x:
			draw_rect(Rect2(g.position.x + k, g.position.y + 6.0, 10.0, g.size.y - 12.0), seam)
		else:
			draw_rect(Rect2(g.position.x + 6.0, g.position.y + k, g.size.x - 12.0, 10.0), seam)
		k += 24.0
	if along_x:
		_draw_gate_post(Rect2(g.position.x - 7.0, g.position.y - 5.0, 7.0, g.size.y + 10.0))
		_draw_gate_post(Rect2(g.end.x, g.position.y - 5.0, 7.0, g.size.y + 10.0))
	else:
		_draw_gate_post(Rect2(g.position.x - 5.0, g.position.y - 7.0, g.size.x + 10.0, 7.0))
		_draw_gate_post(Rect2(g.position.x - 5.0, g.end.y, g.size.x + 10.0, 7.0))
	# Leaves folded open: hinged at the posts, swung a quarter turn out of the gate line.
	var leaves: Array[Rect2] = []
	if along_x:
		var y := g.get_center().y
		leaves.append(Rect2(g.position.x - 7.5, y - 30.0, 8.0, 30.0))
		leaves.append(Rect2(g.end.x - 0.5, y - 30.0, 8.0, 30.0))
	else:
		var x := g.get_center().x
		leaves.append(Rect2(x - 30.0, g.position.y - 7.5, 30.0, 8.0))
		leaves.append(Rect2(x, g.end.y - 0.5, 30.0, 8.0))
	for r in leaves:
		var s := StyleBoxFlat.new()
		s.bg_color = GateArt.WOOD_LIGHT
		s.border_color = Kit.TINTA
		s.set_border_width_all(2)
		s.set_corner_radius_all(3)
		draw_style_box(s, r)

# Cue for a gate that has not opened yet: a pulsing halo so the pending change is known, plus the
# trigger itself — the team colour for a release gate, the remaining ticks for a timer gate.
func _draw_gate_badge(sim: LevelSim, i: int) -> void:
	var c := sim.gate_rects()[i].get_center()
	var trig := sim.gate_trigger(i)
	var pulse := 0.35 + 0.65 * (0.5 + 0.5 * sin(Time.get_ticks_msec() / 170.0))
	draw_circle(c, 19.0, Color(Kit.CREMA, 0.45 * pulse))
	draw_circle(c, 13.0, Kit.TINTA)
	if trig.begins_with("release:"):
		draw_circle(c, 10.0, Kit.TEAMS[trig.get_slice(":", 1)]["main"])
	else:
		draw_circle(c, 10.0, Kit.CREMA)
		var cnt := str(sim.gate_countdown(i))
		var font := Kit.title_font(700)
		var w := font.get_string_size(cnt, HORIZONTAL_ALIGNMENT_LEFT, -1, 14).x
		draw_string(font, c + Vector2(-w * 0.5, 5.0), cnt, HORIZONTAL_ALIGNMENT_LEFT, -1, 14, Kit.TINTA)

# Centre of a pen's interior, as the proposal lays it out.
func pen_centre(p: Pen) -> Vector2:
	var inward := _pen_inward(p)
	return p.position + inward * (PEN_INSET["side"] if inward.x != 0.0 else PEN_INSET["top"])

func _pen_inward(p: Pen) -> Vector2:
	var inward := sim.flock.field.get_center() - p.position
	return Vector2(signf(inward.x), 0.0) if absf(inward.x) > absf(inward.y) else Vector2(0.0, signf(inward.y))

# Pen art (mouth down at rotation 0, turned to face the field) with its counter pill: "n/capacity".
func _draw_pen(colour: String, p: Pen) -> void:
	var inward := _pen_inward(p)
	var centre := pen_centre(p)
	draw_set_transform(centre, inward.angle() - PI / 2.0, Vector2(PEN_SCALE, PEN_SCALE))
	draw_texture_rect(Kit.art("pen", colour), Rect2(-PEN_CENTRE, Vector2(164, 124)), false)
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
	var fl: float = maxf(_flash.get(colour, 0.0), 0.0)
	var sc := 1.0 + fl * 0.5
	var pill_c := centre - inward * 5.0 * PEN_SCALE
	var size := Vector2(60, 30) * PEN_SCALE * sc
	if fl > 0.0:
		draw_circle(pill_c, 60.0 + fl * 20.0, Color(Kit.ACENTO.r, Kit.ACENTO.g, Kit.ACENTO.b, 0.55 * fl / FLASH_TIME))
	Kit.draw_pill(self, Rect2(pill_c - size * 0.5, size))
	var cnt := "%d/%d" % [snap["penned"][colour], p.capacity]
	var fs := int(16.0 * PEN_SCALE * sc)
	var font := Kit.title_font(600)
	var w := font.get_string_size(cnt, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x
	draw_string(font, Vector2(pill_c.x - w * 0.5, pill_c.y + fs * 0.35), cnt, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, Kit.TINTA)
