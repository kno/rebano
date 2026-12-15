extends GdUnitTestSuite

const TMP := "user://progress_test.cfg"

func _exit_test() -> void:
	DirAccess.remove_absolute(ProjectSettings.globalize_path(TMP))

func test_state_for_maps_done_playable_locked() -> void:
	assert_int(Progress.state_for(0, 0)).is_equal(1)   # nothing done: level 1 playable
	assert_int(Progress.state_for(1, 0)).is_equal(0)   # level 2 locked
	assert_int(Progress.state_for(0, 3)).is_equal(2)   # done
	assert_int(Progress.state_for(2, 3)).is_equal(2)
	assert_int(Progress.state_for(3, 3)).is_equal(1)   # next playable
	assert_int(Progress.state_for(4, 3)).is_equal(0)

func test_clamp_completed_stays_in_range() -> void:
	assert_int(Progress.clamp_completed(-5)).is_equal(0)
	assert_int(Progress.clamp_completed(99)).is_equal(Levels.PATHS.size())
	assert_int(Progress.clamp_completed(4)).is_equal(4)

func test_play_index_never_out_of_range() -> void:
	assert_int(Progress.play_index(0)).is_equal(0)
	assert_int(Progress.play_index(4)).is_equal(4)
	assert_int(Progress.play_index(Levels.PATHS.size())).is_equal(Levels.PATHS.size() - 1)

func test_save_and_load_round_trip() -> void:
	Progress.save_completed(3, TMP)
	assert_int(Progress.load_completed(TMP)).is_equal(3)
	Progress.save_completed(Levels.PATHS.size(), TMP)
	assert_int(Progress.load_completed(TMP)).is_equal(Levels.PATHS.size())

func test_missing_file_loads_zero() -> void:
	assert_int(Progress.load_completed("user://does_not_exist.cfg")).is_equal(0)

func test_corrupt_file_falls_back_to_zero() -> void:
	var f := FileAccess.open(TMP, FileAccess.WRITE)
	f.store_string("not a config file {{{")
	f.close()
	assert_int(Progress.load_completed(TMP)).is_equal(0)
