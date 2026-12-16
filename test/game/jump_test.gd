extends GdUnitTestSuite

const FIELD := Rect2(70, 130, 580, 940)
const HEDGE := Rect2(300, 500, 120, 30)        # the single hedge between gate and sheep
const HEDGE2 := Rect2(300, 700, 120, 30)       # a second blocker, closer to the gate
const GATE := Vector2(360, 900)
const SHEEP_POS := Vector2(360, 300)

func _sim(hedges: Array[Rect2], jumps: int, companion := true) -> LevelSim:
	# A blue lane whose dog sees keeps the level PLAYING, so "no_target" is reachable on the red lane.
	var sheep := [{"id": 0, "colour": "red", "pos": SHEEP_POS}]
	var dogs := [Dog.new("red", 1, GATE, 0)]
	var pens := [Pen.new("red", 5, Vector2(360, 140))]
	if companion:
		sheep.append({"id": 1, "colour": "blue", "pos": Vector2(200, 400)})
		dogs.append(Dog.new("blue", 1, Vector2(200, 900), 1))
		pens.append(Pen.new("blue", 5, Vector2(200, 140)))
	var def := {"field": FIELD, "seed": 1, "hedges": hedges, "sheep": sheep, "dogs": dogs, "pens": pens}
	if jumps > 0:
		def["jumps"] = jumps
	return LevelSim.new(def)

func test_unarmed_tap_cannot_leap_even_with_charges() -> void:
	var j := _sim([HEDGE], 2)
	assert_str(j.act(0).reason).is_equal("no_target")
	j.set_jump_armed(true)
	assert_bool(j.act(0).accepted).is_true()
	assert_int(j.jumps_left()).is_equal(1)
	assert_int(j.jump_hedge_index()).is_equal(0)

func test_armed_with_no_charges_stays_blocked() -> void:
	var k := _sim([HEDGE], 0)
	k.set_jump_armed(true)
	assert_str(k.act(0).reason).is_equal("no_target")
	assert_int(k.jump_hedge_index()).is_equal(-1)

func test_two_blockers_are_not_jumpable() -> void:
	var j := _sim([HEDGE, HEDGE2], 2)
	j.set_jump_armed(true)
	assert_str(j.act(0).reason).is_equal("no_jump_target")

func test_blocked_loss_needs_the_jump_charges_to_be_spent() -> void:
	var j := _sim([HEDGE], 1, false)
	assert_bool(j.is_blocked()).is_false()   # a charge remains: the leap can still reach the sheep
	var k := _sim([HEDGE], 0, false)
	assert_bool(k.is_blocked()).is_true()

func test_visibility_follows_the_armed_state() -> void:
	var v: FieldView = auto_free(FieldView.new())
	var j := _sim([HEDGE], 1)
	v.reset(j)
	v.snap = j.snapshot()
	assert_bool(v.sheep_visible(0, 0)).is_false()
	j.set_jump_armed(true)
	v.snap = j.snapshot()
	assert_bool(v.sheep_visible(0, 0)).is_true()

func test_leapable_marks_need_charges_and_a_lone_blocker() -> void:
	assert_array(_sim([HEDGE], 1).leapable_hedges()).is_equal([0])
	assert_array(_sim([HEDGE], 0).leapable_hedges()).is_empty()
	assert_array(_sim([HEDGE, HEDGE2], 1).leapable_hedges()).is_empty()

func test_armed_release_of_a_plain_target_keeps_the_charge() -> void:
	# The charge pays for the leap actually taken: releasing a dog whose target needs no hedge must
	# not burn a charge, and must leave the power-up armed for the dog that does need it.
	var j := _sim([], 2)
	j.set_jump_armed(true)
	assert_bool(j.act(0).accepted).is_true()
	assert_int(j.jumps_left()).is_equal(2)
	assert_bool(j.jump_armed()).is_true()

func test_leap_preview_follows_the_held_dog_not_the_front() -> void:
	# A held queued dog previews its leap even though preview() (front-gated) is empty: the shadow
	# opening and the bright rings come from the same per-line rule, so they cannot disagree.
	var v: FieldView = auto_free(FieldView.new())
	var def := {"field": FIELD, "seed": 1, "jumps": 2, "hedges": [HEDGE],
		"sheep": [{"id": 0, "colour": "red", "pos": SHEEP_POS}],
		"dogs": [Dog.new("red", 1, GATE, 0), Dog.new("red", 1, GATE, 0)],
		"pens": [Pen.new("red", 5, Vector2(360, 140))]}
	var j := LevelSim.new(def)
	j.set_jump_armed(true)
	v.reset(j)
	v.snap = j.snapshot()
	assert_bool(j.preview(1).is_empty())
	assert_int(v.jump_hedge_for(j.bench[1])).is_equal(0)