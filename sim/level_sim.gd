class_name LevelSim
extends RefCounted
## One level: a Flock plus a bench of dogs and one pen per colour. Plain data + fixed steps, no nodes.
## Level definition (Dictionary): {field: Rect2, seed: int, sheep: [{id, colour, pos}], pens: [Pen], dogs: [Dog],
## hedges: [Rect2] (optional, default none), mud: [Rect2] (optional, default none), gates: [{rect: Rect2, on: String}]
## (optional, default none), stones: int (optional, default 0), whistles: int (optional, default 0)}. Hedges are static:
## they block a dog's sight and are solid for sheep and dog. Mud rects slow the sheep whose centre is inside
## (velocity halved per step, Flock.mud_slow); mud never blocks sight or movement. A gate is a door segment that starts
## closed (it blocks like a hedge) and opens on "release:<colour>" (a dog of that colour is released) or "ticks:<n>"
## (the tick count reaches n); an opened gate stops blocking. Sight, targeting and dog movement all read blockers()
## (hedges plus the gates not yet opened).
## Power-ups (stones/whistles charges): throw_stone(pos) spends one stone charge and the impact point joins the threats
## fed to Flock.step for STONE_TICKS ticks (sheep flee it like the dog). whistle() spends one whistle charge only when a
## dog is out: that dog leaves the field, stays unused, and its lane queue puts it last (it is front again only when the
## dogs before it are used). Both are refused, changing nothing, without a charge or when the level is not playing; the
## events they emit are flushed by the next tick().
## The dog bench order is the definition order; a move is the bench index to release.
## Dogs wait in lanes (Dog.lane); within a lane the bench order is the queue order and only the first unused dog
## (the front) can be acted on. Each dog herds ONE sheep: the nearest visible one of its colour. A dog that sees no sheep
## of its colour cannot go out (act is rejected with "no_target"); a queued dog is checked again when its turn comes and,
## if it sees none by then, is skipped (dog_skipped) and stays unused. A dog is never spent without a target.
## One dog is out at a time; acting on another dog meanwhile queues it (released in tap order when the active one leaves).
## If nothing is out or queued and no front dog sees a sheep of its colour while sheep remain, the level is lost (blocked).
## Events are Dictionaries with a "type": dog_queued, dog_released, dog_skipped, sheep_penned, dog_left, dog_recalled,
## stone_thrown, gate_opened, won, lost.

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
const STONE_TICKS := 30             # a thrown stone is a threat for this many ticks

enum Phase { DRIVE, LEAVE }

var flock: Flock
var bench: Array[Dog] = []
var pens: Dictionary = {}                # colour -> Pen
var drive_step_limit := DRIVE_MAX_STEPS  # per-instance so tests can shorten it

var _seed: int
var _hedges: Array[Rect2] = []
var _mud: Array[Rect2] = []              # rects that slow the sheep inside them (handed to the Flock; never solid)
var _gate_rects: Array[Rect2] = []       # door segments of the level, in definition order
var _gate_release: Array[String] = []    # colour whose release opens the gate, "" for a tick gate
var _gate_ticks: Array[int] = []         # tick the gate opens at, -1 for a release gate
var _gate_opened: Array[bool] = []       # per gate: opened (stops blocking, draws nothing)
var _used: Array[bool] = []
var _lanes: Array = []                   # lane id -> Array[int] of bench indices in queue order (a recalled dog goes to the end of its lane)
var _stone_charges := 0                  # stone power-up charges left (LevelDef stones)
var _whistle_charges := 0                # whistle power-up charges left (LevelDef whistles)
var _stones: Array[Dictionary] = []      # [{pos: Vector2, left: int}] stone threats, aged once per tick()
var _pending: Array[Dictionary] = []     # events of the power-ups thrown since the last tick(), flushed by tick()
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
var _jumps := 0                         # jump power-up charges of the level (0 = no jump mechanic)
var _jumps_left := 0
var _jump_armed := false                # player armed the leap: the next released dog crosses one hedge
var _jump_hedge := -1                   # hedge the active dog is leaping on this outing, or -1
var _targets: Array[int] = []            # sheep ids still to pen on this outing

func _init(def: Dictionary) -> void:
	_seed = def["seed"]
	for h in def.get("hedges", []):
		_hedges.append(h)
	for m in def.get("mud", []):
		_mud.append(m)
	for g in def.get("gates", []):
		if not (g is Dictionary) or not (g.get("rect") is Rect2):
			continue
		var on := str(g.get("on", ""))
		if on.begins_with("release:"):
			var colour := on.substr("release:".length())
			if colour.is_empty():
				continue
			_gate_release.append(colour)
			_gate_ticks.append(-1)
		elif on.begins_with("ticks:"):
			var at := on.substr("ticks:".length())
			if at.is_empty():
				continue
			_gate_release.append("")
			_gate_ticks.append(int(at))
		else:
			continue
		_gate_rects.append(g["rect"])
		_gate_opened.append(false)
	_stone_charges = int(def.get("stones", 0))
	_whistle_charges = int(def.get("whistles", 0))
	_jumps = int(def.get("jumps", 0))
	_jumps_left = _jumps
	flock = Flock.new(def["field"], _seed, _hedges, _mud)
	for s in def["sheep"]:
		flock.add_sheep(s["id"], s["colour"], s["pos"])
	_total = flock.sheep.size()
	for p in def["pens"]:
		pens[p.colour] = p
		_penned[p.colour] = 0
	for d in def["dogs"]:
		bench.append(d)
		_used.append(false)
		while _lanes.size() <= d.lane:
			_lanes.append([] as Array[int])
		_lanes[d.lane].append(bench.size() - 1)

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
	elif front_of(bench[bench_index].lane) != bench_index:
		reason = "not_front"
	elif _pick(bench_index).is_empty():
		reason = "no_jump_target" if _jump_armed and _jumps_left > 0 else "no_target"
	if reason != "":
		return {"accepted": false, "events": [] as Array[Dictionary], "reason": reason}
	var events: Array[Dictionary] = []
	if _active >= 0:
		_queue.append(bench_index)
		events.append({"type": "dog_queued", "dog": bench_index, "position": _queue.size()})
	else:
		_release(bench_index, events)
	return {"accepted": true, "events": events, "reason": ""}

# Remaining stone charges (LevelDef stones).
func stone_charges() -> int:
	return _stone_charges

# Remaining whistle charges (LevelDef whistles).
func whistle_charges() -> int:
	return _whistle_charges

# Throws a stone at `pos`: the impact point joins the threats fed to Flock.step for STONE_TICKS ticks
# (sheep flee it like the dog). Spends one stone charge; refused, changing nothing, without a charge
# or when the level is not playing.
func throw_stone(pos: Vector2) -> bool:
	if _stone_charges <= 0 or status() != PLAYING:
		return false
	_stone_charges -= 1
	_stones.append({"pos": pos, "left": STONE_TICKS})
	_pending.append({"type": "stone_thrown", "pos": pos})
	return true

# Whistles the dog out back: it leaves the field, stays unused, and its lane queue puts it last (it is
# only front again when the dogs before it are used). The rest of the outing ends like a normal leave:
# the next queued dog (if any) takes the field. Spends one whistle charge, only when a dog is out.
func whistle() -> bool:
	if _whistle_charges <= 0 or _active < 0 or status() != PLAYING:
		return false
	_whistle_charges -= 1
	_recall(_pending)
	return true

func _release(bench_index: int, events: Array[Dictionary]) -> void:
	_targets = _pick(bench_index)
	_jump_hedge = -1
	if _jump_armed and _jumps_left > 0:
		# The charge pays for the leap actually taken: a plain-visible target burns nothing and
		# leaves the power-up armed for the dog that does need the leap.
		var lead: Sheep = null
		if not _targets.is_empty():
			lead = _sheep_by_id(_targets[0])
		var hits: Array[int] = []
		if lead != null:
			hits = Flock.segment_hits(bench[bench_index].gate, lead.position, blockers())
		if hits.size() == 1:
			_jump_armed = false
			_jumps_left -= 1
			_jump_hedge = hits[0]
	_used[bench_index] = true
	_active = bench_index
	_dog_pos = bench[bench_index].gate
	_phase = Phase.DRIVE
	_outing_steps = 0
	_via = Vector2.INF
	events.append({"type": "dog_released", "dog": bench_index, "targets": _targets.duplicate()})
	var colour := bench[bench_index].colour
	for i in _gate_rects.size():
		if _gate_ticks[i] == -1 and _gate_release[i] == colour:
			_open_gate(i, events)

# Advance one tick = SUBSTEPS fixed steps. The sheep always move; the active dog (if any) and the
# stones in the air are threats to all of them.
func tick() -> Array[Dictionary]:
	var events: Array[Dictionary] = []
	events.append_array(_pending)   # the events of the power-ups thrown since the last tick
	_pending.clear()
	_ticks += 1
	for i in _gate_rects.size():
		if _gate_ticks[i] >= 0 and _ticks >= _gate_ticks[i]:
			_open_gate(i, events)
	if _active >= 0:
		_outing_steps += 1
		if _phase == Phase.DRIVE and (_targets.is_empty() or _outing_steps > drive_step_limit):
			_phase = Phase.LEAVE
			_via = Vector2.INF
			_outing_steps = 0
	for _k in SUBSTEPS:
		var threats: Array[Vector2] = []
		for st in _stones:
			threats.append(st["pos"])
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
	# The stone threats age once per tick: each is a threat for exactly STONE_TICKS ticks.
	for i in range(_stones.size() - 1, -1, -1):
		_stones[i]["left"] -= 1
		if _stones[i]["left"] <= 0:
			_stones.remove_at(i)
	return events

# The dog leaves; the next queued dog (if the level goes on) is released in the same tick.
func _finish_outing(events: Array[Dictionary]) -> void:
	events.append({"type": "dog_left", "dog": _active})
	_active = -1
	_targets.clear()
	_after_outing(events)

# The whistle recall: dog_recalled event; the dog goes back to the bench unused and last in its lane.
func _recall(events: Array[Dictionary]) -> void:
	var dog := _active
	events.append({"type": "dog_recalled", "dog": dog})
	_active = -1
	_targets.clear()
	_jump_hedge = -1
	_used[dog] = false
	_lanes[bench[dog].lane].erase(dog)
	_lanes[bench[dog].lane].append(dog)
	_after_outing(events)

# The shared end of an outing: the queued dogs get their turn (a queued dog that sees no sheep is
# skipped) and a lost level says so.
func _after_outing(events: Array[Dictionary]) -> void:
	if flock.sheep.is_empty():
		_queue.clear()
	else:
		while not _queue.is_empty():
			var next: int = _queue.pop_front()
			if _pick(next).is_empty():
				events.append({"type": "dog_skipped", "dog": next})
				continue
			_release(next, events)
			break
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
	return LOST if loss_colour() != "" else PLAYING

# True when nothing is out or queued, sheep remain and no front dog sees a sheep of its colour: no action is possible.
func is_blocked() -> bool:
	if _active >= 0 or not _queue.is_empty() or flock.sheep.is_empty():
		return false
	for l in _lanes.size():
		var f := front_of(l)
		if f >= 0 and not _pick(f).is_empty():
			return false
		if f >= 0 and _jumps_left > 0 and jump_available_for(f):
			return false
	return true

# Bench indices per lane (index = Dog.lane), each in queue order, used dogs included.
func lanes() -> Array:
	return _lanes

# The dog that can be acted on in `lane` (its first unused dog), or -1.
func front_of(lane: int) -> int:
	if lane < 0 or lane >= _lanes.size():
		return -1
	for i in _lanes[lane]:
		if not _used[i]:
			return i
	return -1

func is_used(bench_index: int) -> bool:
	return _used[bench_index]

# Dogs that can still herd a sheep of `colour`: unused ones (queued included) plus the one out driving a sheep.
func _dogs_left(colour: String) -> int:
	var n := 0
	for i in bench.size():
		if bench[i].colour == colour and not _used[i]:
			n += 1
	if _active >= 0 and bench[_active].colour == colour and _phase == Phase.DRIVE and not _targets.is_empty():
		n += 1
	return n

# The colour that makes the game lost, or "" when it is not lost: one with more sheep on the field than dogs left for it,
# or, when blocked (is_blocked), the first colour still on the field (its dogs cannot see its sheep).
func loss_colour() -> String:
	var short := _short_colour()
	if short != "":
		return short
	return flock.sheep[0].colour if is_blocked() else ""

# True when the loss is the blocked one (not a colour short of dogs): the HUD words it differently.
func loss_is_blocked() -> bool:
	return _short_colour() == "" and is_blocked()

func _short_colour() -> String:
	var counts := {}
	for s in flock.sheep:
		counts[s.colour] = counts.get(s.colour, 0) + 1
	for colour in counts:
		if _dogs_left(colour) < counts[colour]:
			return colour
	return ""

func progress() -> float:
	return 1.0 if _total == 0 else float(_penned_total) / float(_total)

# The sheep id (at most one) that this dog would take if released now (also for a queued dog). Pure.
func preview(bench_index: int) -> Array[int]:
	if bench_index < 0 or bench_index >= bench.size() or _used[bench_index] or status() != PLAYING or front_of(bench[bench_index].lane) != bench_index:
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
		"dog_pos": _dog_pos, "phase": _phase, "outing_steps": _outing_steps, "targets": _targets.duplicate(), "via": _via, "jump_hedge": _jump_hedge, "jumps_left": _jumps_left, "jump_armed": _jump_armed,
		"gates_opened": _gate_opened.duplicate(),
		"stones": _stone_charges, "whistles": _whistle_charges, "stone_threats": _stones.duplicate(true),
		"lanes": _lanes.duplicate(true),
	}

func restore(state: Dictionary) -> void:
	flock = Flock.new(flock.field, _seed, _hedges, _mud)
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
	_jump_hedge = state.get("jump_hedge", -1)
	_jumps_left = state.get("jumps_left", _jumps)
	_jump_armed = state.get("jump_armed", false)
	_gate_opened = (state.get("gates_opened", []) as Array).duplicate()
	_stone_charges = state.get("stones", 0)
	_whistle_charges = state.get("whistles", 0)
	_stones = (state.get("stone_threats", []) as Array).duplicate(true)
	var lanes_state: Variant = state.get("lanes")
	if lanes_state != null:
		_lanes = (lanes_state as Array).duplicate(true)

# Full observable state, for determinism / unchanged-state checks.
func snapshot() -> Dictionary:
	var rows := []
	for s in flock.sheep:
		rows.append([s.id, s.colour, s.position, s.velocity])
	return {
		"ticks": _ticks, "status": status(), "active": _active, "queue": _queue.duplicate(), "used": _used.duplicate(),
		"penned": _penned.duplicate(), "penned_total": _penned_total, "sheep": rows,
		"dog_pos": _dog_pos, "phase": _phase, "outing_steps": _outing_steps,
		"targets": _targets.duplicate(), "rng": flock.rng.state, "jump_hedge": _jump_hedge, "jumps": _jumps, "jumps_left": _jumps_left, "jump_armed": _jump_armed,
		"gates_opened": _gate_opened.duplicate(),
		"stones": _stone_charges, "whistles": _whistle_charges, "stone_threats": _stones.duplicate(true),
		"lanes": _lanes.duplicate(true),
		"fronts": _fronts(), "no_target": _fronts_without_target(),
	}

func _fronts() -> Array[int]:
	var out: Array[int] = []
	for l in _lanes.size():
		out.append(front_of(l))
	return out

# Front dogs that see no sheep of their colour (they cannot go out).
func _fronts_without_target() -> Array[int]:
	var out: Array[int] = []
	for f in _fronts():
		if f >= 0 and _pick(f).is_empty():
			out.append(f)
	return out

# Sight: the segment from the gate to the sheep's centre (the sheep's size is ignored) must not touch a blocker
# (a hedge or a closed gate).
func _sees(from: Vector2, s: Sheep) -> bool:
	var hs := blockers()
	if not Flock.segment_blocked(from, s.position, hs):
		return true
	return not jumpable_hedges(from, s.position).is_empty()

# Hedges this dog can leap over to reach `target`: only in a jump level, and only when exactly one blocker
# intersects the gate-sheep segment (two blockers cannot be leapt in one hop). A closed gate is not a hedge: it
# cannot be leapt. Hit indices are into blockers(), whose first entries are the hedges.
func jumpable_hedges(gate: Vector2, target: Vector2) -> Array[int]:
	if _jump_hedge < 0 and (_jumps_left <= 0 or not _jump_armed):
		return [] as Array[int]
	var hits := Flock.segment_hits(gate, target, blockers())
	if hits.size() != 1 or hits[0] >= _hedges.size():
		return [] as Array[int]
	return hits

# True when a front dog could reach a sheep of its colour by leaping one hedge (a charge remains).
func jump_available_for(f: int) -> bool:
	for s in flock.sheep:
		if s.colour != bench[f].colour:
			continue
		if Flock.segment_hits(bench[f].gate, s.position, blockers()).size() == 1:
			return true
	return false

# The hedge the active dog is leaping on this outing, or -1 (for the hop render).
func jump_hedge_index() -> int:
	return _jump_hedge

# All hedges of the level (render and shadow).
func hedges() -> Array[Rect2]:
	return _hedges

# Whether this level carries the jump power-up at all.
func jump_level() -> bool:
	return _jumps > 0

# Charges left and the armed state (bench pips and the accent border read them from the snapshot).
func jumps_left() -> int:
	return _jumps_left

func jump_armed() -> bool:
	return _jump_armed

func set_jump_armed(v: bool) -> void:
	_jump_armed = v

var _leapable: Array[int] = []
var _leapable_ready := false

# Hedge indices at least one dog can leap for some of its sheep at level start (the sole hedge crossing
# that gate-sheep segment): the render marks them so the automatic rule reads as a design, not a glitch.
func leapable_hedges() -> Array[int]:
	if _jumps <= 0:
		return [] as Array[int]
	if not _leapable_ready:
		_leapable_ready = true
		for i in _hedges.size():
			for d in bench:
				for s in flock.sheep:
					if s.colour != d.colour:
						continue
					var hits := Flock.segment_hits(d.gate, s.position, blockers())
					if hits.size() == 1 and hits[0] == i:
						_leapable.append(i)
						break
	return _leapable

# The rects that block sight and movement: the hedges plus every gate that has not opened yet.
func blockers() -> Array[Rect2]:
	var out: Array[Rect2] = []
	out.append_array(_hedges)
	for i in _gate_rects.size():
		if not _gate_opened[i]:
			out.append(_gate_rects[i])
	return out

# All gate rects of the level, in definition order (render).
func gate_rects() -> Array[Rect2]:
	return _gate_rects

# True once gate `index` has opened: it stops blocking and draws nothing.
func gate_open(index: int) -> bool:
	return index >= 0 and index < _gate_opened.size() and _gate_opened[index]

# The trigger that opens gate `index`: "release:<colour>" for a release gate, "ticks:<n>" for a timer
# gate; "" when the index is out of range. The render cues the pending state change with it.
func gate_trigger(index: int) -> String:
	if index < 0 or index >= _gate_rects.size():
		return ""
	if _gate_ticks[index] >= 0:
		return "ticks:%d" % _gate_ticks[index]
	return "release:" + _gate_release[index]

# Ticks left until gate `index` opens on its timer; -1 for release gates or out-of-range indices.
func gate_countdown(index: int) -> int:
	if index < 0 or index >= _gate_rects.size() or _gate_ticks[index] < 0:
		return -1
	return maxi(0, _gate_ticks[index] - _ticks)

# Opens gate `i` (once) and records the gate_opened event.
func _open_gate(i: int, events: Array[Dictionary]) -> void:
	if not _gate_opened[i]:
		_gate_opened[i] = true
		events.append({"type": "gate_opened", "gate": i})

# The one sheep this dog takes: the nearest of its colour it sees from its gate (ties to the lower id).
func _pick(bench_index: int) -> Array[int]:
	var dog := bench[bench_index]
	var best: Sheep = null
	var best_d := 0.0
	for s in flock.sheep:
		if s.colour != dog.colour or not _sees(dog.gate, s):
			continue
		var d := dog.gate.distance_squared_to(s.position)
		if best == null or d < best_d or (d == best_d and s.id < best.id):
			best = s
			best_d = d
	var ids: Array[int] = []
	if best != null:
		ids.append(best.id)
	return ids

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
# Blockers the active dog walks around: the hedge it is leaping on this outing is passable for it.
func _move_hedges() -> Array[Rect2]:
	var hs := blockers()
	if _jump_hedge < 0 or _jump_hedge >= _hedges.size():
		return hs
	var out: Array[Rect2] = []
	for i in hs.size():
		if i != _jump_hedge:
			out.append(hs[i])
	return out

func _move_dog_toward(point: Vector2) -> void:
	var mh := _move_hedges()
	var goal := Flock.push_out(point, _grown_hedges(mh))
	if Flock.segment_blocked(_dog_pos, goal, mh):
		if _via == Vector2.INF or _dog_pos.distance_to(_via) < 2.0 or Flock.segment_blocked(_dog_pos, _via, mh):
			_via = _first_waypoint(goal, mh)
		if _via != Vector2.INF:
			goal = _via
	else:
		_via = Vector2.INF
	_dog_pos = Flock.push_out(_dog_pos.move_toward(goal, DOG_SPEED * Flock.DT), mh)

# First corner on the shortest path from the dog to `goal` over the visibility graph of the grown hedges' corners
# (Dijkstra, ties to the earlier corner); INF if the goal cannot be reached.
func _first_waypoint(goal: Vector2, hs: Array[Rect2]) -> Vector2:
	var grown := _grown_hedges(hs)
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
			if done[v] or Flock.segment_blocked(nodes[u], nodes[v], hs):
				continue
			var d: float = dist[u] + nodes[u].distance_to(nodes[v])
			if d < dist[v]:
				dist[v] = d
				first[v] = v if u == 0 else first[u]
	var f: int = first[n - 1]
	return nodes[f] if f > 0 and f < n - 1 else Vector2.INF

func _grown_hedges(hs: Array[Rect2]) -> Array[Rect2]:
	var out: Array[Rect2] = []
	for h in hs:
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
