extends GdUnitTestSuite

func _game() -> Game:
	var g := load("res://scenes/game/game.tscn").instantiate() as Game
	add_child(g)
	return g

func test_hud_follows_game_visibility() -> void:
	var g := _game()
	g.visible = false
	assert_bool(g.hud.visible).is_false()
	g.visible = true
	assert_bool(g.hud.visible).is_true()

func test_header_shows_level_and_pending_sheep() -> void:
	var g := _game()
	g.start_at(2)
	g._publish()
	assert_str(g.hud._level_label.text).is_equal("Nivel 3")
	assert_str(g.hud._sheep_label.text).is_equal("Ovejas: %d" % g.def.sheep.size())

func test_menu_pauses_sim_and_locks_bench() -> void:
	var g := _game()
	var before := g._frame
	g.hud.toggle_menu()
	g._physics_process(0.016)
	assert_int(g._frame).is_equal(before)
	assert_bool(g.bench.locked).is_true()
	g.hud.toggle_menu()
	g._physics_process(0.016)
	assert_int(g._frame).is_equal(before + 1)
	assert_bool(g.bench.locked).is_false()

func test_restart_closes_menu_and_resets_level() -> void:
	var g := _game()
	g._physics_process(0.016)
	g.hud.toggle_menu()
	g.hud._on_restart()
	assert_bool(g.hud.menu_open).is_false()
	assert_int(g._frame).is_equal(0)

func test_exit_emits_back_and_closes_menu() -> void:
	var g := _game()
	var hits := [0]
	g.back_pressed.connect(func(): hits[0] += 1)
	g.hud.toggle_menu()
	g.hud._on_exit()
	assert_int(hits[0]).is_equal(1)
	assert_bool(g.hud.menu_open).is_false()

func test_bench_gets_the_sim_lanes_and_taps_only_fronts() -> void:
	var g := _game()
	assert_array(g.bench.lanes).is_equal(g.sim.lanes())
	for l in g.bench.lanes.size():
		var f: int = g.sim.front_of(l)
		assert_int(g.bench.dog_at(g.bench.front_pos(l))).is_equal(f)

func test_loss_message_says_not_enough_dogs_of_the_colour() -> void:
	var g := _game()
	var expected := {"coral": "rojizos", "sky": "azules", "lime": "limas"}
	for colour in expected:
		g.hud.show_status(LevelSim.LOST, false, colour)
		assert_str(g.hud._overlay_sub.text).is_equal("No quedan perros %s suficientes para las ovejas que faltan" % expected[colour])
		assert_bool(g.hud._overlay_sub.visible).is_true()

func test_blocked_loss_message_says_no_dog_can_see_the_sheep() -> void:
	var g := _game()
	g.hud.show_status(LevelSim.LOST, false, "coral", true)
	assert_str(g.hud._overlay_sub.text).is_equal("Ningún perro puede ver las ovejas que quedan")
	assert_bool(g.hud._overlay_sub.visible).is_true()

func test_end_overlay_is_a_band_under_the_header_and_keeps_a_big_button() -> void:
	var g := _game()
	g.hud.show_status(LevelSim.LOST, false, "coral", true)
	var o: Control = g.hud._overlay
	assert_float(o.position.y).is_equal(Hud.HEADER_HEIGHT)
	assert_float(o.position.y + o.size.y).is_less(300.0)   # the middle of the field stays visible
	var b: Button = g.hud._overlay_button
	assert_bool(b.size.x >= 260.0 and b.size.y >= 72.0).is_true()
	assert_bool(Rect2(Vector2.ZERO, o.size).encloses(Rect2(b.position, b.size))).is_true()
