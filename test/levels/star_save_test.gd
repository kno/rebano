extends GdUnitTestSuite

const TMP := "user://star_save_test.cfg"

func _exit_test() -> void:
	DirAccess.remove_absolute(ProjectSettings.globalize_path(TMP))

func test_missing_file_reads_empty() -> void:
	assert_dict(StarSave.load_all("user://does_not_exist.cfg")).is_empty()

func test_corrupt_file_reads_empty() -> void:
	var f := FileAccess.open(TMP, FileAccess.WRITE)
	f.store_string("not a config file {{{")
	f.close()
	assert_dict(StarSave.load_all(TMP)).is_empty()

func test_round_trip() -> void:
	StarSave.save_best(2, 3, TMP)
	assert_int(StarSave.load_all(TMP).get(2, 0)).is_equal(3)

func test_best_of_keeps_the_higher_score() -> void:
	StarSave.save_best(1, 2, TMP)
	StarSave.save_best(1, 1, TMP)
	assert_int(StarSave.load_all(TMP).get(1, 0)).is_equal(2)
	StarSave.save_best(1, 3, TMP)
	assert_int(StarSave.load_all(TMP).get(1, 0)).is_equal(3)

func test_stars_are_clamped() -> void:
	StarSave.save_best(0, 9, TMP)
	assert_int(StarSave.load_all(TMP).get(0, 0)).is_equal(3)

func test_saving_one_level_keeps_the_others() -> void:
	DirAccess.remove_absolute(ProjectSettings.globalize_path(TMP))
	StarSave.save_best(0, 1, TMP)
	StarSave.save_best(5, 2, TMP)
	var all := StarSave.load_all(TMP)
	assert_int(all.get(0, 0)).is_equal(1)
	assert_int(all.get(5, 0)).is_equal(2)