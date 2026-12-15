extends SceneTree
## Finds "stuck dog" episodes (bug L12) over every release order of the given levels.
## Uso: godot --headless -s tools/find_stuck_dogs.gd -- [levels/level_01.tres ...]   (default: level_01..10)
## Stuck = while a dog is out, (a) its position never gets farther than MOVE_MIN from where a WINDOW of consecutive ticks began without penning a
## sheep in them, or (b) it stays within HEDGE_MARGIN + 2 of a hedge for more than WINDOW consecutive ticks.
## The order tree is explored depth-first on one LevelSim (as LevelValidator does), one outing per node.
## Exit: 0 no stuck episode, 1 some found, 2 bad input.

const WINDOW := 30
const MOVE_MIN := 4.0
const TOUCH := LevelSim.HEDGE_MARGIN + 2.0

var _sim: LevelSim
var _hedges: Array[Rect2] = []
var _stat := {}

func _init() -> void:
	quit(run(OS.get_cmdline_user_args()))

func run(args: PackedStringArray) -> int:
	var paths: Array[String] = []
	for a in args:
		paths.append(a)
	if paths.is_empty():
		for n in range(1, 11):
			paths.append("res://levels/level_%02d.tres" % n)
	var total := 0
	for path in paths:
		var def = load(path) if ResourceLoader.exists(path) else null
		if not def is LevelDef:
			printerr("error: not a LevelDef: ", path)
			return 2
		var st := scan(def)
		total += st["episodes"]
		print("%s: outings=%d stuck_episodes=%d worst_ticks=%d" % [path.get_file(), st["outings"], st["episodes"], st["worst"]])
		if st["example"] != "":
			print("  example: ", st["example"])
	return 0 if total == 0 else 1

func scan(def: LevelDef) -> Dictionary:
	var sim_def := def.to_sim_def()
	_hedges = []
	for h in sim_def.get("hedges", []):
		_hedges.append(h)
	_sim = LevelSim.new(sim_def)
	_stat = {"outings": 0, "episodes": 0, "worst": 0, "example": "", "title": def.title}
	_dfs([], range(_sim.bench.size()))
	return _stat

func _dfs(prefix: Array, remaining: Array) -> void:
	var state := _sim.duplicate_state()
	for i in remaining:
		_sim.restore(state)
		_sim.act(i)
		_play_outing(prefix + [i])
		var rest := remaining.duplicate()
		rest.erase(i)
		if _sim.status() == LevelSim.PLAYING:
			_dfs(prefix + [i], rest)

func _dist_to_hedges(p: Vector2) -> float:
	var best := INF
	for h in _hedges:
		var dx := maxf(maxf(h.position.x - p.x, p.x - h.end.x), 0.0)
		var dy := maxf(maxf(h.position.y - p.y, p.y - h.end.y), 0.0)
		best = minf(best, Vector2(dx, dy).length())
	return best

func _nearest_hedge(p: Vector2) -> Rect2:
	var best := Rect2()
	var bd := INF
	for h in _hedges:
		var dx := maxf(maxf(h.position.x - p.x, p.x - h.end.x), 0.0)
		var dy := maxf(maxf(h.position.y - p.y, p.y - h.end.y), 0.0)
		var d := Vector2(dx, dy).length()
		if d < bd:
			bd = d
			best = h
	return best

func _play_outing(order: Array) -> void:
	_stat["outings"] += 1
	var trail: Array[Vector2] = [_sim._dog_pos]
	var pen_ticks: Array[int] = []    # tick indexes (within the outing) where the penned total grew
	var penned: int = _sim._penned_total
	var touch_run := 0
	var still_run := 0
	var t := 0
	while _sim._active >= 0 and t < 8 * (LevelSim.DRIVE_MAX_STEPS + LevelSim.LEAVE_MAX_STEPS + 2):
		_sim.tick()
		t += 1
		if _sim._active < 0:
			break
		trail.append(_sim._dog_pos)
		if _sim._penned_total != penned:
			penned = _sim._penned_total
			pen_ticks.append(t)
		var pos: Vector2 = _sim._dog_pos
		# (b) touching a hedge
		if _dist_to_hedges(pos) <= TOUCH:
			touch_run += 1
		else:
			if touch_run > WINDOW:
				_report(order, t - touch_run, touch_run, pos, "touch")
			touch_run = 0
		# (a) not moving over a full window with no sheep penned in it
		var moved_little := false
		if t >= WINDOW:
			moved_little = true
			for k in range(t - WINDOW, t):   # every position of the window stays within MOVE_MIN of its start
				if trail[k].distance_to(trail[t - WINDOW]) >= MOVE_MIN:
					moved_little = false
					break
		if moved_little:
			for pt in pen_ticks:
				if pt > t - WINDOW:
					moved_little = false
		if moved_little:
			still_run += 1
		else:
			if still_run > 0:
				_report(order, t - still_run - WINDOW, still_run + WINDOW, trail[t - 1], "still")
			still_run = 0
	if touch_run > WINDOW:
		_report(order, t - touch_run, touch_run, _sim._dog_pos, "touch")
	if still_run > 0:
		_report(order, t - still_run - WINDOW, still_run + WINDOW, _sim._dog_pos, "still")

func _report(order: Array, start_tick: int, duration: int, pos: Vector2, kind: String) -> void:
	_stat["episodes"] += 1
	if duration > _stat["worst"]:
		_stat["worst"] = duration
		_stat["example"] = "%s order=%s outing=%d tick=%d dog=(%.1f,%.1f) hedge=%s duration=%d" % [
			kind, order, order.size() - 1, start_tick, pos.x, pos.y, _nearest_hedge(pos), duration]
