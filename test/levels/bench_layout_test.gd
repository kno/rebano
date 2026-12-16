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

func test_three_rows_stack_top_down_without_overlap_inside_the_screen() -> void:
	assert_int(DogBench.VISIBLE).is_equal(3)
	assert_float(DogBench.row_span(0).x).is_greater_equal(1070.0)   # below the field
	for k in DogBench.VISIBLE:
		assert_float(DogBench.row_span(k).y).is_less_equal(1280.0)
		if k > 0:
			assert_float(DogBench.row_y(k) - DogBench.row_y(k - 1)).is_greater_equal(58.0)
			assert_float(DogBench.row_span(k).x).is_greater_equal(DogBench.row_span(k - 1).y)   # no overlap
	assert_float(DogBench.FRONT_SCALE).is_greater_equal(1.3)
	assert_float(DogBench.QUEUE_SCALE).is_less(DogBench.FRONT_SCALE)

func test_front_tap_zone_is_generous_and_inside_its_lane() -> void:
	assert_float(DogBench.FRONT_SIZE).is_greater_equal(96.0)
	assert_float(DogBench.SLOT_WIDTH).is_greater_equal(96.0)

func test_dog_at_only_hits_the_front_of_each_lane() -> void:
	var b := DogBench.new()
	b.lanes = [[0, 1], [2]]
	b.snap = {"fronts": [0, 2]}
	var xs := DogBench.slot_xs(2)
	var y := DogBench.row_y(0)
	assert_int(b.dog_at(Vector2(xs[0], y))).is_equal(0)
	assert_int(b.dog_at(Vector2(xs[0] + 48, y + 48))).is_equal(0)   # edge of the 100x100 zone
	assert_int(b.dog_at(Vector2(xs[1], y))).is_equal(2)
	assert_int(b.dog_at(Vector2(xs[0], DogBench.row_y(1)))).is_equal(-1)   # a queued dog below
	assert_int(b.dog_at(Vector2(360, 600))).is_equal(-1)
	b.free()
