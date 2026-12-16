extends GdUnitTestSuite
## The power-up boxes: one square, thumb-sized box per power-up the level carries, in a centred row
## below the lanes (user: "los power ups deben aparecer debajo de los carriles de perros").

func test_one_box_per_available_powerup_in_jump_stone_whistle_order() -> void:
	assert_array(DogBench.power_rects_for(0, 0, 0)).is_empty()
	assert_int(DogBench.power_rects_for(2, 0, 0).size()).is_equal(1)
	assert_int(DogBench.power_rects_for(0, 2, 1).size()).is_equal(2)
	var three: Array = DogBench.power_rects_for(1, 1, 1)
	assert_int(three.size()).is_equal(3)
	# jump first, then stone, then whistle, centred as a row
	assert_float(three[0].position.x).is_less(three[1].position.x)
	assert_float(three[1].position.x).is_less(three[2].position.x)
	assert_float(three[0].position.y).is_equal(DogBench.POWER_Y)

func test_boxes_are_square_and_below_the_queue() -> void:
	for r in DogBench.power_rects_for(1, 1, 1):
		assert_int(int(r.size.x)).is_equal(int(DogBench.POWER_SIZE))
		assert_int(int(r.size.y)).is_equal(int(DogBench.POWER_SIZE))
		assert_float(r.position.y).is_greater(1422.0)   # below the deepest queue tile
		assert_float(r.end.y).is_less_equal(FieldView.SCREEN.y)