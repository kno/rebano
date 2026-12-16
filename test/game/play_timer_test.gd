extends GdUnitTestSuite

func _game() -> Game:
	var g := load("res://scenes/game/game.tscn").instantiate() as Game
	add_child(g)
	return g

# A front dog that sees a sheep (the act will be accepted and start the timer).
func _releasable_front(g: Game) -> int:
	var snap := g.sim.snapshot()
	var blocked: Array = snap["no_target"]
	for f in snap["fronts"]:
		if not f in blocked:
			return f
	return -1

func test_timer_starts_on_the_first_release() -> void:
	var g := _game()
	g.start_at(0)
	assert_int(g._play_ticks).is_equal(0)
	var f := _releasable_front(g)
	assert_bool(f >= 0).is_true()
	g._on_tapped(f)
	assert_bool(g._timing).is_true()
	g._physics_process(0.016)
	assert_int(g._play_ticks).is_equal(1)

func test_timer_does_not_count_while_paused() -> void:
	var g := _game()
	g.start_at(0)
	g._on_tapped(_releasable_front(g))
	g._physics_process(0.016)
	var before := g._play_ticks
	g.hud.toggle_menu()
	for i in 10:
		g._physics_process(0.016)
	assert_int(g._play_ticks).is_equal(before)
	g.hud.toggle_menu()
	g._physics_process(0.016)
	assert_int(g._play_ticks).is_equal(before + 1)

func test_a_rejected_tap_does_not_start_the_timer() -> void:
	var g := _game()
	g.start_at(0)
	# a queued (non-front) dog is rejected with "not_front": nothing changes, the timer stays off
	var queued := -1
	for lane in g.sim.lanes():
		if lane.size() > 1:
			queued = lane[1]
			break
	assert_int(queued).is_greater_equal(0)
	g._on_tapped(queued)
	assert_bool(g._timing).is_false()
	assert_int(g._play_ticks).is_equal(0)

func test_restart_resets_the_timer() -> void:
	var g := _game()
	g.start_at(0)
	g._on_tapped(_releasable_front(g))
	g._physics_process(0.016)
	g._restart()
	assert_int(g._play_ticks).is_equal(0)
	assert_bool(g._timing).is_false()