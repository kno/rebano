extends GdUnitTestSuite

func test_list_has_ten_levels_and_every_path_loads() -> void:
	assert_int(Levels.PATHS.size()).is_equal(10)
	for p in Levels.PATHS:
		var d := load(p) as LevelDef
		assert_object(d).is_not_null()
		assert_str(d.title).is_not_empty()

func test_levels_have_two_to_six_dogs_and_tight_capacity_per_colour() -> void:
	for p in Levels.PATHS:
		var d := load(p) as LevelDef
		assert_int(d.dogs.size()).is_between(2, 6)
		var sheep := {}
		for s in d.sheep:
			sheep[s["colour"]] = sheep.get(s["colour"], 0) + 1
		var cap := {}
		for dog in d.dogs:
			cap[dog["colour"]] = cap.get(dog["colour"], 0) + dog["capacity"]
		assert_dict(cap).is_equal(sheep)
		for pen in d.pens:
			assert_int(pen["capacity"]).is_equal(sheep[pen["colour"]])

func test_next_index_advances_and_wraps() -> void:
	assert_int(Levels.next_index(0)).is_equal(1)
	assert_int(Levels.next_index(8)).is_equal(9)
	assert_int(Levels.next_index(9)).is_equal(0)
	assert_int(Levels.next_index(-1)).is_equal(0)

func test_hedges_stay_inside_the_field_and_are_thick_enough() -> void:
	for p in Levels.PATHS:
		var d := load(p) as LevelDef
		for h in d.hedges:
			assert_bool(d.field.encloses(h)).is_true()
			assert_float(minf(h.size.x, h.size.y)).is_greater(8.0)

func test_committed_levels_match_gen_levels_output() -> void:
	var out := []
	if OS.execute("python3", ["--version"], out) != 0:
		push_warning("python3 not found: skipping the gen_levels.py drift check")
		return
	var tmp := OS.get_cache_dir().path_join("rebano_gen_%d" % Time.get_ticks_usec())
	DirAccess.make_dir_recursive_absolute(tmp)
	var script := ProjectSettings.globalize_path("res://levels/gen_levels.py")
	var rc := OS.execute("python3", ["-B", script, "--out", tmp], out, true)
	assert_int(rc).is_equal(0)
	for i in Levels.PATHS.size():
		var name := "level_%02d.tres" % (i + 1)
		assert_str(FileAccess.get_file_as_string(tmp.path_join(name))).override_failure_message(
			"%s differs from gen_levels.py output" % name).is_equal(
			FileAccess.get_file_as_string("res://levels/" + name))
	for f in DirAccess.get_files_at(tmp):
		DirAccess.remove_absolute(tmp.path_join(f))
	DirAccess.remove_absolute(tmp)
