extends GdUnitTestSuite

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

# True if `p` falls in any shadow polygon.
func _in_shadow(polys: Array[PackedVector2Array], p: Vector2) -> bool:
	for poly in polys:
		if Geometry2D.is_point_in_polygon(p, poly):
			return true
	return false

func _in_hedge(hedges: Array[Rect2], p: Vector2) -> bool:
	for h in hedges:
		if h.has_point(p):
			return true
	return false

func _hidden(gate: Vector2, hedges: Array[Rect2], p: Vector2) -> bool:
	return Flock.segment_blocked(gate, p, hedges) or _in_hedge(hedges, p)

func test_shadow_agrees_with_the_sim_sight_rule_at_several_positions() -> void:
	var polys := FieldView.shadow_polygons(GATE, _hedges(), FIELD)
	for p in [Vector2(360, 900), Vector2(150, 900), Vector2(360, 600), Vector2(500, 950), Vector2(250, 1000), Vector2(600, 300)]:
		var sim := _sim([Dog.new("red", 1, GATE, 0)], [_sheep(1, p)])
		assert_bool(_in_shadow(polys, p)).is_equal(sim.preview(0).is_empty())

func test_sheep_behind_the_hedge_is_shadowed_and_one_beside_it_is_not() -> void:
	var polys := FieldView.shadow_polygons(GATE, _hedges(), FIELD)
	assert_bool(_in_shadow(polys, Vector2(360, 900))).is_true()    # hidden behind the hedge
	assert_bool(_in_shadow(polys, Vector2(150, 900))).is_false()   # clear line
	assert_bool(_in_shadow(polys, Vector2(360, 995))).is_true()    # the hedge itself
	assert_bool(_in_shadow(polys, Vector2(360, 1040))).is_false()  # between the gate and the hedge

func test_no_hedges_means_no_shadow() -> void:
	assert_array(FieldView.shadow_polygons(GATE, [] as Array[Rect2], FIELD)).is_empty()

func test_hedge_outside_the_field_casts_no_shadow() -> void:
	assert_array(FieldView.shadow_polygons(GATE, [Rect2(800, 500, 60, 30)] as Array[Rect2], FIELD)).is_empty()

func test_gate_aligned_with_a_hedge_side_does_not_break() -> void:
	# the gate lies on the line of the hedge's top side: degenerate shadow, the hedge itself is still shaded
	var hedges: Array[Rect2] = [Rect2(300, 1070 - 30, 120, 30)]
	var polys := FieldView.shadow_polygons(Vector2(200, 1040), hedges, FIELD)
	assert_bool(_in_shadow(polys, Vector2(360, 1055))).is_true()
	var inside := FieldView.shadow_polygons(Vector2(360, 995), _hedges(), FIELD)   # gate inside the hedge
	assert_bool(_in_shadow(inside, Vector2(360, 995))).is_true()

func test_overlapping_shadows_are_merged_without_overlap() -> void:
	var hedges: Array[Rect2] = [Rect2(300, 900, 100, 30), Rect2(340, 880, 100, 30), Rect2(150, 700, 60, 30)]
	var polys := FieldView.shadow_polygons(GATE, hedges, FIELD)
	assert_int(polys.size()).is_less_equal(2)
	for y in range(FIELD.position.y, FIELD.end.y, 7):
		for x in range(FIELD.position.x, FIELD.end.x, 7):
			var n := 0
			for poly in polys:
				if Geometry2D.is_point_in_polygon(Vector2(x, y), poly):
					n += 1
			assert_int(n).is_less_equal(1)

func test_shadow_matches_the_sim_on_levels_2_5_6_7_10() -> void:
	var step := 9.0
	var eps := 1.5
	var offsets := [Vector2(eps, 0), Vector2(-eps, 0), Vector2(0, eps), Vector2(0, -eps)]
	for n in [2, 5, 6, 7, 10]:
		var d := load("res://levels/level_%02d.tres" % n) as LevelDef
		var hedges: Array[Rect2] = d.hedges
		var gates := {}
		for dog in d.dogs:
			gates[dog["gate"]] = true
		var tested := 0
		for gate in gates.keys().slice(0, 4):
			var polys := FieldView.shadow_polygons(gate, hedges, d.field)
			for y in range(d.field.position.y + 2, d.field.end.y - 2, step):
				for x in range(d.field.position.x + 2, d.field.end.x - 2, step):
					var p := Vector2(x, y)
					var want := _hidden(gate, hedges, p)
					var stable := true
					for o in offsets:
						stable = stable and _hidden(gate, hedges, p + o) == want
					if not stable:
						continue   # within eps of a border: the exact edge may fall either side
					tested += 1
					if _in_shadow(polys, p) != want:
						fail("level %d gate %s point %s: shadow=%s sim hidden=%s" % [n, gate, p, _in_shadow(polys, p), want])
						return
		assert_int(tested).is_greater(1000)

func test_sheep_visibility_matches_preview() -> void:
	var sim := _sim([Dog.new("red", 1, GATE, 0), Dog.new("red", 1, GATE, 1)], [_sheep(1, Vector2(360, 900)), _sheep(2, Vector2(150, 900))])
	var v := _view(sim)
	assert_bool(v.sheep_visible(0, 1)).is_false()
	assert_bool(v.sheep_visible(0, 2)).is_true()
	assert_array(sim.preview(0)).is_equal([2])
