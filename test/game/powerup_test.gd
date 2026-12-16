extends GdUnitTestSuite
## Power-ups (T7): stone and whistle, with per-level charges in the LevelDef.
## Stone: `throw_stone` spends one charge and the impact point joins the threats fed to Flock.step
## for 30 ticks (sheep flee it like the dog). Whistle: spends one charge only when a dog is out; that
## dog leaves the field, stays unused and its lane queue puts it last (it is front again only when the
## dogs before it are used). Both are refused at zero charges or with no dog out, change nothing when
## refused, and the charges ride duplicate_state/restore/snapshot like the rest of the state.

const FIELD := Rect2(0, 0, 720, 1280)
const IMPACT := Vector2(360, 1140)   # 60 px below the test sheep: inside the fear radius, pushes it up

# One red sheep with a dog that sees it (the level plays on), with the given charges.
func _stone_def(stones := 0, whistles := 0) -> Dictionary:
	return {"field": FIELD, "seed": 1, "stones": stones, "whistles": whistles,
		"sheep": [{"id": 1, "colour": "red", "pos": Vector2(360, 1200)}],
		"dogs": [Dog.new("red", 1, Vector2(360, 1270), 0)],
		"pens": [Pen.new("red", 5, Vector2(360, 0))]}

# ---- Charges: from the def, refused at zero, change nothing ----

func test_stone_and_whistle_refuse_at_zero_charges_and_change_nothing() -> void:
	var sim := LevelSim.new(_stone_def(0, 0))
	var before := sim.snapshot()
	assert_bool(sim.throw_stone(IMPACT)).is_false()
	assert_bool(sim.whistle()).is_false()
	assert_that(sim.snapshot()).is_equal(before)
	assert_int(sim.stone_charges()).is_equal(0)
	assert_int(sim.whistle_charges()).is_equal(0)
	# One stone charge: the first throw goes through, the second is refused and leaves no trace.
	var one := LevelSim.new(_stone_def(1, 0))
	assert_bool(one.throw_stone(IMPACT)).is_true()
	assert_int(one.stone_charges()).is_equal(0)
	var mid := one.snapshot()
	assert_bool(one.throw_stone(Vector2(200, 900))).is_false()
	assert_that(one.snapshot()).is_equal(mid)
	# A whistle with no dog out is refused even with a charge in hand, and spends nothing.
	var w := LevelSim.new(_stone_def(0, 1))
	assert_int(w.whistle_charges()).is_equal(1)
	assert_bool(w.whistle()).is_false()
	assert_int(w.whistle_charges()).is_equal(1)
	assert_that(w.snapshot()).is_equal(LevelSim.new(_stone_def(0, 1)).snapshot())

func test_stones_and_whistles_round_trip_from_level_def() -> void:
	var d := LevelDef.new()
	assert_int(d.stones).is_equal(0)          # none by default
	assert_int(d.whistles).is_equal(0)
	var sim_def := d.to_sim_def()
	assert_that(sim_def.has("stones")).is_true()
	assert_that(sim_def.has("whistles")).is_true()
	assert_int(sim_def["stones"]).is_equal(0)
	assert_int(sim_def["whistles"]).is_equal(0)
	d.stones = 2
	d.whistles = 3
	var sim := LevelSim.new(d.to_sim_def())
	assert_int(sim.stone_charges()).is_equal(2)
	assert_int(sim.whistle_charges()).is_equal(3)

# ---- Stone: the impact point is a threat for exactly 30 ticks ----

func test_the_stone_threat_lives_exactly_thirty_ticks() -> void:
	var sim := LevelSim.new(_stone_def(1, 0))
	assert_bool(sim.throw_stone(IMPACT)).is_true()
	var first: Array = sim.tick()
	assert_array(first.map(func(e): return e["type"])).contains("stone_thrown")
	assert_that(first.filter(func(e): return e["type"] == "stone_thrown")[0]["pos"]).is_equal(IMPACT)
	for _i in 28:
		sim.tick()
	assert_int((sim.snapshot()["stone_threats"] as Array).size()).is_equal(1)   # tick 29: still a threat
	sim.tick()                                                                   # tick 30: it ages out
	assert_array(sim.snapshot()["stone_threats"]).is_empty()

func test_a_stone_thrown_near_a_sheep_makes_it_flee_further_than_the_same_seeded_run_without_it() -> void:
	var thrown := LevelSim.new(_stone_def(1, 0))
	var clean := LevelSim.new(_stone_def(0, 0))
	assert_bool(thrown.throw_stone(IMPACT)).is_true()
	for _i in 60:
		thrown.tick()
		clean.tick()
	var thrown_pos: Vector2 = thrown.flock.sheep[0].position
	var clean_pos: Vector2 = clean.flock.sheep[0].position
	assert_that(thrown_pos).is_not_equal(clean_pos)                              # the stone changed the run
	assert_float(thrown_pos.distance_to(IMPACT)).is_greater(clean_pos.distance_to(IMPACT))

# ---- Whistle: the out dog goes to the end of its lane, unused ----

# Lane 0: A (red, gate x 200) in front of B (blue, gate x 500); each sees its own sheep.
func _recall_def() -> Dictionary:
	return {"field": FIELD, "seed": 1, "stones": 0, "whistles": 1,
		"sheep": [{"id": 1, "colour": "red", "pos": Vector2(200, 900)},
			{"id": 2, "colour": "blue", "pos": Vector2(500, 900)}],
		"dogs": [Dog.new("red", 1, Vector2(200, 1270), 0), Dog.new("blue", 1, Vector2(500, 1270), 0)],
		"pens": [Pen.new("red", 5, Vector2(100, 140)), Pen.new("blue", 5, Vector2(600, 140))]}

func _recall_sim() -> LevelSim:
	return LevelSim.new(_recall_def())

func test_the_whistle_recalls_the_out_dog_to_the_end_of_its_lane() -> void:
	var sim := _recall_sim()
	assert_bool(sim.act(0)["accepted"]).is_true()          # A is out, the red sheep is its target
	assert_int(sim.whistle_charges()).is_equal(1)
	assert_bool(sim.whistle()).is_true()                   # the recall spends the charge
	var events: Array = sim.tick()
	assert_array(events.map(func(e): return e["type"])).contains("dog_recalled")
	assert_int(events.filter(func(e): return e["type"] == "dog_recalled")[0]["dog"]).is_equal(0)
	assert_int(sim.whistle_charges()).is_equal(0)
	# The outing ended cleanly: nobody out, no target, no queue, the level still plays.
	var snap := sim.snapshot()
	assert_int(snap["active"]).is_equal(-1)
	assert_array(snap["targets"]).is_empty()
	assert_array(snap["queue"]).is_empty()
	assert_str(sim.status()).is_equal(LevelSim.PLAYING)
	# A is back on the bench, unused, and last in its lane: B is front until B is used.
	assert_bool(sim.is_used(0)).is_false()
	assert_array(sim.lanes()[0]).is_equal([1, 0])
	assert_int(sim.front_of(0)).is_equal(1)
	# Use B (its outing ends) and only then is A front again, able to herd its sheep once more.
	assert_bool(sim.act(1)["accepted"]).is_true()
	sim.run_to_rest()
	assert_int(sim.front_of(0)).is_equal(0)
	assert_bool(sim.act(0)["accepted"]).is_true()
	sim.run_to_rest()
	assert_str(sim.status()).is_equal(LevelSim.WON)

func test_the_whistle_gives_the_field_to_the_queued_dog() -> void:
	var sim := _recall_sim()
	assert_bool(sim.act(0)["accepted"]).is_true()    # A is out
	assert_bool(sim.act(1)["accepted"]).is_true()    # B is front but A is out: B queues
	assert_array(sim.snapshot()["queue"]).is_equal([1])
	assert_bool(sim.whistle()).is_true()
	var events: Array = sim.tick()
	assert_array(events.map(func(e): return e["type"])).is_equal(["dog_recalled", "dog_released"])
	assert_int(sim.snapshot()["active"]).is_equal(1)          # B took the field in the same breath
	assert_array(sim.snapshot()["queue"]).is_empty()
	assert_bool(sim.is_used(0)).is_false()
	assert_array(sim.lanes()[0]).is_equal([1, 0])
	sim.run_to_rest()
	assert_int(sim.front_of(0)).is_equal(0)                    # B used; A is front again
	assert_bool(sim.act(0)["accepted"]).is_true()
	sim.run_to_rest()
	assert_str(sim.status()).is_equal(LevelSim.WON)

# ---- Determinism: charges, stone threats and the lane change ride the state ----

func test_charges_and_stone_threats_ride_the_state_and_the_snapshot_stay_deterministic() -> void:
	var def := _recall_def()
	def["stones"] = 2
	def["whistles"] = 2
	var a := LevelSim.new(def)
	var b := LevelSim.new(def)
	for sim in [a, b]:
		assert_bool(sim.act(0)["accepted"]).is_true()          # A goes out
		assert_bool(sim.throw_stone(Vector2(200, 840))).is_true()
		for _i in 3:
			sim.tick()
		assert_bool(sim.whistle()).is_true()                   # ...and the whistle recalls A
		for _i in 2:
			sim.tick()
	assert_that(a.snapshot()).is_equal(b.snapshot())          # mid-game: identical with power-ups in play
	# Branch-restore (the validator's pattern): duplicate, diverge, restore, and the restored sim
	# keeps playing exactly like the uninterrupted run.
	var mid := a.snapshot()
	var state := a.duplicate_state()
	a.act(1)                                  # diverge: B goes out...
	a.throw_stone(Vector2(500, 840))          # ...a second stone...
	a.whistle()                               # ...and B is recalled too
	for _i in 4:
		a.tick()
	assert_that(a.snapshot()).is_not_equal(mid)                # the branch really diverged
	a.restore(state)
	assert_that(a.snapshot()).is_equal(mid)                    # ...and the restore puts the state back
	# The restored sim replays the branch and meets the uninterrupted run (b) again: it keeps
	# playing exactly like a run that never branched.
	a.act(1)
	a.throw_stone(Vector2(500, 840))
	a.whistle()
	b.act(1)
	b.throw_stone(Vector2(500, 840))
	b.whistle()
	for _i in 4:
		a.tick()
		b.tick()
	assert_that(a.snapshot()).is_equal(b.snapshot())

func test_a_level_with_charges_still_validates_through_the_branch_restore() -> void:
	var def := _recall_def()
	def["stones"] = 1
	def["whistles"] = 2
	var result := LevelValidator.new().validate(def)
	assert_int(result["orders_total"]).is_greater(0)
	assert_bool(result["solvable"]).is_true()