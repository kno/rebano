extends GdUnitTestSuite

func test_slots_do_not_overlap_and_stay_inside_the_screen() -> void:
	for n in range(3, 7):
		var xs := DogBench.slot_xs(n)
		assert_int(xs.size()).is_equal(n)
		for i in n:
			assert_float(xs[i] - DogBench.SLOT_WIDTH / 2.0).is_greater_equal(0.0)
			assert_float(xs[i] + DogBench.SLOT_WIDTH / 2.0).is_less_equal(720.0)
			if i > 0:
				assert_float(xs[i] - xs[i - 1]).is_greater_equal(DogBench.SLOT_WIDTH)

func test_slots_are_evenly_spaced() -> void:
	for n in range(3, 7):
		var xs := DogBench.slot_xs(n)
		for i in range(2, n):
			assert_float(xs[i] - xs[i - 1]).is_equal_approx(xs[1] - xs[0], 0.001)
