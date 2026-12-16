extends GdUnitTestSuite
## Which dog's sight the field shows: the held one, or the remaining front dogs rotating after a blocked loss.

const FIELD := Rect2(70, 130, 580, 940)
const HEDGE := Rect2(300, 980, 120, 30)
const GATE := Vector2(360, 1070)

func _hedges() -> Array[Rect2]:
	return [HEDGE] as Array[Rect2]

func _sheep(id: int, pos: Vector2) -> Dictionary:
	return {"id": id, "colour": "red", "pos": pos}

func _sim(dogs: Array, sheep: Array) -> LevelSim:
	return LevelSim.new({"field": FIELD, "seed": 1, "hedges": [HEDGE], "sheep": sheep, "dogs": dogs,
		"pens": [Pen.new("red", 5, Vector2(360, 140))]})

func _view(sim: LevelSim) -> FieldView:
	var v: FieldView = auto_free(FieldView.new())
	v.reset(sim)
	v.snap = sim.snapshot()
	return v

func test_hold_shows_the_held_dog_and_release_shows_nothing() -> void:
	var sim := _sim([Dog.new("red", 1, GATE, 0)], [_sheep(1, Vector2(150, 900))])
	var v := _view(sim)
	assert_int(v.shown_dog()).is_equal(-1)
	v.hold_dog = 0
	assert_int(v.shown_dog()).is_equal(0)

func _blocked_sim() -> LevelSim:
	# two lanes, each front dog hidden from the only sheep by the hedge -> lost by blocking with dogs left
	return _sim([Dog.new("red", 1, GATE, 0), Dog.new("red", 1, Vector2(340, 1070), 1), Dog.new("red", 1, Vector2(380, 1070), 2)],
		[_sheep(1, Vector2(360, 900))])

func test_blocked_loss_rotates_the_front_dogs_every_second() -> void:
	var sim := _blocked_sim()
	assert_bool(sim.loss_is_blocked()).is_true()
	var v := _view(sim)
	v._advance_rotation(0.0)
	assert_int(v.shown_dog()).is_equal(0)
	v._advance_rotation(0.99)
	assert_int(v.shown_dog()).is_equal(0)
	v._advance_rotation(0.02)
	assert_int(v.shown_dog()).is_equal(1)
	v._advance_rotation(1.0)
	assert_int(v.shown_dog()).is_equal(2)
	v._advance_rotation(1.0)
	assert_int(v.shown_dog()).is_equal(0)

func test_hold_wins_over_the_loss_rotation() -> void:
	var v := _view(_blocked_sim())
	v._advance_rotation(1.5)
	v.hold_dog = 2
	assert_int(v.shown_dog()).is_equal(2)

func test_single_remaining_dog_stays_fixed() -> void:
	var sim := _sim([Dog.new("red", 1, GATE, 0)], [_sheep(1, Vector2(360, 900))])
	var v := _view(sim)
	v._advance_rotation(5.3)
	assert_int(v.shown_dog()).is_equal(0)

func test_colour_shortage_loss_shows_no_shadow() -> void:
	# one red sheep, no red dog at all: lost for lack of dogs, not blocked
	var sim := _sim([Dog.new("sky", 1, GATE, 0)], [_sheep(1, Vector2(150, 900))])
	assert_str(sim.status()).is_equal(LevelSim.LOST)
	assert_bool(sim.loss_is_blocked()).is_false()
	var v := _view(sim)
	v._advance_rotation(2.0)
	assert_int(v.shown_dog()).is_equal(-1)
