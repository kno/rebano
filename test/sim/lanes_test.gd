extends GdUnitTestSuite
## Dog lanes: one sheep per dog, only the front dog of a lane can act, per-colour early loss.

const FIELD := Rect2(0, 0, 720, 1280)
const GATE := Vector2(360, 1280)
const HEDGE := Rect2(300, 1000, 120, 40)   # hides a sheep straight above the gate

func _sheep(id: int, colour: String, pos: Vector2) -> Dictionary:
	return {"id": id, "colour": colour, "pos": pos}

func _dog(colour: String, lane: int) -> Dog:
	return Dog.new(colour, 1, GATE, lane)

func _def(sheep: Array, dogs: Array, hedges := []) -> Dictionary:
	return {"field": FIELD, "seed": 1, "sheep": sheep, "hedges": hedges, "dogs": dogs,
		"pens": [Pen.new("red", 5, Vector2(360, 0)), Pen.new("blue", 5, Vector2(0, 640))]}

# Lane 0: red, blue (queue order); lane 1: red. Sheep: 2 red, 1 blue.
func _lane_def() -> Dictionary:
	return _def([_sheep(1, "red", Vector2(300, 700)), _sheep(2, "red", Vector2(420, 600)),
		_sheep(3, "blue", Vector2(200, 800))], [_dog("red", 0), _dog("blue", 0), _dog("red", 1)])

func test_a_dog_pens_exactly_one_sheep() -> void:
	var sim := LevelSim.new(_def([_sheep(1, "red", Vector2(300, 700)), _sheep(2, "red", Vector2(420, 600))],
		[_dog("red", 0), _dog("red", 1)]))
	sim.act(0)
	var events := sim.run_to_rest()
	assert_int(events.filter(func(e): return e["type"] == "sheep_penned").size()).is_equal(1)
	assert_int(sim.flock.sheep.size()).is_equal(1)
	assert_float(sim.progress()).is_equal(0.5)

func test_lanes_and_fronts_are_exposed() -> void:
	var sim := LevelSim.new(_lane_def())
	assert_array(sim.lanes()).is_equal([[0, 1], [2]])
	assert_int(sim.front_of(0)).is_equal(0)
	assert_int(sim.front_of(1)).is_equal(2)
	assert_int(sim.front_of(5)).is_equal(-1)
	assert_array(sim.snapshot()["fronts"]).is_equal([0, 2])

func test_only_the_lane_front_can_be_tapped() -> void:
	var sim := LevelSim.new(_lane_def())
	var before := sim.snapshot()
	var r := sim.act(1)
	assert_bool(r["accepted"]).is_false()
	assert_str(r["reason"]).is_equal("not_front")
	assert_that(sim.snapshot()).is_equal(before)
	assert_bool(sim.act(2)["accepted"]).is_true()   # front of the other lane

func test_next_dog_of_the_lane_becomes_tappable_when_the_front_leaves() -> void:
	var sim := LevelSim.new(_lane_def())
	sim.act(0)
	assert_int(sim.front_of(0)).is_equal(1)          # next one is available as soon as the front is released
	sim.run_to_rest()
	assert_int(sim.front_of(0)).is_equal(1)
	var r := sim.act(1)
	assert_bool(r["accepted"]).is_true()
	sim.run_to_rest()
	assert_int(sim.front_of(0)).is_equal(-1)
	assert_array(sim.snapshot()["fronts"]).is_equal([-1, 2])

func test_next_dog_of_the_lane_can_be_queued_while_the_front_is_out() -> void:
	var sim := LevelSim.new(_lane_def())
	sim.act(0)
	var r := sim.act(1)
	assert_bool(r["accepted"]).is_true()
	assert_str(r["events"][0]["type"]).is_equal("dog_queued")

func test_early_loss_when_a_colour_has_fewer_dogs_than_sheep() -> void:
	# 2 red sheep, 1 red dog (blue is fine): lost at once, naming red.
	var sim := LevelSim.new(_def([_sheep(1, "red", Vector2(300, 700)), _sheep(2, "red", Vector2(420, 600)),
		_sheep(3, "blue", Vector2(200, 800))], [_dog("red", 0), _dog("blue", 1), _dog("blue", 1)]))
	assert_str(sim.status()).is_equal(LevelSim.LOST)
	assert_str(sim.loss_colour()).is_equal("red")
	assert_str(sim.act(0)["reason"]).is_equal("not_playing")

func test_a_dog_that_sees_no_sheep_is_rejected_without_changing_state() -> void:
	# Sheep 1 (red) is hidden behind the hedge from the red dog's gate, a blue dog can still move: level playing.
	var sim := LevelSim.new(_def([_sheep(1, "red", Vector2(360, 900)), _sheep(2, "blue", Vector2(200, 800))],
		[_dog("red", 0), _dog("blue", 1), _dog("red", 2)], [HEDGE]))
	assert_str(sim.status()).is_equal(LevelSim.PLAYING)
	assert_array(sim.preview(0)).is_empty()
	var before := sim.snapshot()
	var r := sim.act(0)
	assert_bool(r["accepted"]).is_false()
	assert_str(r["reason"]).is_equal("no_target")
	assert_array(r["events"]).is_empty()
	assert_that(sim.snapshot()).is_equal(before)

func test_no_target_is_also_rejected_while_another_dog_is_out() -> void:
	var sim := LevelSim.new(_def([_sheep(1, "red", Vector2(360, 900)), _sheep(2, "blue", Vector2(200, 800))],
		[_dog("red", 0), _dog("blue", 1), _dog("blue", 2)], [HEDGE]))
	sim.act(1)
	var before := sim.snapshot()
	assert_str(sim.act(0)["reason"]).is_equal("no_target")
	assert_that(sim.snapshot()).is_equal(before)

func test_level_is_lost_when_no_front_dog_sees_a_sheep() -> void:
	var sim := LevelSim.new(_def([_sheep(1, "red", Vector2(360, 900))], [_dog("red", 0), _dog("red", 0)], [HEDGE]))
	assert_str(sim.status()).is_equal(LevelSim.LOST)
	assert_bool(sim.is_blocked()).is_true()
	assert_str(sim.loss_colour()).is_equal("red")
	assert_str(sim.act(0)["reason"]).is_equal("not_playing")

# Dog 0 (gate x=100) and dog 1 (gate x=360) both see red sheep 1; red sheep 2 is hidden from gate 360 by the wide hedge.
func _skip_def() -> Dictionary:
	return {"field": FIELD, "seed": 1, "hedges": [Rect2(240, 1000, 240, 40)],
		"sheep": [_sheep(1, "red", Vector2(150, 900)), _sheep(2, "red", Vector2(360, 900))],
		"dogs": [Dog.new("red", 1, Vector2(100, 1280), 0), Dog.new("red", 1, GATE, 1)],
		"pens": [Pen.new("red", 5, Vector2(360, 0))]}

func test_a_queued_dog_without_a_target_at_release_is_skipped_not_spent() -> void:
	var sim := LevelSim.new(_skip_def())
	assert_array(sim.preview(1)).is_equal([1])
	assert_bool(sim.act(0)["accepted"]).is_true()
	assert_bool(sim.act(1)["accepted"]).is_true()   # sees sheep 1 now: queued
	var events := sim.run_to_rest()
	var types := events.map(func(e): return e["type"])
	assert_array(types).contains(["sheep_penned", "dog_left", "dog_skipped"])
	assert_array(types).not_contains(["dog_released"])
	assert_bool(sim.snapshot()["used"][1]).is_false()
	assert_array(sim.snapshot()["queue"]).is_empty()
	assert_int(sim.front_of(1)).is_equal(1)

func test_blocked_is_declared_only_when_nothing_is_out_or_queued() -> void:
	var sim := LevelSim.new(_skip_def())
	sim.act(0)
	sim.act(1)
	assert_str(sim.status()).is_equal(LevelSim.PLAYING)
	assert_bool(sim.is_blocked()).is_false()
	sim.run_to_rest()
	assert_str(sim.status()).is_equal(LevelSim.LOST)
	assert_bool(sim.is_blocked()).is_true()
	assert_str(sim.loss_colour()).is_equal("red")

func test_state_round_trip_keeps_lane_fronts() -> void:
	var sim := LevelSim.new(_lane_def())
	var saved := sim.duplicate_state()
	sim.act(0)
	sim.run_to_rest()
	sim.restore(saved)
	assert_int(sim.front_of(0)).is_equal(0)
	assert_array(sim.snapshot()["fronts"]).is_equal([0, 2])
