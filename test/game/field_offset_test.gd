extends GdUnitTestSuite
## The field is drawn FieldView.OFFSET px lower than the sim says; sim coordinates and input stay consistent.

func _game() -> Game:
	var g := load("res://scenes/game/game.tscn").instantiate() as Game
	add_child(g)
	g.start_at(9)   # level 10, the one of the proposal
	return g

func test_offset_places_pens_and_gates_as_the_proposal() -> void:
	# proposal x1.846: top pens start at y~233 and the bench at y~1226
	assert_float(FieldView.to_screen(Vector2(360, 130)).y).is_equal_approx(233.0, 5.0)
	assert_float(FieldView.to_screen(Vector2(0, 1070)).y).is_less(1226.0)
	assert_float(FieldView.OFFSET).is_equal(100.0)

func test_conversions_are_inverse() -> void:
	var p := Vector2(123, 456)
	assert_vector(FieldView.to_sim(FieldView.to_screen(p))).is_equal(p)
	assert_vector(FieldView.to_screen(Vector2.ZERO)).is_equal(Vector2(0, FieldView.OFFSET))

func test_game_draws_the_field_with_the_offset_and_leaves_the_sim_alone() -> void:
	var g := _game()
	assert_vector(g.field_view.position).is_equal(Vector2(0, FieldView.OFFSET))
	assert_vector(g.sim.pens["lime"].position).is_equal(Vector2(360, 130))   # level_10.tres untouched
	# a sim point lands on screen where the node's transform says
	assert_vector(g.field_view.get_global_transform() * Vector2(360, 130)).is_equal(FieldView.to_screen(Vector2(360, 130)))

func test_bench_input_is_in_screen_coordinates_below_the_field() -> void:
	var g := _game()
	g._publish()
	var f := g.bench.front_pos(0)
	assert_int(g.bench.dog_at(f)).is_equal(g.sim.front_of(0))
	assert_float(f.y).is_greater(FieldView.to_screen(Vector2(0, 1070)).y)
	assert_float(f.y).is_less(FieldView.SCREEN.y)
	# a touch on the field (screen y of a sim sheep) is not a dog
	assert_int(g.bench.dog_at(FieldView.to_screen(g.sim.flock.sheep[0].position))).is_equal(-1)

func test_shadow_is_drawn_in_sim_coordinates_under_the_offset_node() -> void:
	var g := _game()
	g._publish()
	var f: int = g.sim.front_of(0)
	g.field_view.hold_dog = f
	var gate: Vector2 = g.sim.bench[f].gate
	var polys := FieldView.shadow_polygons(gate, g.sim.flock.hedges, g.sim.flock.field)
	assert_int(polys.size()).is_greater(0)
	for poly in polys:
		for v in poly:
			assert_bool(g.sim.flock.field.grow(0.01).has_point(v)).is_true()   # in sim space: the node offset does the rest
