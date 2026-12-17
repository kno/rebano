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

# ---- Opening gates (T3): door segments that start closed and open on a release colour or a tick count ----

const FIELD := Rect2(70, 130, 580, 940)
const GATE_POS := Vector2(360, 900)          # the red dog's lane gate
const SHEEP_POS := Vector2(360, 300)         # the red sheep straight above it
const PEN_POS := Vector2(360, 140)
const DOOR := Rect2(300, 560, 120, 30)       # a door segment between the red gate and the red sheep

# One red dog behind `door`, plus a blue lane whose dog sees its sheep: a closed red door then reads
# as "no_target" on a PLAYING level, not as a blocked loss.
func _door_sim(door: Dictionary) -> LevelSim:
	return LevelSim.new({"field": FIELD, "seed": 1, "gates": [door],
		"sheep": [{"id": 0, "colour": "red", "pos": SHEEP_POS},
			{"id": 1, "colour": "blue", "pos": Vector2(200, 400)}],
		"dogs": [Dog.new("red", 1, GATE_POS, 0), Dog.new("blue", 1, Vector2(200, 900), 1)],
		"pens": [Pen.new("red", 5, PEN_POS), Pen.new("blue", 5, Vector2(200, 140))]})

func _types(events: Array) -> Array:
	return events.map(func(e): return e["type"])

func test_a_closed_gate_blocks_the_sight_and_the_release_of_the_dog_behind_it() -> void:
	var sim := _door_sim({"rect": DOOR, "on": "ticks:100000"})   # never opens during the test
	assert_array(sim.preview(0)).is_empty()                        # the door hides the sheep
	assert_str(sim.act(0).reason).is_equal("no_target")            # ... so the dog cannot be released
	assert_bool(sim.is_used(0)).is_false()                         # the rejection spends nothing
	assert_str(sim.status()).is_equal(LevelSim.PLAYING)            # the blue lane still plays on
	assert_bool(sim.act(1).accepted).is_true()

func test_a_release_gate_opens_on_the_matching_release_and_the_dog_goes_out_through_it() -> void:
	# Off the sight line (gate -> sheep centre ends at y 300), across the drive up to the pen: the
	# release sees its sheep, opens the door, and the dog walks out through it to pen the sheep.
	var door := Rect2(300, 250, 120, 30)
	var sim := _door_sim({"rect": door, "on": "release:red"})
	var r := sim.act(0)
	assert_bool(r["accepted"]).is_true()
	assert_array(_types(r["events"])).is_equal(["dog_released", "gate_opened"])
	assert_int(r["events"][1]["gate"]).is_equal(0)
	var through := false
	var n := 0
	while sim.snapshot()["active"] >= 0 and n < 10000:
		sim.tick()
		n += 1
		if door.has_point(sim.snapshot()["dog_pos"] as Vector2):
			through = true
	assert_bool(through).is_true()                                 # the dog walked through the opened door
	assert_int((sim.snapshot()["penned"] as Dictionary)["red"]).is_equal(1)

func test_a_gate_only_opens_on_the_release_of_its_own_colour() -> void:
	var sim := _door_sim({"rect": DOOR, "on": "release:red"})
	var events: Array = (sim.act(1)["events"] as Array).duplicate()   # the blue dog goes out; the red door stays shut
	events.append_array(sim.run_to_rest())
	var released := events.filter(func(e): return e["type"] == "dog_released").map(func(e): return e["dog"])
	assert_array(released).is_equal([1])
	assert_array(_types(events)).not_contains("gate_opened")

func test_a_tick_gate_opens_at_the_tick_count_and_not_before() -> void:
	var sim := _door_sim({"rect": DOOR, "on": "ticks:5"})
	assert_str(sim.act(0).reason).is_equal("no_target")   # closed: the red dog sees nothing yet
	for _i in 4:
		var events: Array = sim.tick()
		assert_array(_types(events).filter(func(t): return t == "gate_opened")).is_empty()
	assert_str(sim.act(0).reason).is_equal("no_target")   # still closed before tick 5
	var fifth: Array = sim.tick()
	var opened := fifth.filter(func(e): return e["type"] == "gate_opened")
	assert_int(opened.size()).is_equal(1)
	assert_int(opened[0]["gate"]).is_equal(0)
	assert_bool(sim.act(0).accepted).is_true()            # now open: the red dog goes out

func test_gate_trigger_and_countdown_cue_the_pending_state_change() -> void:
	var rel := _door_sim({"rect": DOOR, "on": "release:sky"})
	assert_str(rel.gate_trigger(0)).is_equal("release:sky")
	assert_int(rel.gate_countdown(0)).is_equal(-1)
	assert_str(rel.gate_trigger(9)).is_equal("")
	assert_int(rel.gate_countdown(9)).is_equal(-1)
	var tim := _door_sim({"rect": DOOR, "on": "ticks:5"})
	assert_str(tim.gate_trigger(0)).is_equal("ticks:5")
	assert_int(tim.gate_countdown(0)).is_equal(5)
	for _i in 3:
		tim.tick()
	assert_int(tim.gate_countdown(0)).is_equal(2)
	tim.tick()
	tim.tick()
	assert_bool(tim.gate_open(0)).is_true()
	assert_int(tim.gate_countdown(0)).is_equal(0)
	assert_str(tim.gate_trigger(0)).is_equal("ticks:5")   # the trigger stays readable once opened

func test_a_closed_gate_hides_the_sight_ring_and_an_opened_gate_shows_it() -> void:
	var v: FieldView = auto_free(FieldView.new())
	var closed := _door_sim({"rect": DOOR, "on": "ticks:100000"})
	v.reset(closed)
	v.snap = closed.snapshot()
	assert_bool(v.sheep_visible(0, 0)).is_false()         # the door hides the red sheep: dimmed ring
	var opened := _door_sim({"rect": DOOR, "on": "ticks:1"})
	opened.tick()                                          # the gate opened on tick 1
	v.reset(opened)
	v.snap = opened.snapshot()
	assert_bool(v.sheep_visible(0, 0)).is_true()          # opened: the bright ring is back
	# The shadow reads the sim's blockers: the closed gate shades, the opened gate casts nothing.
	assert_array(FieldView.shadow_polygons(GATE_POS, closed.blockers(), FIELD)).is_not_empty()
	assert_array(FieldView.shadow_polygons(GATE_POS, opened.blockers(), FIELD)).is_empty()

func test_a_closed_gate_still_reports_a_blocked_loss_when_no_dog_can_see_anything() -> void:
	var def := {"field": FIELD, "seed": 1, "gates": [{"rect": DOOR, "on": "ticks:100000"}],
		"sheep": [{"id": 0, "colour": "red", "pos": SHEEP_POS}],
		"dogs": [Dog.new("red", 1, GATE_POS, 0)],
		"pens": [Pen.new("red", 5, PEN_POS)]}
	var sim := LevelSim.new(def)
	assert_str(sim.act(0).reason).is_equal("not_playing")   # lost from the start: the gate hides everything
	sim.tick()
	sim.tick()
	assert_bool(sim.is_blocked()).is_true()
	assert_str(sim.status()).is_equal(LevelSim.LOST)
	assert_str(sim.loss_colour()).is_equal("red")
	assert_bool(sim.loss_is_blocked()).is_true()
	# The same level without the gate is playable: the gate is what blocks it.
	def.erase("gates")
	var open := LevelSim.new(def)
	assert_str(open.status()).is_equal(LevelSim.PLAYING)
	assert_bool(open.act(0).accepted).is_true()

func test_gate_state_survives_a_state_round_trip() -> void:
	var sim := _door_sim({"rect": DOOR, "on": "ticks:2"})
	sim.tick()                                   # tick 1: still closed
	var at_tick_1 := sim.snapshot()
	var state := sim.duplicate_state()
	sim.tick()                                   # tick 2: the gate opens
	sim.tick()
	assert_that(sim.snapshot()).is_not_equal(at_tick_1)
	sim.restore(state)
	assert_that(sim.snapshot()).is_equal(at_tick_1)   # restore puts the gate back to closed
	sim.tick()                                   # tick 2 again: it opens again
	assert_bool(sim.act(0).accepted).is_true()

# A jump level with the hedge and the closed gate on the same sight line: neither may be leapt.
func _jump_sim(on: String) -> LevelSim:
	var sim := LevelSim.new({"field": FIELD, "seed": 1, "jumps": 1, "hedges": [Rect2(300, 500, 120, 30)],
		"gates": [{"rect": DOOR, "on": on}],
		"sheep": [{"id": 0, "colour": "red", "pos": SHEEP_POS}],
		"dogs": [Dog.new("red", 1, GATE_POS, 0)],
		"pens": [Pen.new("red", 5, PEN_POS)]})
	sim.set_jump_armed(true)
	return sim

func test_a_closed_gate_is_never_jumpable_even_in_a_jump_level() -> void:
	var closed := _jump_sim("ticks:100000")
	assert_int(closed.jumpable_hedges(GATE_POS, SHEEP_POS).size()).is_equal(0)   # two blockers: no hop
	assert_bool(closed.is_blocked()).is_true()
	var opened := _jump_sim("ticks:1")
	opened.tick()
	assert_array(opened.jumpable_hedges(GATE_POS, SHEEP_POS)).is_equal([0])      # gate open: the hedge alone, jumpable
	assert_bool(opened.act(0).accepted).is_true()

func test_each_gate_reports_its_own_index() -> void:
	var sim := LevelSim.new({"field": FIELD, "seed": 1,
		"gates": [{"rect": DOOR, "on": "ticks:3"}, {"rect": Rect2(150, 560, 120, 30), "on": "release:red"}],
		"sheep": [{"id": 0, "colour": "red", "pos": SHEEP_POS},
			{"id": 1, "colour": "blue", "pos": Vector2(200, 400)}],
		"dogs": [Dog.new("red", 1, GATE_POS, 0), Dog.new("blue", 1, Vector2(200, 900), 1)],
		"pens": [Pen.new("red", 5, PEN_POS), Pen.new("blue", 5, Vector2(200, 140))]})
	assert_array(sim.blockers()).contains_exactly([DOOR, Rect2(150, 560, 120, 30)])
	for _i in 2:
		assert_array(_types(sim.tick())).not_contains("gate_opened")
	var third: Array = sim.tick()
	assert_int(third.size()).is_equal(1)
	assert_int(third[0]["gate"]).is_equal(0)       # the ticks:3 gate, by index
	var r := sim.act(0)
	assert_bool(r["accepted"]).is_true()
	assert_array(_types(r["events"])).is_equal(["dog_released", "gate_opened"])
	assert_int(r["events"][1]["gate"]).is_equal(1) # the release:red gate, by index
	assert_bool(sim.gate_open(0)).is_true()
	assert_bool(sim.gate_open(1)).is_true()
	assert_array(sim.blockers()).is_empty()

func test_a_closed_gate_on_the_walk_line_is_rounded_like_a_hedge() -> void:
	# The sight line (x 360) stays clear of the gate, but the dog's walk to its drive point does not:
	# the closed gate is solid for the dog, which rounds it and still pens the sheep.
	var gate := Rect2(370, 600, 60, 30)
	var sim := LevelSim.new({"field": Rect2(0, 0, 720, 1280), "seed": 1,
		"gates": [{"rect": gate, "on": "ticks:100000"}],
		"sheep": [{"id": 1, "colour": "red", "pos": Vector2(360, 300)}],
		"dogs": [Dog.new("red", 1, Vector2(360, 900), 0)],
		"pens": [Pen.new("red", 3, Vector2(200, 140))]})
	assert_bool(sim.act(0)["accepted"]).is_true()
	var inside := false
	var n := 0
	while sim.snapshot()["active"] >= 0 and n < 10000:
		sim.tick()
		n += 1
		if gate.has_point(sim.snapshot()["dog_pos"] as Vector2):
			inside = true
	assert_bool(inside).is_false()
	assert_str(sim.status()).is_equal(LevelSim.WON)
	assert_int(n).is_less_equal(LevelSim.DRIVE_MAX_STEPS + LevelSim.LEAVE_MAX_STEPS + 1)
