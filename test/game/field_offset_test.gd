extends GdUnitTestSuite
## The field is drawn scaled by FieldView.FIELD_K under the header (a smaller field, so the bench and its
## power row fit below it); sim coordinates and input stay consistent.

func _game() -> Game:
	var g := load("res://scenes/game/game.tscn").instantiate() as Game
	add_child(g)
	g.start_at(9)   # level 10, the one of the proposal
	return g

func test_field_is_small_and_sits_above_the_bench() -> void:
	var g := _game()
	assert_float(FieldView.FIELD_K).is_less(1.0)
	# the field top (sim 130) lands at the header's bottom, and the dog gates stay above the wood
	assert_float(g.field_view.to_screen(Vector2(360, 130)).y).is_equal_approx(230.0, 2.0)
	assert_float(g.field_view.to_screen(Vector2(0, 1070)).y).is_less(DogBench.PANEL_TOP)

func test_conversions_are_inverse() -> void:
	var g := _game()
	var p := Vector2(123, 456)
	assert_float(g.field_view.to_sim(g.field_view.to_screen(p)).x).is_equal_approx(p.x, 0.01)
	assert_float(g.field_view.to_sim(g.field_view.to_screen(p)).y).is_equal_approx(p.y, 0.01)

func test_game_leaves_the_sim_alone() -> void:
	var g := _game()
	assert_vector(g.field_view.position).is_equal(Vector2.ZERO)
	assert_vector(g.sim.pens["lime"].position).is_equal(Vector2(360, 130))   # level_10.tres untouched

func test_bench_input_is_in_screen_coordinates_below_the_field() -> void:
	var g := _game()
	g._publish()
	var f := g.bench.front_pos(0)
	assert_int(g.bench.dog_at(f)).is_equal(g.sim.front_of(0))
	assert_float(f.y).is_greater(g.field_view.to_screen(Vector2(0, 1070)).y)
	assert_float(f.y).is_less(FieldView.SCREEN.y)
	# a touch on the field (screen y of a sim sheep) is not a dog
	assert_int(g.bench.dog_at(g.field_view.to_screen(g.sim.flock.sheep[0].position))).is_equal(-1)

func test_shadow_is_drawn_in_sim_coordinates_under_the_scaled_field() -> void:
	var g := _game()
	g._publish()
	var f: int = g.sim.front_of(0)
	g.field_view.hold_dog = f
	var gate: Vector2 = g.sim.bench[f].gate
	var polys := FieldView.shadow_polygons(gate, g.sim.flock.hedges, g.sim.flock.field)
	assert_int(polys.size()).is_greater(0)
	for poly in polys:
		for v in poly:
			assert_bool(g.sim.flock.field.grow(0.01).has_point(v)).is_true()   # in sim space: the field transform does the rest