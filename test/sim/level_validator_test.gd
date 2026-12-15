extends GdUnitTestSuite

const FIELD := Rect2(0, 0, 720, 1280)
const GATE := Vector2(360, 1280)

func _sheep(id: int, colour: String, pos: Vector2) -> Dictionary:
	return {"id": id, "colour": colour, "pos": pos}

func _def(sheep: Array, dogs: Array, seed_value := 1) -> Dictionary:
	return {"field": FIELD, "seed": seed_value, "sheep": sheep, "dogs": dogs,
		"pens": [Pen.new("red", 5, Vector2(360, 0)), Pen.new("blue", 5, Vector2(0, 640))]}

# Every order wins: each dog's colour has exactly as many sheep as its capacity.
func _easy_def() -> Dictionary:
	return _def([
		_sheep(1, "red", Vector2(300, 600)), _sheep(2, "red", Vector2(420, 500)),
		_sheep(3, "blue", Vector2(200, 700)), _sheep(4, "blue", Vector2(150, 800)),
	], [Dog.new("red", 2, GATE), Dog.new("blue", 2, GATE)])

# Three red sheep but the red dogs can only take 1 + 1 = 2.
func _impossible_def() -> Dictionary:
	return _def([
		_sheep(1, "red", Vector2(300, 600)), _sheep(2, "red", Vector2(420, 500)), _sheep(3, "red", Vector2(360, 700)),
	], [Dog.new("red", 1, GATE), Dog.new("red", 1, GATE)])

func _mixed_def() -> Dictionary:
	return _def([
		_sheep(1, "red", Vector2(300, 900)), _sheep(2, "red", Vector2(420, 700)), _sheep(3, "red", Vector2(300, 500)),
		_sheep(4, "blue", Vector2(200, 800)), _sheep(5, "blue", Vector2(520, 600)),
	], [Dog.new("red", 2, GATE), Dog.new("red", 1, GATE), Dog.new("blue", 2, GATE)])

func _permutations(items: Array) -> Array:
	if items.size() <= 1:
		return [items.duplicate()]
	var out := []
	for i in items.size():
		var rest := items.duplicate()
		rest.remove_at(i)
		for p in _permutations(rest):
			out.append([items[i]] + p)
	return out

# Reference: replay every order from scratch on a fresh LevelSim (act + run_to_rest per dog).
func _naive(def: Dictionary) -> Dictionary:
	var res := {}
	var dogs: Array = []
	for i in def["dogs"].size():
		dogs.append(i)
	for order in _permutations(dogs):
		var sim := LevelSim.new(def)
		for i in order:
			if sim.status() != LevelSim.PLAYING:
				break
			sim.act(i)
			sim.run_to_rest()
		res[order] = [sim.status() == LevelSim.WON, sim.snapshot()["penned_total"]]
	return res

func test_trivially_solvable_level_wins_every_order() -> void:
	var r := LevelValidator.new().validate(_easy_def(), {})
	assert_int(r["dogs"]).is_equal(2)
	assert_int(r["orders_total"]).is_equal(2)
	assert_int(r["orders_won"]).is_equal(2)
	assert_float(r["win_ratio"]).is_equal(1.0)
	assert_bool(r["solvable"]).is_true()
	assert_int(r["example_order"].size()).is_equal(2)
	assert_dict(r["wins_by_first_dog"]).is_equal({0: 1, 1: 1})
	assert_bool(r.has("elapsed_ms")).is_true()

func test_impossible_level_has_no_wins() -> void:
	var r := LevelValidator.new().validate(_impossible_def(), {})
	assert_int(r["orders_total"]).is_equal(2)
	assert_int(r["orders_won"]).is_equal(0)
	assert_bool(r["solvable"]).is_false()
	assert_array(r["example_order"]).is_empty()

func test_prefix_sharing_matches_naive_replay() -> void:
	var def := _mixed_def()
	var r := LevelValidator.new().validate(def, {})
	var naive := _naive(def)
	assert_int(r["orders_total"]).is_equal(naive.size())
	var won := 0
	for row in r["orders"]:
		var ref: Array = naive[row["order"]]
		assert_bool(row["won"]).is_equal(ref[0])
		assert_int(row["penned"]).is_equal(ref[1])
		if ref[0]:
			won += 1
	assert_int(r["orders"].size()).is_equal(naive.size())
	assert_int(r["orders_won"]).is_equal(won)

func test_pruning_stops_at_won_and_lost() -> void:
	# Easy level, 2 dogs: the level is not won after the first outing (other colour left): 2 + 2 outings.
	assert_int(LevelValidator.new().validate(_easy_def(), {})["outings"]).is_equal(4)
	# Single colour, one dog takes everything: the level is won after the first outing, the other 2 dogs never go out.
	var one_shot := _def([_sheep(1, "red", Vector2(300, 600))],
		[Dog.new("red", 3, GATE), Dog.new("red", 3, GATE), Dog.new("red", 3, GATE)])
	var w := LevelValidator.new().validate(one_shot, {})
	assert_int(w["orders_total"]).is_equal(6)
	assert_int(w["orders_won"]).is_equal(6)
	assert_int(w["outings"]).is_equal(3)  # one per first dog, not 3 + 6 + 6
	# Lost early: after red dog 0 (cap 1, 2 red sheep) the blue dog has nothing to take, so [0,1] stops after 1 outing.
	var lost_early := _def([_sheep(1, "red", Vector2(300, 600)), _sheep(2, "red", Vector2(420, 500))],
		[Dog.new("red", 1, GATE), Dog.new("blue", 2, GATE)])
	var l := LevelValidator.new().validate(lost_early, {})
	assert_int(l["orders_total"]).is_equal(2)
	assert_int(l["orders_won"]).is_equal(0)
	assert_int(l["outings"]).is_equal(3)  # [0] lost; [1] then [1,0]: not 4

func test_cloned_state_equals_fresh_run() -> void:
	var def := _mixed_def()
	var a := LevelSim.new(def)
	a.act(0)
	for _i in 40:
		a.tick()
	var saved := a.duplicate_state()
	var b := LevelSim.new(def)
	b.act(1)  # diverge b, then restore it to a's state
	b.run_to_rest()
	b.restore(saved)
	assert_dict(b.snapshot()).is_equal(a.snapshot())
	a.run_to_rest()
	b.run_to_rest()
	assert_dict(b.snapshot()).is_equal(a.snapshot())
	a.act(2)
	b.act(2)
	a.run_to_rest()
	b.run_to_rest()
	assert_dict(b.snapshot()).is_equal(a.snapshot())
	# The saved state stays usable (restoring twice gives the same run).
	var c := LevelSim.new(def)
	c.restore(saved)
	c.run_to_rest()
	c.act(2)
	c.run_to_rest()
	assert_dict(c.snapshot()).is_equal(a.snapshot())

func test_seeds_report_sensitivity() -> void:
	var one := LevelValidator.new().validate(_easy_def(), {})
	assert_bool(one.has("sensitive_orders")).is_false()
	var r := LevelValidator.new().validate(_easy_def(), {"seeds": 3})
	assert_int(r["seeds"]).is_equal(3)
	assert_int(r["sensitive_orders"]).is_equal(0)
	assert_float(r["sensitive_ratio"]).is_equal(0.0)
	assert_int(r["won_by_seed"].size()).is_equal(3)
	# The impossible level never wins on any seed: also insensitive.
	assert_int(LevelValidator.new().validate(_impossible_def(), {"seeds": 2})["sensitive_orders"]).is_equal(0)

func test_cli_exit_codes() -> void:
	var cli = load("res://tools/validate.gd")
	assert_int(cli.run(PackedStringArray([]))).is_equal(2)
	assert_int(cli.run(PackedStringArray(["user://does_not_exist.tres"]))).is_equal(2)
	assert_int(cli.run(PackedStringArray(["x.tres", "--seeds", "0"]))).is_equal(2)
	assert_int(cli.run(PackedStringArray(["x.tres", "--bogus"]))).is_equal(2)
	var ok := _save_level("user://validator_ok.tres", _easy_def())
	assert_int(cli.run(PackedStringArray([ok]))).is_equal(0)
	assert_int(cli.run(PackedStringArray([ok, "--seeds", "2", "--list"]))).is_equal(0)
	assert_int(cli.run(PackedStringArray([_save_level("user://validator_bad.tres", _impossible_def())]))).is_equal(1)

func test_cli_process_exit_code_on_bad_input() -> void:
	var out := []
	var code := OS.execute(OS.get_executable_path(), ["--headless", "--path", ProjectSettings.globalize_path("res://"),
		"-s", "tools/validate.gd", "--", "nope.tres"], out)
	assert_int(code).is_equal(2)

func _save_level(path: String, def: Dictionary) -> String:
	var lv := LevelDef.new()
	lv.field = def["field"]
	lv.seed = def["seed"]
	for s in def["sheep"]:
		lv.sheep.append(s)
	for p in def["pens"]:
		lv.pens.append({"colour": p.colour, "capacity": p.capacity, "position": p.position})
	for d in def["dogs"]:
		lv.dogs.append({"colour": d.colour, "capacity": d.capacity, "gate": d.gate})
	ResourceSaver.save(lv, path)
	return path
