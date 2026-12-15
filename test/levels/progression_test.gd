extends GdUnitTestSuite

func test_win_goes_to_next_level() -> void:
	assert_int(Progression.next_level(0, true)).is_equal(1)
	assert_int(Progression.next_level(8, true)).is_equal(9)

func test_win_after_last_level_wraps_to_first() -> void:
	assert_int(Progression.next_level(Levels.PATHS.size() - 1, true)).is_equal(0)

func test_loss_retries_the_same_level() -> void:
	assert_int(Progression.next_level(4, false)).is_equal(4)
	assert_int(Progression.next_level(-1, false)).is_equal(-1)

func test_win_on_out_of_list_level_goes_to_first() -> void:
	assert_int(Progression.next_level(-1, true)).is_equal(0)

func test_only_the_last_level_is_last() -> void:
	assert_bool(Progression.is_last(Levels.PATHS.size() - 1)).is_true()
	assert_bool(Progression.is_last(0)).is_false()
	assert_bool(Progression.is_last(-1)).is_false()

func test_start_index_for_list_path_unknown_path_and_none() -> void:
	assert_int(Progression.start_index("")).is_equal(0)
	assert_int(Progression.start_index(Levels.PATHS[3])).is_equal(3)
	assert_int(Progression.start_index("res://levels/level_01.tres")).is_equal(0)
	assert_int(Progression.start_index("res://levels/not_in_list.tres")).is_equal(-1)
