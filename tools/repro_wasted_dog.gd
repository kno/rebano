extends SceneTree
## Check (L6: a dog is never spent without a target, so 'no-sheep-visible' must stay 0; traces now are blocked losses: unused dogs that cannot see the sheep left).
## Repro: plays every lane-respecting order of a level and prints the first LOST trace in which a dog of the
## losing colour is still unused. Uso: godot --headless -s tools/repro_wasted_dog.gd -- levels/level_10.tres [max_traces]

var _sim: LevelSim
var _found := 0
var _max := 3
var _outings := 0
var _empty := 0     # outings with no visible sheep (dog spent by rule)
var _failed := 0    # outings with a target that was not penned
var _hedges: Array[Rect2] = []

func _init() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() > 1:
		_max = int(args[1])
	var def: LevelDef = load(args[0])
	_hedges = def.hedges.duplicate()
	_sim = LevelSim.new(def.to_sim_def())
	_dfs([], [])
	print("traces found: %d  outings: %d  no-sheep-visible: %d  target-not-penned: %d" % [_found, _outings, _empty, _failed])
	quit(0)

func _dfs(order: Array, trace: Array) -> void:
	var fronts: Array[int] = []
	for l in _sim.lanes().size():
		var f := _sim.front_of(l)
		if f >= 0 and not _sim.preview(f).is_empty():   # only dogs that see a sheep can go out (L6)
			fronts.append(f)
	for f in fronts:
		var saved := _sim.duplicate_state()
		var seen := _describe_sight(f)
		var r := _sim.act(f)
		var ev: Array[Dictionary] = r["events"].duplicate()
		ev.append_array(_sim.run_to_rest())
		var t := trace.duplicate()
		t.append(seen)
		for e in ev:
			if e["type"] in ["dog_released", "sheep_penned", "dog_left", "lost"]:
				t.append(e)
		_count(ev)
		var o := order.duplicate()
		o.append(f)
		if _sim.status() == LevelSim.LOST and _found < _max:
			var lc := _sim.loss_colour()
			var unused := 0
			for i in _sim.bench.size():
				if _sim.bench[i].colour == lc and not _sim.is_used(i):
					unused += 1
			if unused > 0:
				_found += 1
				print("=== LOST order=", o, " loss=", lc, " unused dogs of colour=", unused)
				for e in t:
					print("  ", e)
				for s in _sim.flock.sheep:
					print("  left: id=%d %s pos=%s" % [s.id, s.colour, s.position])
		if _sim.status() == LevelSim.PLAYING:
			_dfs(o, t)
		_sim.restore(saved)

# Where each sheep of the dog's colour is when it goes out, and whether a hedge blocks its sight.
func _describe_sight(f: int) -> String:
	var d := _sim.bench[f]
	var parts: Array[String] = []
	for s in _sim.flock.sheep:
		if s.colour == d.colour:
			parts.append("id%d@(%.0f,%.0f)%s" % [s.id, s.position.x, s.position.y,
				" BLOCKED" if Flock.segment_blocked(d.gate, s.position, _hedges) else " visible"])
	return "  before dog %d (%s, gate %s): %s" % [f, d.colour, d.gate, ", ".join(parts)]

func _count(ev: Array[Dictionary]) -> void:
	_outings += 1
	var penned := false
	var targets := 0
	for e in ev:
		if e["type"] == "dog_released":
			targets = e["targets"].size()
		elif e["type"] == "sheep_penned":
			penned = true
	if targets == 0:
		_empty += 1
	elif not penned:
		_failed += 1
