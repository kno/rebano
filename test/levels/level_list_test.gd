extends GdUnitTestSuite

func test_list_has_twenty_two_levels_and_every_path_loads() -> void:
	assert_int(Levels.PATHS.size()).is_equal(22)
	for p in Levels.PATHS:
		var d := load(p) as LevelDef
		assert_object(d).is_not_null()
		assert_str(d.title).is_not_empty()

func test_levels_have_exactly_one_dog_per_sheep_per_colour() -> void:
	for p in Levels.PATHS:
		var d := load(p) as LevelDef
		var sheep := {}
		for s in d.sheep:
			sheep[s["colour"]] = sheep.get(s["colour"], 0) + 1
		var dogs := {}
		for dog in d.dogs:
			dogs[dog["colour"]] = dogs.get(dog["colour"], 0) + 1
		for colour in sheep:
			assert_int(dogs.get(colour, 0)).is_equal(sheep[colour])
		for pen in d.pens:
			assert_int(pen["capacity"]).is_equal(sheep[pen["colour"]])

func test_next_index_advances_and_wraps() -> void:
	assert_int(Levels.next_index(0)).is_equal(1)
	assert_int(Levels.next_index(8)).is_equal(9)
	assert_int(Levels.next_index(21)).is_equal(0)
	assert_int(Levels.next_index(-1)).is_equal(0)

func test_hedges_stay_inside_the_field_and_are_thick_enough() -> void:
	for p in Levels.PATHS:
		var d := load(p) as LevelDef
		for h in d.hedges:
			assert_bool(d.field.encloses(h)).is_true()
			assert_float(minf(h.size.x, h.size.y)).is_greater(8.0)

# Levels are hand-authored and certified by tools/validate.gd, not generated; this pins the
# structural invariants that made levels unsolvable when broken (entity inside field, sheep
# never inside a solid hedge).
func test_entities_stay_inside_the_field_and_outside_hedges() -> void:
	for p in Levels.PATHS:
		var d := load(p) as LevelDef
		for s in d.sheep:
			assert_bool(d.field.has_point(s["pos"])).is_true()
			for h in d.hedges:
				assert_bool(h.has_point(s["pos"])).is_false()

# Gates are door-segment blockers like hedges (LevelSim routes sight, targeting and dog movement
# through them until they open): same structural invariants, plus the open event must be one the sim
# understands — LevelSim silently drops a gate whose rect is not a Rect2 or whose "on" is malformed,
# which would leave the level quietly missing its puzzle.
func test_gates_stay_inside_the_field_and_open_on_a_known_event() -> void:
	for p in Levels.PATHS:
		var d := load(p) as LevelDef
		var dog_colours := {}
		for dog in d.dogs:
			dog_colours[dog["colour"]] = true
		for g in d.gates:
			assert_bool(g["rect"] is Rect2).is_true()
			var r: Rect2 = g["rect"]
			assert_bool(d.field.encloses(r)).is_true()
			assert_float(minf(r.size.x, r.size.y)).is_greater(8.0)
			var event := str(g.get("on", ""))
			assert_bool(event.begins_with("release:") or event.begins_with("ticks:")).is_true()
			if event.begins_with("release:"):
				assert_bool(dog_colours.has(event.substr("release:".length()))).is_true()
			elif event.begins_with("ticks:"):
				assert_bool(event.substr("ticks:".length()).is_valid_int()).is_true()

# Mud rects are slow-zones the Flock reads (a sheep whose centre is inside has its velocity halved per
# step): the containment invariant is the one LevelDef documents — a pool outside the field could never
# be entered (sheep are clamped inside the field), so the level would quietly lose its mud.
func test_mud_stays_inside_the_field() -> void:
	for p in Levels.PATHS:
		var d := load(p) as LevelDef
		for m in d.mud:
			assert_bool(d.field.encloses(m)).is_true()
