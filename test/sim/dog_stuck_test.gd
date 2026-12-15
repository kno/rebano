extends GdUnitTestSuite
## Bug L12: the dog got stuck against a hedge (found by tools/find_stuck_dogs.gd on levels 3-10).

const FIELD := Rect2(70, 130, 580, 940)
const HEDGE := Rect2(130, 730, 240, 24)

func _def(hedges: Array, sheep_pos: Vector2) -> Dictionary:
	return {"field": FIELD, "seed": 1, "sheep": [{"id": 1, "colour": "red", "pos": sheep_pos}],
		"pens": [Pen.new("red", 3, Vector2(370, 130))], "dogs": [Dog.new("red", 1, Vector2(500, 1070))], "hedges": hedges}

# Dog released, then put on the hedge's far (left) end; the sheep sits above the hedge's right end and the drive point
# (away from the pen, which is straight above) is below that end. The dog must walk around the hedge instead of hugging its left corner.
func _round_the_hedge(hedges: Array) -> Dictionary:
	var sim := LevelSim.new(_def(hedges, Vector2(371, 700)))
	sim.act(0)
	var st := sim.duplicate_state()
	st["dog_pos"] = Vector2(130, 724)
	sim.restore(st)
	var max_x := 130.0
	for _t in 60:
		sim.tick()
		var p: Vector2 = sim.snapshot()["dog_pos"]
		max_x = maxf(max_x, p.x)
	return {"max_x": max_x, "sim": sim}

func test_dog_at_a_hedge_end_walks_past_it_toward_a_target_behind() -> void:
	var r := _round_the_hedge([HEDGE])
	assert_float(r["max_x"]).is_greater(300.0)   # it left the corner and travelled along the hedge

func test_dog_in_the_open_reaches_the_same_place_so_the_check_is_meaningful() -> void:
	var r := _round_the_hedge([])
	assert_float(r["max_x"]).is_greater(300.0)
