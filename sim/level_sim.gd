class_name LevelSim
extends RefCounted
## One level: a Flock plus a bench of dogs and one pen per colour. Plain data + fixed steps, no nodes.
## Level definition (Dictionary): {field: Rect2, seed: int, sheep: [{id, colour, pos}], pens: [Pen], dogs: [Dog],
## hedges: [Rect2] (optional, default none)}. Hedges are static: they block a dog's sight and are solid for sheep and dog.
## The dog bench order is the definition order; a move is the bench index to release.
## One dog is out at a time; acting on another dog meanwhile queues it (released in tap order when the active one leaves).
## Events are Dictionaries with a "type": dog_queued, dog_released, sheep_penned, dog_left, won, lost.

const PLAYING := "playing"
const WON := "won"
const LOST := "lost"

const SUBSTEPS := 8                 # Flock/dog sub-steps per tick(): sim time runs this much faster than real time
const DOG_SPEED := 360.0            # logical units per second of sim time, per sub-step (sheep cap at Flock.MAX_SPEED)
const DRIVE_OFFSET := 50.0          # the dog stands this far behind its sheep, on the far side from the pen
const PEN_RADIUS := 50.0            # a targeted sheep this close to its pen's opening is penned
const DRIVE_MAX_STEPS := 300        # hard cap (ticks) on the driving part of an outing (5 s at 60 fps)
const LEAVE_MAX_STEPS := 75         # hard cap (ticks) on the walk back to the gate
const HEDGE_MARGIN := 6.0           # the dog rounds a hedge this far outside its corners

enum Phase { DRIVE, LEAVE }

var flock: Flock
var bench: Array[Dog] = []
var pens: Dictionary = {}                # colour -> Pen
var drive_step_limit := DRIVE_MAX_STEPS  # per-instance so tests can shorten it

var _seed: int
var _hedges: Array[Rect2] = []
var _used: Array[bool] = []
var _penned: Dictionary = {}             # colour -> count
var _total: int
var _penned_total := 0
var _ticks := 0
var _queue: Array[int] = []              # bench indices waiting for the field, in tap order
var _active := -1                        # bench index of the dog out on the field, or -1
var _dog_pos := Vector2.ZERO
var _phase := Phase.DRIVE
var _outing_steps := 0
var _via := Vector2.INF                  # corner the dog is rounding on its way to its goal, or INF
var _targets: Array[int] = []            # sheep ids still to pen on this outing

func _init(def: Dictionary) -> void:
	_seed = def["seed"]
	for h in def.get("hedges", []):
		_hedges.append(h)
	flock = Flock.new(def["field"], _seed, _hedges)
	for s in def["sheep"]:
		flock.add_sheep(s["id"], s["colour"], s["pos"])
	_total = flock.sheep.size()
	for p in def["pens"]:
		pens[p.colour] = p
		_penned[p.colour] = 0
	for d in def["dogs"]:
		bench.append(d)
		_used.append(false)

# Release the dog at bench index, or queue it if a dog is out. Rejected moves change nothing.
func act(bench_index: int) -> Dictionary:
	var reason := ""
	if bench_index < 0 or bench_index >= bench.size():
		reason = "bad_index"
	elif status() != PLAYING:
		reason = "not_playing"
	elif _used[bench_index]:
		reason = "dog_used"
	elif bench_index in _queue:
		reason = "dog_queued"
	if reason != "":
		return {"accepted": false, "events": [] as Array[Dictionary], "reason": reason}
	var events: Array[Dictionary] = []
	if _active >= 0:
		_queue.append(bench_index)
		events.append({"type": "dog_queued", "dog": bench_index, "position": _queue.size()})
	else:
		_release(bench_index, events)
	return {"accepted": true, "events": events, "reason": ""}

func _release(bench_index: int, events: Array[Dictionary]) -> void:
	_targets = _pick(bench_index)
	_used[bench_index] = true
	_active = bench_index
	_dog_pos = bench[bench_index].gate
	_phase = Phase.DRIVE
	_outing_steps = 0
	_via = Vector2.INF
	events.append({"type": "dog_released", "dog": bench_index, "targets": _targets.duplicate()})

# Advance one tick = SUBSTEPS fixed steps. The sheep always move; the active dog (if any) is a threat to all of them.
func tick() -> Array[Dictionary]:
	var events: Array[Dictionary] = []
	_ticks += 1
	if _active >= 0:
		_outing_steps += 1
		if _phase == Phase.DRIVE and (_targets.is_empty() or _outing_steps > drive_step_limit):
			_phase = Phase.LEAVE
			_via = Vector2.INF
			_outing_steps = 0
	for _k in SUBSTEPS:
		var threats: Array[Vector2] = []
		if _active >= 0:
			if _phase == Phase.DRIVE:
				if not _targets.is_empty():
					_move_dog_toward(_drive_point())
			else:
				_move_dog_toward(bench[_active].gate)
			threats.append(_dog_pos)
		flock.step(threats)
		if _active >= 0:
			if _phase == Phase.DRIVE:
				_pen_arrivals(events)
			elif _dog_pos == bench[_active].gate or _outing_steps >= LEAVE_MAX_STEPS:
				_finish_outing(events)
				break
	return events

# The dog leaves; the next queued dog (if the level goes on) is released in the same tick.
func _finish_outing(events: Array[Dictionary]) -> void:
	events.append({"type": "dog_left", "dog": _active})
	_active = -1
	_targets.clear()
	if flock.sheep.is_empty():
		_queue.clear()
	elif not _queue.is_empty():
		_release(_queue.pop_front(), events)
	if status() == LOST:
		events.append({"type": "lost"})

# Ticks until no dog is out (bounded); returns all events.
func run_to_rest(max_ticks := 8 * (DRIVE_MAX_STEPS + LEAVE_MAX_STEPS + 2)) -> Array[Dictionary]:
	var events: Array[Dictionary] = []
	var n := 0
	while _active >= 0 and n < max_ticks:
		events.append_array(tick())
		n += 1
	return events

func status() -> String:
	if flock.sheep.is_empty():
		return WON
	# A colour with sheep on the field that no dog can still act for ends the game now, even if
	# dogs of OTHER colours are out or queued (they can never save this colour).
	var colours := {}
	for s in flock.sheep:
		colours[s.colour] = true
	for colour in colours:
		if not _dog_can_act_for(colour):
			return LOST
	if _active >= 0 or not _queue.is_empty():
		return PLAYING
	for i in bench.size():
		if not _used[i] and _can_ever_take(i):
			return PLAYING
	return LOST

# True when a bench dog of `colour` can still act for it: unused, or currently out/queued, with pen room.
func _dog_can_act_for(colour: String) -> bool:
	if _room(colour) <= 0:
		return false
	for i in bench.size():
		if bench[i].colour != colour:
			continue
		if not _used[i] or i in _queue or i == _active:
			return true
	return false

# True when a bench dog of `colour` is still unused and its pen can still hold sheep.
func _dog_left_for(colour: String) -> bool:
	for i in bench.size():
		if bench[i].colour != colour or _used[i]:
			continue
		if _room(colour) > 0:
			return true
	return false

# The colour that stranded the game (sheep on the field but no dog left for it), or "" when not lost.
func loss_colour() -> String:
	var colours := {}
	for s in flock.sheep:
		colours[s.colour] = true
	for colour in colours:
		if not _dog_left_for(colour):
			return colour
	return ""

func progress() -> float:
	return 1.0 if _total == 0 else float(_penned_total) / float(_total)

# The sheep ids (nearest first) that this dog would take if released now (also for a queued dog). Pure.
func preview(bench_index: int) -> Array[int]:
	if bench_index < 0 or bench_index >= bench.size() or _used[bench_index] or status() != PLAYING:
		return [] as Array[int]
	return _pick(bench_index)

# Copy of the whole mutable state (bench, pens and tunables are not part of it). `restore` puts a sim built from the
# same definition back to exactly this point; the copy is not modified by restore, so it can be restored many times.
func duplicate_state() -> Dictionary:
	var rows := []
	for s in flock.sheep:
		rows.append([s.id, s.colour, s.position, s.velocity])
	return {
		"sheep": rows, "rng": flock.rng.state, "used": _used.duplicate(), "penned": _penned.duplicate(),
		"penned_total": _penned_total, "ticks": _ticks, "queue": _queue.duplicate(), "active": _active,
		"dog_pos": _dog_pos, "phase": _phase, "outing_steps": _outing_steps, "targets": _targets.duplicate(), "via": _via,
	}

func restore(state: Dictionary) -> void:
	flock = Flock.new(flock.field, _seed, _hedges)
	for r in state["sheep"]:
		flock.add_sheep(r[0], r[1], r[2]).velocity = r[3]
	flock.rng.state = state["rng"]
	_used = (state["used"] as Array).duplicate()
	_penned = (state["penned"] as Dictionary).duplicate()
	_penned_total = state["penned_total"]
	_ticks = state["ticks"]
	_queue = (state["queue"] as Array).duplicate()
	_active = state["active"]
	_dog_pos = state["dog_pos"]
	_phase = state["phase"]
	_outing_steps = state["outing_steps"]
	_targets = (state["targets"] as Array).duplicate()
	_via = state["via"]

# Full observable state, for determinism / unchanged-state checks.
func snapshot() -> Dictionary:
	var rows := []
	for s in flock.sheep:
		rows.append([s.id, s.colour, s.position, s.velocity])
	return {
		"ticks": _ticks, "status": status(), "active": _active, "queue": _queue.duplicate(), "used": _used.duplicate(),
		"penned": _penned.duplicate(), "penned_total": _penned_total, "sheep": rows,
		"dog_pos": _dog_pos, "phase": _phase, "outing_steps": _outing_steps,
		"targets": _targets.duplicate(), "rng": flock.rng.state,
	}

# Sight: the segment from the gate to the sheep's centre (the sheep's size is ignored) must not touch a hedge.
func _sees(from: Vector2, s: Sheep) -> bool:
	return not Flock.segment_blocked(from, s.position, _hedges)

func _room(colour: String) -> int:
	return pens[colour].capacity - _penned[colour] if pens.has(colour) else 0

func _pick(bench_index: int) -> Array[int]:
	var dog := bench[bench_index]
	var room := mini(dog.capacity, _room(dog.colour))
	var cands: Array = []
	for s in flock.sheep:
		if s.colour == dog.colour and _sees(dog.gate, s):
			cands.append([dog.gate.distance_squared_to(s.position), s.id])
	cands.sort_custom(func(a, b): return a[0] < b[0] or (a[0] == b[0] and a[1] < b[1]))
	var ids: Array[int] = []
	for k in mini(room, cands.size()):
		ids.append(cands[k][1])
	return ids

func _can_ever_take(bench_index: int) -> bool:
	var colour := bench[bench_index].colour
	if _room(colour) <= 0:
		return false
	for s in flock.sheep:
		if s.colour == colour:
			return true
	return false

func _sheep_by_id(id: int) -> Sheep:
	for s in flock.sheep:
		if s.id == id:
			return s
	return null

# Behind the target closest to the pen (drive one sheep home at a time, so the dog never
# has to cross the group), on the side away from the pen.
func _drive_point() -> Vector2:
	var pen_pos: Vector2 = pens[bench[_active].colour].position
	var lead: Sheep = null
	for id in _targets:
		var s := _sheep_by_id(id)
		if lead == null or s.position.distance_squared_to(pen_pos) < lead.position.distance_squared_to(pen_pos):
			lead = s
	var away := lead.position - pen_pos
	var dir := away.normalized() if away.length_squared() > 0.0001 else Vector2.RIGHT
	return lead.position + dir * DRIVE_OFFSET

# The dog walks straight to `point`; if a hedge is in the way it follows the shortest path through the corners of the
# hedges (grown by HEDGE_MARGIN). The first corner of that path is kept (_via) until the dog reaches it or loses sight
# of it, so the dog does not flip between corners while the goal moves. The drive cap ends outings that still fail.
func _move_dog_toward(point: Vector2) -> void:
	var goal := Flock.push_out(point, _grown_hedges())
	if Flock.segment_blocked(_dog_pos, goal, _hedges):
		if _via == Vector2.INF or _dog_pos.distance_to(_via) < 2.0 or Flock.segment_blocked(_dog_pos, _via, _hedges):
			_via = _first_waypoint(goal)
		if _via != Vector2.INF:
			goal = _via
	else:
		_via = Vector2.INF
	_dog_pos = Flock.push_out(_dog_pos.move_toward(goal, DOG_SPEED * Flock.DT), _hedges)

# First corner on the shortest path from the dog to `goal` over the visibility graph of the grown hedges' corners
# (Dijkstra, ties to the earlier corner); INF if the goal cannot be reached.
func _first_waypoint(goal: Vector2) -> Vector2:
	var grown := _grown_hedges()
	var nodes: Array[Vector2] = [_dog_pos]
	for g in grown:
		for corner in _corners(g):
			if corner.distance_to(_dog_pos) < 2.0 or Flock.push_out(corner, grown) != corner:
				continue   # where the dog already is, or inside another grown hedge
			nodes.append(corner)
	nodes.append(goal)
	var n := nodes.size()
	var dist: Array[float] = []
	var first: Array[int] = []   # first node after the dog on the best path to each node
	var done: Array[bool] = []
	for i in n:
		dist.append(INF)
		first.append(-1)
		done.append(false)
	dist[0] = 0.0
	for _round in n:
		var u := -1
		for i in n:
			if not done[i] and dist[i] < INF and (u < 0 or dist[i] < dist[u]):
				u = i
		if u < 0 or u == n - 1:
			break
		done[u] = true
		for v in n:
			if done[v] or Flock.segment_blocked(nodes[u], nodes[v], _hedges):
				continue
			var d: float = dist[u] + nodes[u].distance_to(nodes[v])
			if d < dist[v]:
				dist[v] = d
				first[v] = v if u == 0 else first[u]
	var f: int = first[n - 1]
	return nodes[f] if f > 0 and f < n - 1 else Vector2.INF

func _grown_hedges() -> Array[Rect2]:
	var out: Array[Rect2] = []
	for h in _hedges:
		out.append(h.grow(HEDGE_MARGIN))
	return out

func _corners(r: Rect2) -> Array[Vector2]:
	return [r.position, Vector2(r.end.x, r.position.y), r.end, Vector2(r.position.x, r.end.y)]

func _pen_arrivals(events: Array[Dictionary]) -> void:
	var colour := bench[_active].colour
	var pen_pos: Vector2 = pens[colour].position
	for id in _targets.duplicate():
		var s := _sheep_by_id(id)
		if s.position.distance_to(pen_pos) <= PEN_RADIUS:
			flock.remove_sheep(id)
			_targets.erase(id)
			_penned[colour] += 1
			_penned_total += 1
			events.append({"type": "sheep_penned", "sheep": id, "colour": colour})
			if flock.sheep.is_empty():
				events.append({"type": "won"})
