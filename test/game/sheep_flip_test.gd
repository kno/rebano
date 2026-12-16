extends GdUnitTestSuite

# The flip rule: facing left mirrors with a transform (never a negative-width rect, which would
# draw displaced); the local rect stays centred and positive for both facings.

func test_drawn_sheep_is_68_px_wide() -> void:
	assert_float(SheepArt.SIZE * SheepArt.FIELD_SCALE).is_equal_approx(68.0, 0.001)
	var r := SheepArt.local_rect(SheepArt.SIZE * SheepArt.FIELD_SCALE, 0.0)
	assert_float(r.size.x).is_equal_approx(68.0, 0.001)
	assert_float(r.size.y).is_equal_approx(68.0, 0.001)
	assert_vector(r.position).is_equal(Vector2(-34.0, -34.0))   # centred on the origin

func test_flip_mirrors_left_and_keeps_right() -> void:
	assert_float(SheepArt.flip_scale(-1.0)).is_equal(-1.0)
	assert_float(SheepArt.flip_scale(1.0)).is_equal(1.0)
	assert_float(SheepArt.flip_scale(0.0)).is_equal(1.0)

func test_local_rect_is_positive_and_lifted_by_the_bob() -> void:
	var r := SheepArt.local_rect(68.0, 4.0)
	assert_float(r.size.x).is_greater(0.0)
	assert_float(r.position.y).is_equal_approx(-38.0, 0.001)   # centred, lifted 4 px
	var mirrored := SheepArt.local_rect(68.0 * SheepArt.flip_scale(-1.0), 0.0)
	assert_float(mirrored.size.x).is_less(0.0)   # a negative width would be the old bug: prove the rect never carries the facing
	assert_float(SheepArt.local_rect(68.0, 0.0).size.x).is_equal(68.0)