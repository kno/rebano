extends GdUnitTestSuite

func _hud() -> Hud:
	var h := Hud.new()
	add_child(h)
	return h

func test_win_shows_the_modal_with_the_earned_stars() -> void:
	var h := _hud()
	h.show_progress("3", 0)
	h.show_status(LevelSim.WON, false, "", false, 2, {"coral": [2, 2], "sky": [2, 2]}, 4)
	assert_bool(h._win.visible).is_true()
	assert_bool(h._overlay.visible).is_false()
	assert_int(h._win_stars).is_equal(2)
	assert_str(h._btn_next.text).is_equal("Siguiente nivel")

func test_last_level_wraps_the_primary_button() -> void:
	var h := _hud()
	h.show_progress("10", 0)
	h.show_status(LevelSim.WON, true, "", false, 3, {}, 8)
	assert_str(h._btn_next.text).is_equal("Volver a empezar")
	assert_bool(h._win_last).is_true()

func test_repeat_button_emits_restart() -> void:
	var h := _hud()
	var hits := [0]
	h.restart_pressed.connect(func(): hits[0] += 1)
	h.show_status(LevelSim.WON, false, "", false, 1, {}, 4)
	h._btn_repeat.pressed.emit()
	assert_int(hits[0]).is_equal(1)

func test_next_button_emits_action() -> void:
	var h := _hud()
	var hits := [0]
	h.action_pressed.connect(func(): hits[0] += 1)
	h.show_status(LevelSim.WON, false, "", false, 1, {}, 4)
	h._btn_next.pressed.emit()
	assert_int(hits[0]).is_equal(1)

func test_playing_hides_both_overlays() -> void:
	var h := _hud()
	h.show_status(LevelSim.WON, false, "", false, 3, {}, 4)
	h.show_status(LevelSim.PLAYING)
	assert_bool(h._win.visible).is_false()
	assert_bool(h._overlay.visible).is_false()

func test_loss_band_keeps_the_big_retry_button() -> void:
	var h := _hud()
	h.show_status(LevelSim.LOST, false, "coral", true)
	assert_bool(h._overlay.visible).is_true()
	assert_bool(h._win.visible).is_false()
	var b: Button = h._overlay_button
	assert_bool(b.size.x >= 260.0 and b.size.y >= 72.0).is_true()
	assert_bool(Rect2(Vector2.ZERO, h._overlay.size).encloses(Rect2(b.position, b.size))).is_true()
	# the button (and its 6 px drop shadow) must sit inside the cream card, not hang out of it
	assert_bool(Hud.LOSS_CARD.encloses(Rect2(b.position, b.size))).is_true()
	assert_float(Hud.LOSS_CARD.end.y).is_greater_equal(b.position.y + b.size.y + 6.0)