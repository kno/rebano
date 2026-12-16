extends GdUnitTestSuite

const FIELD := Rect2(0, 0, 720, 1280)
const GATE := Vector2(360, 1280)
const PEN_POS := Vector2(360, 0)

func _sheep(id: int, colour: String, pos: Vector2) -> Dictionary:
	return {"id": id, "colour": colour, "pos": pos}

func _def(sheep: Array, pens: Array, dogs: Array, seed_value := 1) -> Dictionary:
	return {"field": FIELD, "seed": seed_value, "sheep": sheep, "pens": pens, "dogs": dogs}

func _red_pen(cap := 5) -> Pen:
	return Pen.new("red", cap, PEN_POS)

func _dog(colour: String, lane: int, gate := GATE) -> Dog:
	return Dog.new(colour, 1, gate, lane)

# Three red sheep at growing distance from the gate, two blue ones; one dog per sheep, one lane per dog.
func _mixed_def() -> Dictionary:
	return _def([
		_sheep(1, "red", Vector2(300, 900)),
		_sheep(2, "red", Vector2(420, 700)),
		_sheep(3, "red", Vector2(300, 500)),
		_sheep(4, "blue", Vector2(200, 800)),
		_sheep(5, "blue", Vector2(520, 600)),
	], [_red_pen(), Pen.new("blue", 5, Vector2(0, 640))],
		[_dog("red", 0), _dog("blue", 1, Vector2(0, 1280)), _dog("red", 2), _dog("red", 3), _dog("blue", 4, Vector2(0, 1280))])

func _penned_ids(events: Array) -> Array:
	var ids := []
	for e in events:
		if e["type"] == "sheep_penned":
			ids.append(e["sheep"])
	return ids

func _on_field(sim: LevelSim) -> Array:
	var ids := []
	for s in sim.flock.sheep:
		ids.append(s.id)
	return ids

func _release_and_rest(sim: LevelSim, index: int) -> Array:
	var r := sim.act(index)
	assert_bool(r["accepted"]).is_true()
	var events: Array = r["events"].duplicate()
	events.append_array(sim.run_to_rest())
	return events

func test_dog_pens_exactly_one_sheep_the_nearest_of_its_colour() -> void:
	var sim := LevelSim.new(_mixed_def())
	var events := _release_and_rest(sim, 0)
	assert_array(_penned_ids(events)).contains_exactly([1])
	assert_array(_on_field(sim)).contains_exactly_in_any_order([2, 3, 4, 5])

func test_equidistant_sheep_are_tie_broken_by_lower_id() -> void:
	var def := _def([_sheep(7, "red", Vector2(260, 800)), _sheep(3, "red", Vector2(460, 800))], [_red_pen()],
		[_dog("red", 0), _dog("red", 1)])
	assert_array(LevelSim.new(def).preview(0)).is_equal([3])

func test_other_colours_are_displaced_but_not_penned() -> void:
	var sim := LevelSim.new(_mixed_def())
	var before := {}
	for s in sim.flock.sheep:
		before[s.id] = s.position
	var events := _release_and_rest(sim, 0)
	assert_array(_penned_ids(events)).contains_exactly([1])
	var moved := 0
	for s in sim.flock.sheep:
		if s.colour == "blue" and not s.position.is_equal_approx(before[s.id]):
			moved += 1
	assert_int(moved).is_greater(0)

func test_preview_equals_sheep_actually_penned() -> void:
	var sim := LevelSim.new(_mixed_def())
	var preview := sim.preview(0)
	assert_array(preview).is_equal([1])
	var snap := sim.snapshot()
	sim.preview(0)
	assert_that(sim.snapshot()).is_equal(snap)
	var events := _release_and_rest(sim, 0)
	assert_array(_penned_ids(events)).contains_exactly(preview)

func test_preview_of_unavailable_dog_is_empty() -> void:
	var sim := LevelSim.new(_mixed_def())
	assert_array(sim.preview(-1)).is_empty()
	assert_array(sim.preview(7)).is_empty()
	_release_and_rest(sim, 0)
	assert_array(sim.preview(0)).is_empty()

func test_preview_of_a_dog_that_is_not_the_lane_front_is_empty() -> void:
	var def := _mixed_def()
	def["dogs"] = [_dog("red", 0), _dog("red", 0), _dog("red", 1), _dog("blue", 2), _dog("blue", 2)]
	var sim := LevelSim.new(def)
	assert_array(sim.preview(0)).is_equal([1])
	assert_array(sim.preview(1)).is_empty()

func test_rejected_moves_leave_snapshot_unchanged() -> void:
	# Red-only, fully playable level with two red dogs so the indices are explicit.
	var def := _def([_sheep(1, "red", Vector2(300, 900)), _sheep(2, "red", Vector2(420, 700))], [_red_pen()],
		[_dog("red", 0), _dog("red", 1)])
	var sim := LevelSim.new(def)
	var before := sim.snapshot()
	for bad in [-1, 2, 99]:
		var r := sim.act(bad)
		assert_bool(r["accepted"]).is_false()
		assert_str(r["reason"]).is_not_empty()
		assert_that(sim.snapshot()).is_equal(before)
	# A dog still active.
	assert_bool(sim.act(0)["accepted"]).is_true()
	sim.tick()
	# Dog already queued.
	assert_bool(sim.act(1)["accepted"]).is_true()
	var queued := sim.snapshot()
	assert_bool(sim.act(1)["accepted"]).is_false()
	assert_that(sim.snapshot()).is_equal(queued)
	# Dog already used.
	sim.run_to_rest()
	var rest := sim.snapshot()
	var r3 := sim.act(0)
	assert_bool(r3["accepted"]).is_false()
	assert_that(sim.snapshot()).is_equal(rest)

func test_move_rejected_when_level_not_playing() -> void:
	var def := _def([_sheep(1, "red", Vector2(300, 700))], [_red_pen()],
		[_dog("red", 0), _dog("red", 1)])
	var sim := LevelSim.new(def)
	_release_and_rest(sim, 0)
	assert_str(sim.status()).is_equal(LevelSim.WON)
	var before := sim.snapshot()
	var r := sim.act(1)
	assert_bool(r["accepted"]).is_false()
	assert_that(sim.snapshot()).is_equal(before)

func test_win_when_field_is_empty() -> void:
	var def := _def([_sheep(1, "red", Vector2(300, 700)), _sheep(2, "red", Vector2(400, 800))],
		[_red_pen()], [_dog("red", 0), _dog("red", 0)])
	var sim := LevelSim.new(def)
	assert_str(sim.status()).is_equal(LevelSim.PLAYING)
	assert_float(sim.progress()).is_equal(0.0)
	_release_and_rest(sim, 0)
	assert_float(sim.progress()).is_equal(0.5)
	var events := _release_and_rest(sim, 1)
	assert_str(sim.status()).is_equal(LevelSim.WON)
	assert_float(sim.progress()).is_equal(1.0)
	var types := events.map(func(e): return e["type"])
	assert_array(types).contains(["dog_released", "sheep_penned", "dog_left", "won"])
	assert_array(types).not_contains(["lost"])

func test_lose_early_when_a_colour_loses_its_last_dog() -> void:
	# A red sheep and a blue sheep are on the field, but only a red dog exists: the blue
	# sheep can never be penned, so the level is lost before the red dog has even run.
	var def := _def([_sheep(1, "red", Vector2(300, 700)), _sheep(2, "blue", Vector2(400, 800))],
		[_red_pen()], [_dog("red", 0)])
	var sim := LevelSim.new(def)
	assert_str(sim.status()).is_equal(LevelSim.LOST)
	assert_str(sim.loss_colour()).is_equal("blue")
	var before := sim.snapshot()
	var r := sim.act(0)
	assert_bool(r["accepted"]).is_false()
	assert_str(r["reason"]).is_equal("not_playing")
	assert_that(sim.snapshot()).is_equal(before)

func test_playing_while_a_remaining_dog_can_still_help() -> void:
	var def := _def([_sheep(1, "red", Vector2(300, 700)), _sheep(2, "red", Vector2(400, 800))],
		[_red_pen()], [_dog("red", 0), _dog("red", 0)])
	var sim := LevelSim.new(def)
	_release_and_rest(sim, 0)
	assert_str(sim.status()).is_equal(LevelSim.PLAYING)
	assert_str(sim.loss_colour()).is_equal("")

func _full_run() -> Dictionary:
	var rows := []
	var r := RandomNumberGenerator.new()
	r.seed = 11
	for i in 3:
		rows.append(_sheep(i, ["red", "blue", "green"][i % 3], Vector2(r.randf_range(60, 660), r.randf_range(300, 1000))))
	var def := _def(rows, [Pen.new("red", 1, PEN_POS), Pen.new("blue", 1, Vector2(0, 640)),
		Pen.new("green", 1, Vector2(720, 640))],
		[_dog("red", 0), _dog("blue", 1, Vector2(100, 1280)), _dog("green", 2, Vector2(620, 1280))], 5)
	var sim := LevelSim.new(def)
	for i in [1, 0, 2]:
		sim.act(i)
		sim.run_to_rest()
	return sim.snapshot()

func test_whole_level_run_is_deterministic() -> void:
	var a := _full_run()
	var b := _full_run()
	assert_that(a).is_equal(b)
	assert_int(a["penned_total"]).is_greater(0)

func test_outing_always_terminates_within_cap() -> void:
	var sim := LevelSim.new(_mixed_def())
	sim.drive_step_limit = 5
	sim.act(0)
	var n := 0
	while sim.snapshot()["active"] >= 0 and n < 10000:
		sim.tick()
		n += 1
	assert_int(n).is_less_equal(5 + LevelSim.LEAVE_MAX_STEPS + 1)
	assert_int(sim.snapshot()["active"]).is_equal(-1)

func test_default_outing_terminates_within_cap() -> void:
	var sim := LevelSim.new(_mixed_def())
	sim.act(0)
	var n := 0
	while sim.snapshot()["active"] >= 0 and n < 10000:
		sim.tick()
		n += 1
	assert_int(n).is_less_equal(LevelSim.DRIVE_MAX_STEPS + LevelSim.LEAVE_MAX_STEPS + 1)

# ---- Queue: one dog out at a time, the rest wait in tap order ----

func _queue_def() -> Dictionary:
	# Two red and two blue sheep, one dog (own lane) each: red=0, blue=1, red=2, blue=3.
	var def := _mixed_def()
	def["sheep"] = def["sheep"].filter(func(sh): return sh["id"] != 3)
	def["dogs"] = [_dog("red", 0), _dog("blue", 1, Vector2(0, 1280)), _dog("red", 2, Vector2(620, 1280)),
		_dog("blue", 3, Vector2(0, 1280))]
	return def

func _types(events: Array) -> Array:
	return events.map(func(e): return e["type"])

func test_act_while_a_dog_is_out_queues_it_with_its_position() -> void:
	var sim := LevelSim.new(_queue_def())
	assert_bool(sim.act(0)["accepted"]).is_true()
	sim.tick()
	var r2 := sim.act(2)
	assert_bool(r2["accepted"]).is_true()
	assert_array(_types(r2["events"])).is_equal(["dog_queued"])
	assert_int(r2["events"][0]["dog"]).is_equal(2)
	assert_int(r2["events"][0]["position"]).is_equal(1)
	var r3 := sim.act(1)
	assert_int(r3["events"][0]["position"]).is_equal(2)
	assert_array(sim.snapshot()["queue"]).is_equal([2, 1])
	assert_str(sim.status()).is_equal(LevelSim.PLAYING)

func test_queue_rejections_leave_snapshot_unchanged() -> void:
	var sim := LevelSim.new(_queue_def())
	sim.act(0)
	sim.tick()
	sim.act(2)
	var before := sim.snapshot()
	var queued := sim.act(2)
	assert_bool(queued["accepted"]).is_false()
	assert_str(queued["reason"]).is_equal("dog_queued")
	assert_that(sim.snapshot()).is_equal(before)
	var active := sim.act(0)
	assert_bool(active["accepted"]).is_false()
	assert_str(active["reason"]).is_equal("dog_used")
	assert_that(sim.snapshot()).is_equal(before)
	sim.run_to_rest()
	var rest := sim.snapshot()
	var used := sim.act(2)
	assert_str(used["reason"]).is_equal("dog_used")
	assert_that(sim.snapshot()).is_equal(rest)

func test_queued_dogs_are_released_automatically_in_tap_order() -> void:
	var sim := LevelSim.new(_queue_def())
	var events: Array = sim.act(1)["events"].duplicate()
	events.append_array(sim.act(2)["events"])
	events.append_array(sim.act(0)["events"])
	events.append_array(sim.run_to_rest())
	var released := events.filter(func(e): return e["type"] == "dog_released").map(func(e): return e["dog"])
	assert_array(released).is_equal([1, 2, 0])
	assert_array(sim.snapshot()["queue"]).is_empty()
	assert_int(sim.snapshot()["active"]).is_equal(-1)

func test_queued_dog_picks_its_sheep_at_release_time() -> void:
	var sim := LevelSim.new(_queue_def())
	sim.act(0)             # red dog, takes the nearest red sheep (1)
	sim.act(2)             # second red dog, queued
	var events := sim.run_to_rest()
	var released := events.filter(func(e): return e["type"] == "dog_released")
	assert_array(released[0]["targets"]).is_equal([2])
	assert_array(_penned_ids(events)).contains_exactly_in_any_order([1, 2])

func test_preview_of_a_queued_dog_shows_what_it_would_take_now() -> void:
	var sim := LevelSim.new(_queue_def())
	sim.act(0)
	sim.act(2)
	var snap := sim.snapshot()
	assert_array(sim.preview(2)).is_equal([1])
	assert_that(sim.snapshot()).is_equal(snap)

func test_status_stays_playing_while_the_queue_is_not_empty() -> void:
	var sim := LevelSim.new(_queue_def())
	sim.act(0)
	sim.act(1)
	while sim.snapshot()["active"] == 0:
		assert_str(sim.status()).is_equal(LevelSim.PLAYING)
		sim.tick()
	assert_int(sim.snapshot()["active"]).is_equal(1)

func test_queued_run_equals_the_same_order_played_one_by_one() -> void:
	var queued := LevelSim.new(_queue_def())
	for i in [1, 0, 2]:
		queued.act(i)
	queued.run_to_rest()
	var serial := LevelSim.new(_queue_def())
	for i in [1, 0, 2]:
		serial.act(i)
		serial.run_to_rest()
	assert_that(queued.snapshot()).is_equal(serial.snapshot())

func test_outing_is_a_few_seconds_at_60_fps() -> void:
	var sim := LevelSim.new(_mixed_def())
	sim.act(0)
	var n := 0
	while sim.snapshot()["active"] >= 0 and n < 10000:
		sim.tick()
		n += 1
	assert_int(n).is_less_equal(60 * 6)
