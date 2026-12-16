class_name Flock
extends RefCounted
## Deterministic flocking sim. No nodes, no physics engine, no global RNG, no clock.
## Same seed + same sheep (same order) + same threat sequence => identical state.

# ---- Tunables (logical units; seconds) ----
const DT := 1.0 / 60.0               # fixed timestep advanced by one step()
const MAX_SPEED := 120.0             # hard speed cap
const DRAG := 1.5                    # per-second velocity damping, lets the flock settle
const MIN_DISTANCE := 28.0           # sheep are never closer than this after settling
const NEIGHBOR_RADIUS := 90.0        # range for cohesion/alignment; also the grid cell size
const SEPARATION_ACCEL := 600.0      # push apart when closer than SEPARATION_RADIUS
const SEPARATION_RADIUS := 44.0
const COHESION_ACCEL := 20.0         # pull toward the neighbours' centroid
const ALIGNMENT_ACCEL := 2.0         # per-second blend toward neighbours' mean velocity
const WANDER_ACCEL := 25.0           # magnitude of the random nudge (seeded RNG only)
const FEAR_RADIUS := 160.0           # threats farther than this are ignored
const FLEE_ACCEL := 1200.0           # at distance 0; falls off linearly to 0 at FEAR_RADIUS
const RELAX_ITERATIONS := 3          # hard overlap-resolution passes per step
const MUD_SLOW := 0.5                # velocity multiplier per step while a sheep's centre is inside mud

var field: Rect2
var hedges: Array[Rect2] = []   # static solid obstacles (axis-aligned, inside the field); sheep never end a step in one
var mud: Array[Rect2] = []       # axis-aligned rects (inside the field) that slow the sheep inside them; never solid
var sheep: Array[Sheep] = []
var rng := RandomNumberGenerator.new()

var _cols: int
var _rows: int
var _cell_of := PackedInt32Array()      # per sheep: grid cell index
var _cell_start := PackedInt32Array()   # per cell: start offset into _order (size cells+1)
var _order := PackedInt32Array()        # sheep indices grouped by cell, ascending within a cell
var _accel := PackedVector2Array()      # per sheep scratch

func _init(p_field: Rect2, p_seed: int, p_hedges: Array[Rect2] = [], p_mud: Array[Rect2] = []) -> void:
	field = p_field
	hedges = p_hedges
	mud = p_mud
	rng.seed = p_seed
	_cols = maxi(1, ceili(field.size.x / NEIGHBOR_RADIUS))
	_rows = maxi(1, ceili(field.size.y / NEIGHBOR_RADIUS))
	_cell_start.resize(_cols * _rows + 1)

func add_sheep(id: int, colour: String, pos: Vector2) -> Sheep:
	var s := Sheep.new(id, colour, pos.clamp(field.position, field.end))
	sheep.append(s)
	_cell_of.resize(sheep.size())
	_order.resize(sheep.size())
	_accel.resize(sheep.size())
	return s

func step(threats: Array[Vector2]) -> void:
	var n := sheep.size()
	_build_grid()
	for i in n:
		_accel[i] = _forces(i, threats)
	for i in n:
		var s := sheep[i]
		var v := s.velocity * maxf(0.0, 1.0 - DRAG * DT) + _accel[i] * DT
		s.velocity = v.limit_length(MAX_SPEED)
		s.position += s.velocity * DT
	_build_grid()
	for _k in RELAX_ITERATIONS:
		_relax()
	for s in sheep:
		_push_out_of_hedges(s)
		_clamp_to_field(s)
	if not mud.is_empty():
		for s in sheep:
			if mud_slow(s.position, mud):
				s.velocity *= MUD_SLOW

func _cell_index(p: Vector2) -> int:
	var cx := clampi(int((p.x - field.position.x) / NEIGHBOR_RADIUS), 0, _cols - 1)
	var cy := clampi(int((p.y - field.position.y) / NEIGHBOR_RADIUS), 0, _rows - 1)
	return cy * _cols + cx

# Counting sort of sheep into cells; stable, so iteration order is deterministic.
func _build_grid() -> void:
	_cell_start.fill(0)
	for i in sheep.size():
		var c := _cell_index(sheep[i].position)
		_cell_of[i] = c
		_cell_start[c + 1] += 1
	for c in _cols * _rows:
		_cell_start[c + 1] += _cell_start[c]
	# _cell_start[c] is the next free slot of cell c while filling; restored below.
	for i in sheep.size():
		var c := _cell_of[i]
		_order[_cell_start[c]] = i
		_cell_start[c] += 1
	for c in range(_cols * _rows, 0, -1):
		_cell_start[c] = _cell_start[c - 1]
	_cell_start[0] = 0

func _forces(i: int, threats: Array[Vector2]) -> Vector2:
	var s := sheep[i]
	var cx := _cell_of[i] % _cols
	var cy := _cell_of[i] / _cols
	var sep := Vector2.ZERO
	var centroid := Vector2.ZERO
	var mean_vel := Vector2.ZERO
	var count := 0
	for ny in range(maxi(cy - 1, 0), mini(cy + 2, _rows)):
		for nx in range(maxi(cx - 1, 0), mini(cx + 2, _cols)):
			var c := ny * _cols + nx
			for k in range(_cell_start[c], _cell_start[c + 1]):
				var j := _order[k]
				if j == i:
					continue
				var o := sheep[j]
				var d := s.position - o.position
				var dist := d.length()
				if dist >= NEIGHBOR_RADIUS:
					continue
				count += 1
				centroid += o.position
				mean_vel += o.velocity
				if dist < SEPARATION_RADIUS:
					# Coincident sheep: separate along a fixed axis (no RNG, no order dependence).
					var dir := d / dist if dist > 0.0001 else Vector2.RIGHT
					sep += dir * (1.0 - dist / SEPARATION_RADIUS)
	var a := sep * SEPARATION_ACCEL
	if count > 0:
		a += (centroid / count - s.position).limit_length(NEIGHBOR_RADIUS) / NEIGHBOR_RADIUS * COHESION_ACCEL
		a += (mean_vel / count - s.velocity) * ALIGNMENT_ACCEL
	# Always two draws per sheep per step, independent of threats and neighbours.
	a += Vector2(rng.randf_range(-1.0, 1.0), rng.randf_range(-1.0, 1.0)) * WANDER_ACCEL
	for t in threats:
		var d := s.position - t
		var dist := d.length()
		if dist < FEAR_RADIUS:
			var dir := d / dist if dist > 0.0001 else Vector2.RIGHT
			a += dir * FLEE_ACCEL * (1.0 - dist / FEAR_RADIUS)
	return a

# Push overlapping pairs apart symmetrically so MIN_DISTANCE holds after settling.
func _relax() -> void:
	for i in sheep.size():
		var s := sheep[i]
		var cx := _cell_of[i] % _cols
		var cy := _cell_of[i] / _cols
		for ny in range(maxi(cy - 1, 0), mini(cy + 2, _rows)):
			for nx in range(maxi(cx - 1, 0), mini(cx + 2, _cols)):
				var c := ny * _cols + nx
				for k in range(_cell_start[c], _cell_start[c + 1]):
					var j := _order[k]
					if j <= i:
						continue
					var o := sheep[j]
					var d := o.position - s.position
					var dist := d.length()
					if dist >= MIN_DISTANCE:
						continue
					var dir := d / dist if dist > 0.0001 else Vector2.RIGHT
					var push := dir * ((MIN_DISTANCE - dist) * 0.5)
					s.position -= push
					o.position += push
		_clamp_to_field(s)

func _clamp_to_field(s: Sheep) -> void:
	var lo := field.position
	var hi := field.end
	if s.position.x < lo.x or s.position.x > hi.x:
		s.position.x = clampf(s.position.x, lo.x, hi.x)
		s.velocity.x = 0.0
	if s.position.y < lo.y or s.position.y > hi.y:
		s.position.y = clampf(s.position.y, lo.y, hi.y)
		s.velocity.y = 0.0

# Hedges are solid: a sheep strictly inside one is moved to the nearest edge and loses the velocity going into it.
func _push_out_of_hedges(s: Sheep) -> void:
	var moved := push_out(s.position, hedges)
	if moved != s.position:
		var n := (moved - s.position).normalized()
		s.position = moved
		var into := s.velocity.dot(n)
		if into < 0.0:
			s.velocity -= n * into

# `p` moved to the nearest edge of every hedge that strictly contains it (p unchanged if it is in none).
static func push_out(p: Vector2, hs: Array[Rect2]) -> Vector2:
	for h in hs:
		if p.x > h.position.x and p.x < h.end.x and p.y > h.position.y and p.y < h.end.y:
			var dl := p.x - h.position.x
			var dr := h.end.x - p.x
			var dt := p.y - h.position.y
			var db := h.end.y - p.y
			var m := minf(minf(dl, dr), minf(dt, db))
			if m == dl:
				p.x = h.position.x
			elif m == dr:
				p.x = h.end.x
			elif m == dt:
				p.y = h.position.y
			else:
				p.y = h.end.y
	return p

# True when `p` is strictly inside any mud rect. Mud is never solid: it only slows (see step()).
static func mud_slow(p: Vector2, muds: Array[Rect2]) -> bool:
	for m in muds:
		if p.x > m.position.x and p.x < m.end.x and p.y > m.position.y and p.y < m.end.y:
			return true
	return false

# Indices of the hedges the closed segment a-b touches (Liang-Barsky slab clip).
static func segment_hits(a: Vector2, b: Vector2, hs: Array[Rect2]) -> Array[int]:
	var out: Array[int] = []
	for i in hs.size():
		var h := hs[i]
		var t0 := 0.0
		var t1 := 1.0
		var hit := true
		for axis in 2:
			var d := b[axis] - a[axis]
			var lo := h.position[axis] - a[axis]
			var hi := h.end[axis] - a[axis]
			if absf(d) < 0.000001:
				if lo > 0.0 or hi < 0.0:
					hit = false
					break
			else:
				var ta := lo / d
				var tb := hi / d
				t0 = maxf(t0, minf(ta, tb))
				t1 = minf(t1, maxf(ta, tb))
				if t0 > t1:
					hit = false
					break
		if hit:
			out.append(i)
	return out

# True if the closed segment a-b touches any hedge.
static func segment_blocked(a: Vector2, b: Vector2, hs: Array[Rect2]) -> bool:
	return not segment_hits(a, b, hs).is_empty()

# Removes the sheep with this id from the field (e.g. when penned). Order of the rest is kept.
func remove_sheep(id: int) -> void:
	for i in sheep.size():
		if sheep[i].id == id:
			sheep.remove_at(i)
			break
	_cell_of.resize(sheep.size())
	_order.resize(sheep.size())
	_accel.resize(sheep.size())
