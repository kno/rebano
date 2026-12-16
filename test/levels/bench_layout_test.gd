extends GdUnitTestSuite
## Layout of the dog bench against Main.dc.html (390x844 proposal x Kit.SCALE).

const S := Kit.SCALE

func test_four_lane_cards_sit_where_the_proposal_puts_them() -> void:
	for l in 4:
		var r := DogBench.card_rect(4, l)
		assert_float(r.position.x).is_equal_approx((10.0 + 94.0 * l) * S, 1.0)
		assert_float(r.position.y).is_equal_approx(1156.0, 1.0)
		assert_vector(r.size).is_equal_approx(Vector2(88.0, 92.0) * S, Vector2(1, 1))
	assert_float(DogBench.PANEL_TOP).is_equal_approx(1152.0, 1.0)

func test_cards_do_not_overlap_and_stay_inside_the_screen() -> void:
	for n in range(1, 5):
		var xs := DogBench.slot_xs(n)
		assert_int(xs.size()).is_equal(n)
		for l in n:
			var r := DogBench.card_rect(n, l)
			assert_float(r.position.x).is_greater_equal(0.0)
			assert_float(r.end.x).is_less_equal(720.0)
			assert_float(xs[l]).is_equal_approx(r.get_center().x, 0.01)
			if l > 0:
				assert_bool(DogBench.card_rect(n, l - 1).intersects(r)).is_false()
				assert_float(xs[l] - xs[l - 1]).is_equal_approx(DogBench.LANE_PITCH, 0.01)

func test_bench_starts_below_the_field_and_cards_below_the_panel_top() -> void:
	var gate_row := FieldView.FIELD_T + 1070.0 * FieldView.FIELD_K   # the dog gates' screen y
	assert_float(DogBench.PANEL_TOP).is_greater_equal(gate_row)
	assert_float(DogBench.card_rect(4, 0).position.y).is_greater(DogBench.PANEL_TOP)
	assert_float(DogBench.zone_rect(4, 0).position.y).is_greater(gate_row)

func test_three_dogs_fit_each_lane_without_overlap_inside_the_screen() -> void:
	assert_int(DogBench.VISIBLE).is_equal(3)
	for three in [false, true]:
		var rows := 3 if three else 2   # a lane of two dogs keeps the proposal's single 68x48 tile
		for n in range(1, 5):
			for l in n:
				var card := DogBench.card_rect(n, l)
				var prev := card
				for k in range(1, rows):
					var t := DogBench.tile_rect(n, l, k, three)
					assert_float(t.end.y).is_less_equal(FieldView.SCREEN.y)
					assert_float(t.position.x).is_greater_equal(card.position.x)
					assert_float(t.end.x).is_less_equal(card.end.x)
					assert_bool(prev.intersects(t)).is_false()
					prev = t
					# the dog drawn on the tile (100x82 art units) fits it
					var sc := DogBench.tile_scale(k, three)
					assert_float(100.0 * sc).is_less_equal(t.size.x)
					assert_float(82.0 * sc).is_less_equal(t.size.y)

func test_tile_of_a_two_dog_lane_is_the_proposals() -> void:
	var t := DogBench.tile_rect(4, 1, 1, false)
	assert_float(t.position.x).is_equal_approx((104.0 + 10.0) * S, 1.0)
	assert_float(t.position.y).is_equal_approx(1333.0, 1.0)
	assert_vector(t.size).is_equal_approx(Vector2(68.0, 48.0) * S, Vector2(1, 1))
	assert_float(DogBench.tile_scale(1, false)).is_greater(DogBench.tile_scale(1, true))
	assert_float(DogBench.tile_scale(1, true)).is_greater(DogBench.tile_scale(2, true))   # the third dog is the smallest
	assert_float(DogBench.FRONT_SCALE).is_greater(DogBench.tile_scale(1, false))

func test_front_tap_zone_is_generous_covers_the_dog_and_stays_inside_its_lane() -> void:
	for n in range(1, 5):
		for l in n:
			var z := DogBench.zone_rect(n, l)
			assert_float(z.size.x).is_greater_equal(96.0)
			assert_float(z.size.y).is_greater_equal(96.0)
			assert_bool(z.has_point(DogBench.front_pos_of(n, l))).is_true()
			assert_float(z.end.y).is_less(DogBench.tile_rect(n, l, 1, false).position.y)   # the queued dog below is not tappable
			if l > 0:
				assert_bool(DogBench.zone_rect(n, l - 1).intersects(z)).is_false()

func test_dog_at_only_hits_the_front_of_each_lane() -> void:
	var b := DogBench.new()
	b.lanes = [[0, 1], [2]]
	b.snap = {"fronts": [0, 2]}
	var xs := DogBench.slot_xs(2)
	var f := DogBench.front_pos_of(2, 0)
	assert_int(b.dog_at(f)).is_equal(0)
	var z := DogBench.zone_rect(2, 0)
	assert_int(b.dog_at(z.position + Vector2(2, 2))).is_equal(0)   # corner of the zone
	assert_int(b.dog_at(Vector2(xs[1], f.y))).is_equal(2)
	assert_int(b.dog_at(DogBench.tile_rect(2, 0, 1, false).get_center())).is_equal(-1)   # a queued dog below
	assert_int(b.dog_at(Vector2(360, 600))).is_equal(-1)
	b.free()
