extends GdUnitTestSuite
## Mud (T5): axis-aligned rects that slow the sheep whose centre is inside (velocity halved per step).
## Mud is never solid and never blocks sight: sheep and dogs pass through it (unlike hedges).

const FIELD := Rect2(0, 0, 720, 1280)
const NO_THREATS: Array[Vector2] = []

# ---- Flock: pure geometry ----

func test_mud_slow_is_true_only_strictly_inside_a_rect() -> void:
	var muds: Array[Rect2] = [Rect2(100, 100, 80, 60), Rect2(300, 300, 80, 60)]
	assert_bool(Flock.mud_slow(Vector2(140, 130), muds)).is_true()    # inside the first
	assert_bool(Flock.mud_slow(Vector2(340, 330), muds)).is_true()    # inside the second
	assert_bool(Flock.mud_slow(Vector2(140, 130), [] as Array[Rect2])).is_false()   # no rects
	assert_bool(Flock.mud_slow(Vector2(99, 130), muds)).is_false()    # left of the first
	assert_bool(Flock.mud_slow(Vector2(181, 130), muds)).is_false()   # right of the first (end.x = 180)
	assert_bool(Flock.mud_slow(Vector2(100, 130), muds)).is_false()   # on the left edge
	assert_bool(Flock.mud_slow(Vector2(180, 130), muds)).is_false()   # on the right edge
	assert_bool(Flock.mud_slow(Vector2(140, 100), muds)).is_false()   # on the top edge
	assert_bool(Flock.mud_slow(Vector2(140, 160), muds)).is_false()   # on the bottom edge
	assert_bool(Flock.mud_slow(Vector2(240, 230), muds)).is_false()   # between the two rects

# ---- Flock: a sheep driven across mud ----

const BAND := Rect2(160, 200, 400, 420)   # the band the fleeing sheep is driven across (y 200..620)
const START := Vector2(360, 640)          # below the band
const CHASE := Vector2(360, 700)          # threat below: the sheep flees upward, across the band

func _chased_flock(mud: Array[Rect2] = []) -> Flock:
	var no_hedges: Array[Rect2] = []
	var f := Flock.new(FIELD, 3, no_hedges, mud)
	f.add_sheep(0, "red", START)
	return f

func test_a_sheep_driven_across_mud_ends_closer_to_its_start_than_the_same_run_without_mud() -> void:
	# Halving the velocity inside the mud cannot make the muddy run travel farther than the same seeded
	# run without mud: the deterministic consequence is that the muddy sheep ends up closer to its start.
	var th: Array[Vector2] = [CHASE]
	var band: Array[Rect2] = [BAND]
	var clean := _chased_flock()
	var muddy := _chased_flock(band)
	var entered := false
	for _i in 500:
		clean.step(th)
		muddy.step(th)
		if Flock.mud_slow(muddy.sheep[0].position, band):
			entered = true
	var clean_pos: Vector2 = clean.sheep[0].position
	var muddy_pos: Vector2 = muddy.sheep[0].position
	assert_that(clean_pos).is_not_equal(muddy_pos)                  # the mud changed the run
	assert_float(muddy_pos.distance_to(START)).is_less(clean_pos.distance_to(START))
	assert_bool(entered).is_true()                                   # it did enter the mud...
	assert_bool(Flock.mud_slow(muddy_pos, band)).is_true()           # ...and was never pushed out of it (mud is not solid)

func test_a_sheep_that_never_enters_mud_is_unaffected() -> void:
	var far: Array[Rect2] = [Rect2(0, 0, 100, 100)]   # far corner; the sheep wanders near START
	var a := _chased_flock()
	var b := _chased_flock(far)
	for _i in 600:
		a.step(NO_THREATS)
		b.step(NO_THREATS)
	assert_that(a.sheep[0].position).is_equal(b.sheep[0].position)
	assert_that(a.sheep[0].velocity).is_equal(b.sheep[0].velocity)

# ---- LevelSim: mud on a sight line and on a drive ----

const SIGHT_FIELD := Rect2(0, 0, 400, 600)
const SIGHT_SHEEP := Vector2(300, 350)
const SIGHT_GATE := Vector2(300, 600)
const SIGHT_PEN := Vector2(150, 140)
const BETWEEN := Rect2(270, 400, 60, 30)   # the rect between the red gate and the red sheep

# One red dog behind `rect` (mud or hedge), plus a blue lane whose dog sees its sheep: the red dog is
# then checked on a PLAYING level, so a hidden red sheep reads as "no_target", not as a blocked loss.
func _sight_sim(rect: Rect2, as_mud: bool) -> LevelSim:
	var def := {"field": SIGHT_FIELD, "seed": 1,
		"sheep": [{"id": 1, "colour": "red", "pos": SIGHT_SHEEP},
			{"id": 2, "colour": "blue", "pos": Vector2(100, 300)}],
		"dogs": [Dog.new("red", 1, SIGHT_GATE, 0), Dog.new("blue", 1, Vector2(100, 550), 1)],
		"pens": [Pen.new("red", 3, SIGHT_PEN), Pen.new("blue", 3, Vector2(50, 140))]}
	if as_mud:
		def["mud"] = [rect]
	else:
		def["hedges"] = [rect]
	return LevelSim.new(def)

func test_mud_does_not_block_sight_where_a_hedge_would() -> void:
	var muddy := _sight_sim(BETWEEN, true)
	assert_array(muddy.preview(0)).contains_exactly([1])   # the dog sees the sheep across the mud
	assert_bool(muddy.act(0)["accepted"]).is_true()
	assert_array(muddy.blockers()).is_empty()              # mud is not a blocker
	var hedgey := _sight_sim(BETWEEN, false)
	assert_array(hedgey.preview(0)).is_empty()             # the same rect as a hedge hides the sheep
	assert_str(hedgey.act(0)["reason"]).is_equal("no_target")
	assert_bool(hedgey.act(0)["accepted"]).is_false()

const WALK_FIELD := Rect2(0, 0, 400, 600)
const WALK_GATE := Vector2(100, 600)
const WALK_SHEEP := Vector2(300, 300)
const WALK_PEN := Vector2(400, 300)
const WALK_MUD := Rect2(150, 380, 150, 120)   # across the dog's walk from its gate to its drive point

func test_a_driving_dog_walks_through_mud_and_still_pens_the_sheep() -> void:
	var sim := LevelSim.new({"field": WALK_FIELD, "seed": 1, "mud": [WALK_MUD],
		"sheep": [{"id": 1, "colour": "red", "pos": WALK_SHEEP}],
		"dogs": [Dog.new("red", 1, WALK_GATE, 0)],
		"pens": [Pen.new("red", 3, WALK_PEN)]})
	assert_bool(sim.act(0)["accepted"]).is_true()   # it sees the sheep across the mud
	var through := false
	var n := 0
	while sim.snapshot()["active"] >= 0 and n < LevelSim.DRIVE_MAX_STEPS + LevelSim.LEAVE_MAX_STEPS + 2:
		sim.tick()
		n += 1
		if WALK_MUD.has_point(sim.snapshot()["dog_pos"] as Vector2):
			through = true
	assert_bool(through).is_true()                                 # the dog walked through the mud...
	assert_str(sim.status()).is_equal(LevelSim.WON)                # ...and still pens the sheep
	assert_int(n).is_less_equal(LevelSim.DRIVE_MAX_STEPS + LevelSim.LEAVE_MAX_STEPS + 1)

# ---- LevelSim: determinism, restore and the LevelDef round trip ----

const DRIVE_MUD := Rect2(330, 200, 60, 40)   # on the drive of the sheep from (360,300) up to its pen (360,140)

func _drive_sim() -> LevelSim:
	return LevelSim.new({"field": FIELD, "seed": 1, "mud": [DRIVE_MUD],
		"sheep": [{"id": 1, "colour": "red", "pos": Vector2(360, 300)}],
		"dogs": [Dog.new("red", 1, Vector2(360, 900), 0)],
		"pens": [Pen.new("red", 3, Vector2(360, 140))]})

func test_snapshot_determinism_holds_with_mud() -> void:
	var a := _drive_sim()
	var b := _drive_sim()
	assert_that(a.snapshot()).is_equal(b.snapshot())          # fresh: identical
	assert_bool(a.act(0)["accepted"]).is_true()
	assert_bool(b.act(0)["accepted"]).is_true()
	for _i in 30:
		a.tick()
		b.tick()
	assert_that(a.snapshot()).is_equal(b.snapshot())          # mid-outing: identical with mud present
	a.run_to_rest()
	b.run_to_rest()
	assert_that(a.snapshot()).is_equal(b.snapshot())          # end of outing: identical

func test_mud_survives_restore_and_keeps_slowing_sheep() -> void:
	var sim := _drive_sim()
	sim.act(0)
	for _i in 30:
		sim.tick()
	var mid := sim.snapshot()
	var state := sim.duplicate_state()
	for _i in 30:
		sim.tick()
	sim.restore(state)
	assert_array(sim.flock.mud).contains_exactly([DRIVE_MUD])   # mud survived the flock rebuild
	assert_that(sim.snapshot()).is_equal(mid)                   # restore puts the state back exactly
	# The restored sim keeps playing exactly like an uninterrupted run: if the mud were lost by the
	# rebuild, the restored sheep would move unslowed and diverge from the fresh run.
	var fresh := _drive_sim()
	fresh.act(0)
	for _i in 60:
		fresh.tick()
	for _i in 30:
		sim.tick()
	assert_that(sim.snapshot()).is_equal(fresh.snapshot())

func test_mud_round_trips_from_level_def_into_the_sim() -> void:
	var d := LevelDef.new()
	d.field = FIELD
	d.seed = 1
	assert_array(d.mud).is_empty()                              # none by default
	assert_that(d.to_sim_def().has("mud")).is_true()
	assert_array(d.to_sim_def()["mud"]).is_empty()
	var muds: Array[Rect2] = [Rect2(10, 20, 30, 40), Rect2(50, 60, 70, 80)]
	d.mud = muds
	var sim := LevelSim.new(d.to_sim_def())
	assert_array(sim.flock.mud).contains_exactly([Rect2(10, 20, 30, 40), Rect2(50, 60, 70, 80)])