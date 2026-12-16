extends GdUnitTestSuite
## Lane gates: open while the lane's dog is out, animated on frame time (view state only).

func _dogs() -> Array[Dog]:
	var d: Array[Dog] = []
	for lane in [0, 1, 0]:
		d.append(Dog.new("coral", 1, Vector2.ZERO, lane))
	return d

func test_gate_is_open_only_for_the_lane_of_the_active_dog() -> void:
	var d := _dogs()
	assert_bool(GateArt.is_open({"active": 1}, d, 1)).is_true()
	assert_bool(GateArt.is_open({"active": 1}, d, 0)).is_false()
	assert_bool(GateArt.is_open({"active": 2}, d, 0)).is_true()
	assert_bool(GateArt.is_open({"active": -1}, d, 0)).is_false()   # nobody out: all closed
	assert_bool(GateArt.is_open({}, d, 0)).is_false()

func test_step_takes_a_quarter_second_each_way_and_stays_in_range() -> void:
	assert_float(GateArt.step(0.0, 1.0, GateArt.OPEN_TIME / 2.0)).is_equal_approx(0.5, 0.001)
	assert_float(GateArt.step(0.0, 1.0, 1.0)).is_equal(1.0)
	assert_float(GateArt.step(1.0, 0.0, GateArt.OPEN_TIME / 2.0)).is_equal_approx(0.5, 0.001)
	assert_float(GateArt.step(0.3, 0.0, 1.0)).is_equal(0.0)
	assert_float(GateArt.OPEN_TIME).is_equal_approx(0.25, 0.001)

func test_leaf_angle_goes_from_closed_to_the_proposals_105_degrees() -> void:
	assert_float(GateArt.angle(0.0)).is_equal(0.0)
	assert_float(GateArt.angle(1.0)).is_equal_approx(deg_to_rad(105.0), 0.0001)
	assert_float(GateArt.angle(0.5)).is_between(0.1, deg_to_rad(105.0) - 0.1)

func test_bench_opens_the_active_lane_gate_and_closes_it_when_the_dog_is_back() -> void:
	var b := DogBench.new()
	b.dogs = _dogs()
	b.lanes = [[0, 2], [1]]
	b.snap = {"active": 1, "queue": [], "used": [false, true, false], "fronts": [0, -1], "no_target": []}
	b._process(GateArt.OPEN_TIME / 2.0)
	assert_float(b.gate_openness(1)).is_equal_approx(0.5, 0.001)   # half open
	assert_float(b.gate_openness(0)).is_equal(0.0)
	b._process(GateArt.OPEN_TIME)
	assert_float(b.gate_openness(1)).is_equal(1.0)
	b.snap["active"] = -1
	b._process(GateArt.OPEN_TIME / 2.0)
	assert_float(b.gate_openness(1)).is_equal_approx(0.5, 0.001)
	b._process(GateArt.OPEN_TIME)
	assert_float(b.gate_openness(1)).is_equal(0.0)
	b.snap["active"] = 0
	b._process(1.0)
	b.reset_gates()   # a restart closes at once
	assert_float(b.gate_openness(0)).is_equal(0.0)
	b.free()

func test_game_sim_release_drives_the_gate_without_touching_the_sim() -> void:
	var g := load("res://scenes/game/game.tscn").instantiate() as Game
	add_child(g)
	g.start_at(9)
	var f: int = g.sim.front_of(0)
	var before: Dictionary = g.sim.snapshot()
	assert_bool(GateArt.is_open(before, g.bench.dogs, 0)).is_false()
	g.sim.act(f)
	var after: Dictionary = g.sim.snapshot()
	assert_bool(GateArt.is_open(after, g.bench.dogs, 0)).is_true()
	assert_bool(GateArt.is_open(after, g.bench.dogs, 1)).is_false()
