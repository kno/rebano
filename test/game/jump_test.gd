extends GdUnitTestSuite

const FIELD := Rect2(70, 130, 580, 940)
const HEDGE := Rect2(300, 500, 120, 30)        # the single hedge between gate and sheep
const HEDGE2 := Rect2(300, 700, 120, 30)       # a second blocker, closer to the gate
const GATE := Vector2(360, 900)
const SHEEP_POS := Vector2(360, 300)

func _sim(hedges: Array[Rect2], jump: bool) -> LevelSim:
	# A blue lane whose dog sees keeps the level PLAYING, so "no_target" is reachable on the red lane.
	var def := {"field": FIELD, "seed": 1, "hedges": hedges,
		"sheep": [{"id": 0, "colour": "red", "pos": SHEEP_POS},
			{"id": 1, "colour": "blue", "pos": Vector2(200, 400)}],
		"dogs": [Dog.new("red", 1, GATE, 0), Dog.new("blue", 1, Vector2(200, 900), 1)],
		"pens": [Pen.new("red", 5, Vector2(360, 140)), Pen.new("blue", 5, Vector2(200, 140))]}
	if jump:
		def["jump"] = true
	return LevelSim.new(def)

func test_one_intersecting_hedge_is_jumpable_only_in_a_jump_level() -> void:
	assert_int(_sim([HEDGE], false).jumpable_hedges(GATE, SHEEP_POS).size()).is_equal(0)
	var j := _sim([HEDGE], true)
	var hits := j.jumpable_hedges(GATE, SHEEP_POS)
	assert_int(hits.size()).is_equal(1)
	assert_int(hits[0]).is_equal(0)

func test_two_blockers_cannot_be_leapt() -> void:
	var j := _sim([HEDGE, HEDGE2], true)
	assert_int(j.jumpable_hedges(GATE, SHEEP_POS).size()).is_equal(0)
	assert_str(j.act(0).reason).is_equal("no_target")

func test_jump_level_releases_a_dog_whose_only_blocker_is_one_hedge() -> void:
	var j := _sim([HEDGE], true)
	assert_bool(j.act(0).accepted).is_true()
	assert_int(j.jump_hedge_index()).is_equal(0)
	var n := _sim([HEDGE], false)
	assert_str(n.act(0).reason).is_equal("no_target")
	assert_int(n.jump_hedge_index()).is_equal(-1)

func test_jump_level_walks_the_hedge_instead_of_around_it() -> void:
	var j := _sim([HEDGE], true)
	j.act(0)
	j.run_to_rest()
	assert_int((j.snapshot()["penned"] as Dictionary)["red"]).is_equal(1)

func test_sight_ring_shows_the_sheep_behind_a_jumpable_hedge() -> void:
	var v: FieldView = auto_free(FieldView.new())
	var j := _sim([HEDGE], true)
	v.reset(j)
	v.snap = j.snapshot()
	assert_bool(v.sheep_visible(0, 0)).is_true()
	var n := _sim([HEDGE], false)
	v.reset(n)
	v.snap = n.snapshot()
	assert_bool(v.sheep_visible(0, 0)).is_false()

func test_shadow_hedges_drops_only_the_jumpable_one() -> void:
	assert_array(FieldView.shadow_hedges([HEDGE], 0)).is_empty()
	assert_array(FieldView.shadow_hedges([HEDGE, HEDGE2], 1)).is_equal([HEDGE])

func test_leapable_hedges_marks_the_leapable_hedge_only_in_jump_levels() -> void:
	assert_array(_sim([HEDGE], true).leapable_hedges()).is_equal([0])
	assert_array(_sim([HEDGE], false).leapable_hedges()).is_empty()
	assert_array(_sim([HEDGE, HEDGE2], true).leapable_hedges()).is_empty()