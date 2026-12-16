extends GdUnitTestSuite

func test_for_time_gives_three_at_the_fast_margin() -> void:
	var p := Stars.par(6)
	assert_int(Stars.for_time(p["three"], 6)).is_equal(3)
	assert_int(Stars.for_time(p["three"] - 0.001, 6)).is_equal(3)

func test_for_time_gives_two_between_the_margins() -> void:
	var p := Stars.par(6)
	assert_int(Stars.for_time(p["three"] + 0.001, 6)).is_equal(2)
	assert_int(Stars.for_time(p["two"], 6)).is_equal(2)

func test_for_time_gives_one_beyond_the_slow_margin() -> void:
	var p := Stars.par(6)
	assert_int(Stars.for_time(p["two"] + 0.001, 6)).is_equal(1)
	assert_int(Stars.for_time(99999.0, 6)).is_equal(1)

func test_more_dogs_allows_more_time() -> void:
	assert_float(Stars.par(8)["three"]).is_greater(Stars.par(4)["three"])
	assert_float(Stars.par(8)["two"]).is_greater(Stars.par(4)["two"])

func test_the_fastest_calibrated_plays_stay_three_stars() -> void:
	# tools/calibrate_stars.gd measured 1.2-5.4 s of simulation for the example winning orders;
	# a competent player adds reflection on top, the 3-star margin must absorb it.
	for dogs in [4, 6, 8]:
		assert_int(Stars.for_time(5.0 + 4.5 * dogs, dogs)).is_equal(3)