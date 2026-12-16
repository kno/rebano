extends GdUnitTestSuite
## Menu screens: every button inside 720x1558, touch-sized, and the click rect is the drawn rect.

const SCREEN := Rect2(0, 0, 720, 1558)

func _click(node: Node, p: Vector2) -> void:
	var e := InputEventMouseButton.new()
	e.button_index = MOUSE_BUTTON_LEFT
	e.pressed = true
	e.position = node.get_viewport().get_canvas_transform() * p
	node._unhandled_input(e)

func _screen(path: String) -> Node:
	var n: Node = auto_free(load(path).instantiate())
	add_child(n)
	return n

func test_start_buttons_inside_screen_and_big() -> void:
	var rects := [StartScreen.BTN_PLAY, StartScreen.BTN_LEVELS, StartScreen.BTN_OPTIONS]
	for r: Rect2 in rects:
		assert_bool(SCREEN.encloses(r)).is_true()
	assert_bool(StartScreen.BTN_PLAY.size.x >= 480 and StartScreen.BTN_PLAY.size.y >= 130).is_true()
	assert_bool(StartScreen.BTN_LEVELS.size.x >= 480 and StartScreen.BTN_LEVELS.size.y >= 110).is_true()
	assert_bool(StartScreen.BTN_OPTIONS.size.x >= 480 and StartScreen.BTN_OPTIONS.size.y >= 110).is_true()
	assert_bool(StartScreen.BTN_PLAY.intersects(StartScreen.BTN_LEVELS)).is_false()
	assert_bool(StartScreen.BTN_LEVELS.intersects(StartScreen.BTN_OPTIONS)).is_false()

func test_start_clicks_emit_and_hidden_ignores() -> void:
	var s := _screen("res://scenes/screens/start_screen.tscn") as StartScreen
	var got := []
	s.play_pressed.connect(func(): got.append("play"))
	s.levels_pressed.connect(func(): got.append("levels"))
	s.options_pressed.connect(func(): got.append("options"))
	_click(s, StartScreen.BTN_PLAY.get_center())
	_click(s, StartScreen.BTN_LEVELS.get_center())
	_click(s, StartScreen.BTN_OPTIONS.get_center())
	s.visible = false
	_click(s, StartScreen.BTN_PLAY.get_center())
	assert_array(got).is_equal(["play", "levels", "options"])

func test_level_tiles_inside_screen_and_not_overlapping() -> void:
	var l := _screen("res://scenes/screens/level_select.tscn") as LevelSelect
	for i in Levels.PATHS.size():
		assert_bool(SCREEN.encloses(l.tile_rect(i))).is_true()
		for j in range(i + 1, Levels.PATHS.size()):
			assert_bool(l.tile_rect(i).intersects(l.tile_rect(j))).is_false()
		assert_bool(l.tile_rect(i).intersects(LevelSelect.BTN_BACK)).is_false()
	assert_bool(SCREEN.encloses(LevelSelect.BTN_BACK)).is_true()
	assert_bool(LevelSelect.BTN_BACK.size.y >= Buttons.MIN_TOUCH).is_true()
	assert_dict(l.stars).is_empty()

func test_level_clicks_respect_locks() -> void:
	var l := _screen("res://scenes/screens/level_select.tscn") as LevelSelect
	l.completed = 0
	var chosen := []
	var backs := [0]
	l.level_chosen.connect(func(i): chosen.append(i))
	l.back_pressed.connect(func(): backs[0] += 1)
	_click(l, l.tile_rect(0).get_center())
	_click(l, l.tile_rect(1).get_center())   # locked
	_click(l, LevelSelect.BTN_BACK.get_center())
	assert_array(chosen).is_equal([0])
	assert_int(backs[0]).is_equal(1)

func test_options_buttons_inside_screen_and_click_toggles() -> void:
	var o := _screen("res://scenes/screens/options_screen.tscn") as OptionsScreen
	for r: Rect2 in [OptionsScreen.CARD, OptionsScreen.BTN_VIBRATION, OptionsScreen.PILL, OptionsScreen.BTN_BACK]:
		assert_bool(SCREEN.encloses(r)).is_true()
	assert_bool(OptionsScreen.BTN_VIBRATION.encloses(OptionsScreen.PILL)).is_true()
	assert_bool(OptionsScreen.CARD.encloses(OptionsScreen.BTN_VIBRATION)).is_true()
	assert_bool(OptionsScreen.BTN_BACK.size.y >= Buttons.MIN_TOUCH).is_true()
	var backs := [0]
	o.back_pressed.connect(func(): backs[0] += 1)
	var before := o.vibration
	_click(o, OptionsScreen.PILL.get_center())
	assert_bool(o.vibration).is_equal(not before)
	_click(o, OptionsScreen.PILL.get_center())   # restore the saved setting
	_click(o, OptionsScreen.BTN_BACK.get_center())
	assert_int(backs[0]).is_equal(1)
	assert_bool(o.vibration).is_equal(before)
