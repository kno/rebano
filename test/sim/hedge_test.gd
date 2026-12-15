extends GdUnitTestSuite

const FIELD := Rect2(0, 0, 400, 600)
const HEDGE := Rect2(270, 400, 60, 30)

func _sheep(id: int, colour: String, pos: Vector2) -> Dictionary:
	return {"id": id, "colour": colour, "pos": pos}

func _def(sheep: Array, pens: Array, dogs: Array, hedges: Array, seed_value := 1) -> Dictionary:
	return {"field": FIELD, "seed": seed_value, "sheep": sheep, "pens": pens, "dogs": dogs, "hedges": hedges}

func _inside(p: Vector2, h: Rect2) -> bool:
	return p.x > h.position.x and p.x < h.end.x and p.y > h.position.y and p.y < h.end.y

# One red sheep straight above the gate; the hedge sits between them (or not).
func _sight_def(hedges: Array) -> Dictionary:
	return _def([_sheep(1, "red", Vector2(300, 350))], [Pen.new("red", 3, Vector2(0, 300))],
		[Dog.new("red", 1, Vector2(300, 600))], hedges)

func test_sheep_behind_a_hedge_is_neither_picked_nor_previewed() -> void:
	var sim := LevelSim.new(_sight_def([HEDGE]))
	assert_array(sim.preview(0)).is_empty()
	var events: Array = sim.act(0)["events"]
	assert_array(events[0]["targets"]).is_empty()
	sim.run_to_rest()
	assert_int(sim.flock.sheep.size()).is_equal(1)   # it stays on the field

func test_same_sheep_in_the_open_is_picked_and_previewed() -> void:
	var sim := LevelSim.new(_sight_def([]))
	assert_array(sim.preview(0)).contains_exactly([1])
	assert_array(sim.act(0)["events"][0]["targets"]).contains_exactly([1])
	var side := LevelSim.new(_sight_def([Rect2(100, 400, 60, 30)]))   # hedge not between gate and sheep
	assert_array(side.preview(0)).contains_exactly([1])

func test_sheep_pushed_toward_a_hedge_never_ends_inside_it() -> void:
	var h := Rect2(150, 250, 100, 60)
	var sheep := [
		_sheep(1, "red", Vector2(170, 330)), _sheep(2, "red", Vector2(200, 330)), _sheep(3, "red", Vector2(230, 330)),
		_sheep(4, "red", Vector2(160, 240)), _sheep(5, "red", Vector2(200, 280)),   # id 5 starts inside
		_sheep(6, "red", Vector2(140, 280)), _sheep(7, "red", Vector2(260, 280)),
	]
	var sim := LevelSim.new(_def(sheep, [Pen.new("red", 7, Vector2(0, 300))], [], [h]))
	var threats: Array[Vector2] = [Vector2(200, 420), Vector2(200, 150)]
	for _i in 1000:
		sim.flock.step(threats)
		for s in sim.flock.sheep:
			assert_bool(_inside(s.position, h)).is_false()
			assert_bool(FIELD.has_point(s.position)).is_true()

func test_driving_dog_goes_around_a_hedge_and_the_outing_ends_within_the_cap() -> void:
	var h := Rect2(230, 270, 40, 60)
	# Sheep right of the hedge, pen further right: the straight drive point (50 left of the sheep) lies inside the hedge.
	var sim := LevelSim.new(_def([_sheep(1, "red", Vector2(300, 300))], [Pen.new("red", 3, Vector2(400, 300))],
		[Dog.new("red", 1, Vector2(100, 600))], [h]))
	sim.act(0)
	var ticks := 0
	while sim.snapshot()["active"] >= 0 and ticks < LevelSim.DRIVE_MAX_STEPS + LevelSim.LEAVE_MAX_STEPS + 2:
		sim.tick()
		ticks += 1
		assert_bool(_inside(sim.snapshot()["dog_pos"], h)).is_false()
	assert_int(sim.snapshot()["active"]).is_equal(-1)
	assert_str(sim.status()).is_equal(LevelSim.WON)   # it got round the hedge and penned the sheep
	assert_int(ticks).is_less_equal(LevelSim.DRIVE_MAX_STEPS + LevelSim.LEAVE_MAX_STEPS + 1)

# Red sheep 1 at (80,300) is in the open; blue sheep 2 hides behind the hedge from the blue gate. Pen red is on the
# left, so the red dog comes from the right and scares sheep 2 out of the hedge's shadow; blue then sees it.
func _hidden_def() -> Dictionary:
	return _def([_sheep(1, "red", Vector2(330, 300)), _sheep(2, "blue", Vector2(300, 350))],
		[Pen.new("red", 1, Vector2(0, 300)), Pen.new("blue", 1, Vector2(300, 0))],
		[Dog.new("red", 1, Vector2(60, 600)), Dog.new("blue", 1, Vector2(300, 600))], [HEDGE])

func test_validator_order_matters_because_a_hedge_hides_a_sheep() -> void:
	var def := _hidden_def()
	var sim := LevelSim.new(def)
	assert_array(sim.preview(1)).is_empty()   # blue sees nothing at the start
	var r := LevelValidator.new().validate(def)
	var won := {}
	for row in r["orders"]:
		won[row["order"]] = row["won"]
	assert_bool(won[[0, 1]]).is_true()    # red scares it into view, then blue takes it
	assert_bool(won[[1, 0]]).is_false()   # blue goes first, sees nothing, is spent
	assert_int(r["orders_won"]).is_equal(1)

# A colour stranded (its only dog spent, sheep still hidden) ends the game even while a dog of
# another colour is out or queued; the other colour's dogs can never save it.
func test_stranded_colour_ends_game_even_with_other_colour_queued() -> void:
	var sim := LevelSim.new(_hidden_def())
	sim.act(1)   # blue (hidden) goes out first; it will pen nothing and be spent
	sim.act(0)   # red queued behind it
	var guard := 0
	while sim.snapshot()["active"] != 0 and guard < 800:
		sim.tick()
		guard += 1
	assert_int(sim.snapshot()["active"]).is_equal(0)          # red is now out
	assert_int(sim.flock.sheep.filter(func(s): return s.colour == "blue").size()).is_equal(1)  # blue sheep remain
	assert_str(sim.status()).is_equal(LevelSim.LOST)          # blue stranded -> lost now, not when red rests
