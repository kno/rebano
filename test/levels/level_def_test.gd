extends GdUnitTestSuite

const LEVEL_01 := "res://levels/level_01.tres"
# Coordenadas del sim (la pantalla es 720x1558 y el campo se dibuja +FieldView.OFFSET más abajo): banner arriba, banca abajo (desde 1100); el campo debe dejar margen para vallas y sprites.
const SAFE := Rect2(60, 110, 600, 980)

func _def() -> LevelDef:
	var d := LevelDef.new()
	d.title = "Prueba"
	d.field = Rect2(70, 130, 580, 940)
	d.seed = 7
	d.sheep = [
		{"id": 0, "colour": "coral", "pos": Vector2(200, 400)},
		{"id": 1, "colour": "sky", "pos": Vector2(500, 600)},
	] as Array[Dictionary]
	d.pens = [
		{"colour": "coral", "capacity": 2, "position": Vector2(70, 600)},
		{"colour": "sky", "capacity": 3, "position": Vector2(650, 600)},
	] as Array[Dictionary]
	d.dogs = [
		{"colour": "sky", "lane": 1, "gate": Vector2(200, 1070)},
		{"colour": "coral", "lane": 0, "gate": Vector2(500, 1070)},
	] as Array[Dictionary]
	return d

func test_to_sim_def_round_trips_into_level_sim() -> void:
	var d := _def()
	var sim := LevelSim.new(d.to_sim_def())
	assert_that(sim.flock.field).is_equal(d.field)
	assert_int(sim.flock.sheep.size()).is_equal(2)
	for i in 2:
		assert_int(sim.flock.sheep[i].id).is_equal(d.sheep[i]["id"])
		assert_str(sim.flock.sheep[i].colour).is_equal(d.sheep[i]["colour"])
		assert_that(sim.flock.sheep[i].position).is_equal(d.sheep[i]["pos"])
	assert_int(sim.pens.size()).is_equal(2)
	for p in d.pens:
		assert_int(sim.pens[p["colour"]].capacity).is_equal(p["capacity"])
		assert_that(sim.pens[p["colour"]].position).is_equal(p["position"])
	assert_int(sim.bench.size()).is_equal(2)
	for i in 2:
		assert_str(sim.bench[i].colour).is_equal(d.dogs[i]["colour"])
		assert_int(sim.bench[i].capacity).is_equal(1)
		assert_int(sim.bench[i].lane).is_equal(d.dogs[i]["lane"])
		assert_that(sim.bench[i].gate).is_equal(d.dogs[i]["gate"])

func test_to_sim_def_uses_the_def_seed() -> void:
	var a := LevelSim.new(_def().to_sim_def())
	var b := LevelSim.new(_def().to_sim_def())
	a.act(0)
	b.act(0)
	a.run_to_rest()
	b.run_to_rest()
	assert_that(a.snapshot()).is_equal(b.snapshot())

func test_level_01_loads_and_is_inside_the_safe_area() -> void:
	var d := load(LEVEL_01) as LevelDef
	assert_object(d).is_not_null()
	assert_str(d.title).is_not_empty()
	assert_bool(SAFE.encloses(d.field)).is_true()
	for s in d.sheep:
		assert_bool(d.field.has_point(s["pos"])).is_true()
	for p in d.pens:
		assert_bool(SAFE.has_point(p["position"])).is_true()
	for g in d.dogs:
		assert_bool(SAFE.grow(1.0).has_point(g["gate"])).is_true()

func test_level_01_is_playable_with_a_scripted_release_order() -> void:
	var d := load(LEVEL_01) as LevelDef
	var sim := LevelSim.new(d.to_sim_def())
	var released := 0
	for lane in sim.lanes().size():
		var f := sim.front_of(lane)
		if f >= 0 and sim.status() == LevelSim.PLAYING:
			assert_bool(sim.act(f)["accepted"]).is_true()
			released += 1
	var events := sim.run_to_rest()
	assert_int(released).is_greater(0)
	assert_int(events.filter(func(e): return e["type"] == "dog_left").size()).is_greater(0)

func test_dog_lane_round_trips_and_defaults_to_zero() -> void:
	var d := _def()
	assert_array(LevelSim.new(d.to_sim_def()).lanes()).is_equal([[1], [0]])
	d.dogs[0].erase("lane")
	assert_int(LevelSim.new(d.to_sim_def()).bench[0].lane).is_equal(0)

func test_hedges_round_trip_into_the_sim_and_default_to_none() -> void:
	var d := _def()
	assert_array(d.hedges).is_empty()
	assert_array(d.to_sim_def()["hedges"]).is_empty()
	d.hedges = [Rect2(200, 500, 80, 30), Rect2(300, 700, 40, 90)] as Array[Rect2]
	var sim := LevelSim.new(d.to_sim_def())
	assert_array(d.to_sim_def()["hedges"]).contains_exactly([Rect2(200, 500, 80, 30), Rect2(300, 700, 40, 90)])
	assert_array(sim.flock.hedges).contains_exactly([Rect2(200, 500, 80, 30), Rect2(300, 700, 40, 90)])
