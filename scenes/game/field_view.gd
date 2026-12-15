class_name FieldView
extends Node2D
## Draws the field: background, fenced pens, sheep, the active dog with its dotted arrow, and preview rings.
## Reads the sim, never changes it.

const FLASH_TIME := 0.7

var sim: LevelSim
var snap: Dictionary = {}               # LevelSim.snapshot(), set by Game
var bg_seed := 0                        # per-level variation (ground tone + scenery)
var preview_ids: Array[int] = []
var _t := 0.0
var _headings := {}                     # sheep id -> visual angle
var _dog_dir := 1.0                     # 1 faces right, -1 left
var _last_dog := Vector2.ZERO
var _flash := {}                        # colour -> seconds left of the counter flash
var _last_penned := {}
var _scenery: Array = []                # deterministic tufts/flowers drawn under everything
var _puffs: Array = []                  # wool puffs when a sheep enters its pen

func reset(p_sim: LevelSim) -> void:
	sim = p_sim
	snap = {}
	preview_ids = [] as Array[int]
	_headings.clear()
	_flash.clear()
	_last_penned.clear()
	_puffs.clear()
	_make_scenery()

func _process(delta: float) -> void:
	_t += delta
	if snap.is_empty():
		return
	for c in snap["penned"]:
		if _last_penned.has(c) and snap["penned"][c] > _last_penned[c]:
			_flash[c] = FLASH_TIME
			_spawn_puffs(c)
		_last_penned[c] = snap["penned"][c]
	for c in _flash.keys():
		_flash[c] -= delta
	for i in range(_puffs.size() - 1, -1, -1):
		_puffs[i]["t"] += delta * 2.2
		if _puffs[i]["t"] >= 1.0:
			_puffs.remove_at(i)
	queue_redraw()

func _draw() -> void:
	var ground: Color = Palette.GROUNDS[bg_seed % Palette.GROUNDS.size()]
	draw_rect(Rect2(0, 0, 720, 1280), ground)
	draw_rect(Rect2(0, 1100, 720, 180), ground.darkened(0.12))
	_draw_scenery()
	if sim == null or snap.is_empty():
		return
	var font := ThemeDB.fallback_font
	for colour in sim.pens:
		_draw_pen(colour, sim.pens[colour], font)
	for h in sim.flock.hedges:
		_draw_hedge(h)
	_draw_sheep()
	_draw_active_dog()
	_draw_puffs()
	for id in preview_ids:
		for s in sim.flock.sheep:
			if s.id == id:
				draw_arc(s.position, 24.0, 0.0, TAU, 24, Color.WHITE, 4.0)
				draw_arc(s.position, 24.0, 0.0, TAU, 24, Color(0, 0, 0, 0.5), 1.5)

func _draw_active_dog() -> void:
	var active: int = snap["active"]
	if active < 0:
		return
	var dp: Vector2 = snap["dog_pos"]
	var ccol: Color = Palette.COLOURS[sim.bench[active].colour]
	var pen_pos: Vector2 = sim.pens[sim.bench[active].colour].position
	var to_pen := pen_pos - dp
	if absf(to_pen.x) > 1.0 and snap["phase"] == LevelSim.Phase.DRIVE:
		_dog_dir = 1.0 if to_pen.x > 0.0 else -1.0
	elif absf(dp.x - _last_dog.x) > 0.1:
		_dog_dir = 1.0 if dp.x > _last_dog.x else -1.0
	_last_dog = dp
	if snap["phase"] == LevelSim.Phase.DRIVE:
		var dir := to_pen.normalized()
		var end := pen_pos - dir * 40.0
		if (end - dp).length() > 60.0:
			draw_dashed_line(dp + dir * 36.0, end, ccol.darkened(0.25), 5.0, 14.0)
			draw_colored_polygon(PackedVector2Array([end + dir * 22.0, end + dir.orthogonal() * 12.0, end - dir.orthogonal() * 12.0]), ccol.darkened(0.25))
	draw_arc(dp, Flock.FEAR_RADIUS, 0.0, TAU, 64, Color(0, 0, 0, 0.18), 2.0)
	var gait := _t * 16.0 if snap["phase"] == LevelSim.Phase.DRIVE else 0.0
	DogArt.draw(self, dp, _dog_dir, 1.3, ccol, false, gait)

# Deterministic scenery: grass tufts and small flowers scattered over the pasture (render only).
func _make_scenery() -> void:
	_scenery.clear()
	var rng := RandomNumberGenerator.new()
	rng.seed = 1000 + bg_seed * 7919
	for i in 30:
		_scenery.append({
			"p": Vector2(rng.randf_range(60, 660), rng.randf_range(150, 1060)),
			"k": rng.randi_range(0, 2),
			"r": rng.randf(),
		})

func _draw_scenery() -> void:
	for s in _scenery:
		var p: Vector2 = s["p"]
		match int(s["k"]):
			0:  # grass tuft
				var g := Palette.GRASS.darkened(0.12)
				draw_line(p, p + Vector2(-4, -9), g, 2.5)
				draw_line(p, p + Vector2(0, -11), g, 2.5)
				draw_line(p, p + Vector2(4, -9), g, 2.5)
			1:  # pink flower
				for a in 5:
					var d := Vector2.from_angle(a * TAU / 5.0 + s["r"] * TAU)
					draw_circle(p + d * 3.4, 2.6, Palette.FLOWER_PINK)
				draw_circle(p, 2.2, Palette.FLOWER_YELLOW)
			2:  # white flower
				for a in 5:
					var d := Vector2.from_angle(a * TAU / 5.0 + s["r"] * TAU)
					draw_circle(p + d * 3.0, 2.2, Palette.FLOWER_WHITE)
				draw_circle(p, 1.8, Palette.FLOWER_YELLOW)

# Wool puffs that expand and fade when a sheep is penned (render only).
func _spawn_puffs(colour: String) -> void:
	if sim == null or not sim.pens.has(colour):
		return
	var rng := RandomNumberGenerator.new()
	rng.seed = int(Time.get_ticks_msec()) ^ colour.hash()
	var base: Vector2 = sim.pens[colour].position
	for i in 7:
		_puffs.append({
			"p": base + Vector2(rng.randf_range(-26, 26), rng.randf_range(-20, 20)),
			"t": 0.0,
		})

func _draw_puffs() -> void:
	for pf in _puffs:
		var t: float = pf["t"]
		draw_circle(pf["p"], 5.0 + t * 13.0, Color(1, 1, 1, 0.75 * (1.0 - t)))

# Sheep seen from above: +x is the heading. Wool = tinted cloud of circles, dark head and ears, 4 legs.
func _draw_sheep() -> void:
	for s in sim.flock.sheep:
		var moving: bool = s.velocity.length() > 4.0
		var h: float = _headings.get(s.id, 0.0)
		if moving:
			h = lerp_angle(h, s.velocity.angle(), 0.2)
		_headings[s.id] = h
		var col: Color = Palette.COLOURS[s.colour].lerp(Color.WHITE, 0.25)
		var bob := sin(_t * 16.0 + s.id) * 2.0 if moving else 0.0
		SheepArt.draw(self, s.position, h, col, bob)

# Dark-green hedge: a row of overlapping round bushes along the rectangle (outline, body, highlight).
func _draw_hedge(h: Rect2) -> void:
	var r := minf(minf(h.size.x, h.size.y) * 0.5, 22.0)
	var along_x := h.size.x >= h.size.y
	var length := h.size.x if along_x else h.size.y
	var n := maxi(2, int(length / (r * 1.1)))
	var shades := [Color(0.11, 0.33, 0.14), Color(0.15, 0.42, 0.18), Color(0.2, 0.5, 0.22)]
	draw_rect(h.grow(-r * 0.4), shades[0])
	for pass_i in 3:
		for k in n:
			var f := (float(k) + 0.5) / n
			var c := Vector2(h.position.x + r + (h.size.x - 2.0 * r) * f, h.get_center().y) if along_x \
				else Vector2(h.get_center().x, h.position.y + r + (h.size.y - 2.0 * r) * f)
			var wob := 1.0 + 0.12 * sin(float(k) * 2.3)
			var rr := r * wob
			if pass_i == 0:
				draw_circle(c, rr + 2.5, Palette.OUTLINE)
			elif pass_i == 1:
				draw_circle(c, rr, shades[1])
			else:
				draw_circle(c + Vector2(-rr * 0.25, -rr * 0.3), rr * 0.5, shades[2])

func _draw_fence(a: Vector2, b: Vector2, col: Color) -> void:
	var wood := col.darkened(0.45)
	for off in [-5.0, 5.0]:
		var n: Vector2 = (b - a).orthogonal().normalized() * off
		draw_line(a + n, b + n, wood, 4.0)
	var steps := maxi(1, int((b - a).length() / 28.0))
	for k in steps + 1:
		var q := a.lerp(b, float(k) / steps)
		draw_circle(q, 6.5, Palette.OUTLINE)
		draw_circle(q, 5.0, col.darkened(0.15))

func _draw_pen(colour: String, p: Pen, font: Font) -> void:
	var col: Color = Palette.COLOURS[colour]
	var inward := sim.flock.field.get_center() - p.position
	inward = Vector2(signf(inward.x), 0.0) if absf(inward.x) > absf(inward.y) else Vector2(0.0, signf(inward.y))
	var side := inward.orthogonal()
	var w := 70.0
	var back := p.position + inward * 4.0
	var front := p.position + inward * 60.0
	var c0 := back + side * w
	var c1 := back - side * w
	var c2 := front - side * w
	var c3 := front + side * w
	draw_colored_polygon(PackedVector2Array([c0, c1, c2, c3]), Color(col.r, col.g, col.b, 0.5))
	_draw_fence(c0, c1, col)
	_draw_fence(c0, c3, col)
	_draw_fence(c1, c2, col)
	var gap := 30.0
	_draw_fence(c3, front + side * gap, col)
	_draw_fence(c2, front - side * gap, col)
	var hinge := front + side * gap
	var leaf := hinge + (side * 0.5 + inward * 0.85).normalized() * 34.0
	draw_line(hinge, leaf, Palette.OUTLINE, 9.0)
	draw_line(hinge, leaf, col.darkened(0.15), 6.0)
	var centre := back + inward * 40.0
	var fl: float = maxf(_flash.get(colour, 0.0), 0.0)
	var cnt := "%d/%d" % [snap["penned"][colour], p.capacity]
	var sc := 1.0 + fl * 0.5
	if fl > 0.0:
		draw_circle(centre, 36.0 + fl * 20.0, Color(1, 1, 0.5, 0.55 * fl / FLASH_TIME))
	draw_set_transform(centre + Vector2(-20, 0), 0.0, Vector2(sc, sc) * 0.9)
	draw_circle(Vector2(0, 0), 10.0, col.darkened(0.4))
	draw_circle(Vector2(0, 0), 8.5, col.lerp(Color.WHITE, 0.3))
	draw_circle(Vector2(-6, 2), 6.0, col.lerp(Color.WHITE, 0.3))
	draw_circle(Vector2(8, -3), 4.5, Palette.OUTLINE)
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
	draw_string(font, centre + Vector2(-2, 9) * sc, cnt, HORIZONTAL_ALIGNMENT_LEFT, -1, int(24 * sc), Palette.INK if fl <= 0.0 else Color(0.5, 0.1, 0.0))
