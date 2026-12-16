extends GdUnitTestSuite

func test_list_has_thirteen_levels_and_every_path_loads() -> void:
	assert_int(Levels.PATHS.size()).is_equal(13)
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
	assert_int(Levels.next_index(12)).is_equal(0)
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
