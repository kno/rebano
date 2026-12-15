class_name LevelValidator
extends RefCounted
## Plays every release order of a level's dogs and reports how many win. Plain data, no nodes.
## An order is a permutation of bench indices: each dog goes out after the previous one has left
## (same as tapping them all and letting the queue release them). LevelSim rules are untouched.
## The permutation tree is explored depth-first on ONE LevelSim: after each outing the state is
## restored to the parent's (duplicate_state/restore) instead of replaying the prefix, and a branch
## stops as soon as the level is won or lost (every completion of that prefix has the same outcome).

const MAX_DOGS := 8   # 8! = 40320 orders; more is not a handmade level

var _sim: LevelSim
var _n := 0
var _outings := 0
var _rows: Array = []   # per order: {order, won, penned}

# def: LevelDef or the Dictionary LevelSim takes. options: {seeds: int = 1}.
func validate(def, options := {}) -> Dictionary:
	var t0 := Time.get_ticks_msec()
	var sim_def: Dictionary = def.to_sim_def() if def is LevelDef else def
	var seeds: int = options.get("seeds", 1)
	var base_seed: int = sim_def["seed"]
	var per_seed: Array = []   # per seed k: order key -> won
	var main: Array = []
	var main_outings := 0
	for k in seeds:
		var d := sim_def.duplicate()
		d["seed"] = base_seed + k
		var rows := _explore(d)
		if k == 0:
			main = rows
			main_outings = _outings
		var won := {}
		for r in rows:
			won[r["order"]] = r["won"]
		per_seed.append(won)
	var wins := 0
	var by_first := {}
	var example := []
	for r in main:
		var first: int = r["order"][0] if not r["order"].is_empty() else -1
		if not by_first.has(first):
			by_first[first] = 0
		if r["won"]:
			wins += 1
			by_first[first] += 1
			if example.is_empty():
				example = r["order"]
	var result := {
		"dogs": _n, "orders_total": main.size(), "orders_won": wins,
		"win_ratio": float(wins) / main.size() if not main.is_empty() else 0.0,
		"solvable": wins > 0, "example_order": example, "wins_by_first_dog": by_first,
		"outings": main_outings, "orders": main, "seeds": seeds,
	}
	if seeds > 1:
		var sensitive := 0
		var won_by_seed: Array = []
		for won in per_seed:
			won_by_seed.append(won.values().count(true))
		for r in main:
			var o: Array = r["order"]
			r["sensitive"] = per_seed.any(func(w): return w[o] != per_seed[0][o])
			if r["sensitive"]:
				sensitive += 1
		result["sensitive_orders"] = sensitive
		result["sensitive_ratio"] = float(sensitive) / main.size() if not main.is_empty() else 0.0
		result["won_by_seed"] = won_by_seed
	result["elapsed_ms"] = Time.get_ticks_msec() - t0
	return result

# All orders for one seed; also sets _n and _outings (outings simulated for this seed).
func _explore(sim_def: Dictionary) -> Array:
	_sim = LevelSim.new(sim_def)
	_n = _sim.bench.size()
	_outings = 0
	_rows = []
	if _n <= MAX_DOGS:
		_dfs([], [])
	return _rows

func _dfs(prefix: Array, remaining_in: Array) -> void:
	var remaining: Array = remaining_in
	if prefix.is_empty():
		remaining = range(_n)
	var state := _sim.duplicate_state()
	for i in remaining:
		_sim.restore(state)
		_sim.act(i)
		_sim.run_to_rest()
		_outings += 1
		var order := prefix + [i]
		var rest := remaining.duplicate()
		rest.erase(i)
		var status := _sim.status()
		if status == LevelSim.PLAYING:
			_dfs(order, rest)
		else:
			# Won or lost: the remaining dogs cannot change it; every completion shares this outcome.
			var penned: int = _sim.duplicate_state()["penned_total"]
			for tail in _permutations(rest):
				_rows.append({"order": order + tail, "won": status == LevelSim.WON, "penned": penned})

static func _permutations(items: Array) -> Array:
	if items.size() <= 1:
		return [items.duplicate()]
	var out := []
	for i in items.size():
		var rest := items.duplicate()
		rest.remove_at(i)
		for p in _permutations(rest):
			out.append([items[i]] + p)
	return out
