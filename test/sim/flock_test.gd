extends GdUnitTestSuite

const FIELD := Rect2(0, 0, 720, 1280)
const NO_THREATS: Array[Vector2] = []

# Initial layout comes from its own RNG so tests never touch the global one.
func _make(seed_value: int, count: int, layout_seed := 1, area := FIELD) -> Flock:
	var f := Flock.new(FIELD, seed_value)
	var r := RandomNumberGenerator.new()
	r.seed = layout_seed
	for i in count:
		f.add_sheep(i, "red" if i % 2 == 0 else "blue",
			Vector2(r.randf_range(area.position.x, area.end.x), r.randf_range(area.position.y, area.end.y)))
	return f

func _positions(f: Flock) -> PackedVector2Array:
	var out := PackedVector2Array()
	for s in f.sheep:
		out.append(s.position)
	return out

func _run(f: Flock, steps: int, threats: Array[Vector2] = NO_THREATS) -> void:
	for _i in steps:
		f.step(threats)

func test_same_seed_is_bit_identical() -> void:
	var a := _make(7, 60)
	var b := _make(7, 60)
	var th: Array[Vector2] = [Vector2(300, 600)]
	for i in 600:
		var t: Array[Vector2] = th if i % 100 < 50 else NO_THREATS
		a.step(t)
		b.step(t)
	assert_that(_positions(a)).is_equal(_positions(b))

func test_different_seed_differs() -> void:
	var a := _make(7, 60)
	var b := _make(8, 60)
	_run(a, 600)
	_run(b, 600)
	assert_that(_positions(a)).is_not_equal(_positions(b))

func test_flee_moves_sheep_away_from_close_threat() -> void:
	var f := Flock.new(FIELD, 3)
	f.add_sheep(0, "red", Vector2(360, 640))
	var threat: Array[Vector2] = [Vector2(361, 640)]
	_run(f, 30, threat)
	assert_float(f.sheep[0].position.distance_to(threat[0])).is_greater(40.0)

func test_threat_outside_fear_radius_has_no_effect() -> void:
	var a := Flock.new(FIELD, 3)
	var b := Flock.new(FIELD, 3)
	a.add_sheep(0, "red", Vector2(360, 640))
	b.add_sheep(0, "red", Vector2(360, 640))
	var far: Array[Vector2] = [Vector2(360 + Flock.FEAR_RADIUS + 1.0, 640)]
	for _i in 120:
		a.step(far)
		b.step(NO_THREATS)
	assert_that(a.sheep[0].position).is_equal(b.sheep[0].position)

func test_separation_after_settling() -> void:
	var f := _make(5, 40, 2, Rect2(300, 500, 120, 120))
	_run(f, 600)
	var closest := INF
	for i in f.sheep.size():
		for j in range(i + 1, f.sheep.size()):
			closest = minf(closest, f.sheep[i].position.distance_to(f.sheep[j].position))
	assert_float(closest).is_greater_equal(Flock.MIN_DISTANCE - 0.01)

func test_sheep_stay_in_field_under_wall_push() -> void:
	var f := _make(9, 80, 4, Rect2(0, 0, 200, 300))
	var th: Array[Vector2] = [Vector2(200, 200)]
	var th2: Array[Vector2] = [Vector2(715, 1275)]
	for i in 1000:
		f.step(th if i < 500 else th2)
		for s in f.sheep:
			assert_bool(FIELD.has_point(s.position) or s.position.x == FIELD.end.x or s.position.y == FIELD.end.y).is_true()

func test_speed_cap() -> void:
	var f := _make(2, 60, 6, Rect2(250, 500, 200, 200))
	var th: Array[Vector2] = [Vector2(350, 600)]
	for _i in 300:
		f.step(th)
		for s in f.sheep:
			assert_float(s.velocity.length()).is_less_equal(Flock.MAX_SPEED + 0.001)

func test_perf_smoke_200_sheep_600_steps() -> void:
	var f := _make(1, 200)
	var th: Array[Vector2] = [Vector2(360, 640)]
	var t0 := Time.get_ticks_msec()
	_run(f, 600, th)
	var ms := Time.get_ticks_msec() - t0
	print("perf: 200 sheep x 600 steps = %d ms" % ms)
	assert_int(ms).is_less(20000)
