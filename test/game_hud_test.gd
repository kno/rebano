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
