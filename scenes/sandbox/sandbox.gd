extends Node2D
## Visor greybox desechable de la sim de rebaño (no es T5). El render nunca decide: solo dibuja el estado de la sim.
## Modo "Arrastrar": Flock suelto con un perro libre. Modo "Nivel": LevelSim hardcodeado jugable.

const FIELD := Rect2(0, 0, 720, 1280)
const SEED := 1234
const SHEEP_COUNT := 60
const CLUSTERS := 4
const COLOURS := {
	"coral": Color("ff7f6e"),
	"sky": Color("6ec1ff"),
	"lime": Color("a6e34f"),
}
const BG := Color("a8d89a")

# Nivel
const LEVEL_FIELD := Rect2(0, 60, 720, 1040)
const BENCH_Y := 1190.0
const DOG_BOX := 64.0
const HOLD_TIME := 0.4

var flock: Flock
var dog_pos := Vector2.ZERO
var dog_active := false

var level_mode := true
var level: LevelSim
var press_dog := -1
var hold := 0.0
var preview_ids: Array[int] = []
var mode_btn: Button
var reset_btn: Button
var demo := false
var frame := 0
var t := 0.0
var tapped := false                       # el aviso de la banca se apaga tras el primer toque
var headings := {}                        # id de oveja -> ángulo visual (solo dibujo)
var dog_dir := 1.0                        # 1 = mira a la derecha, -1 = izquierda (solo dibujo)
var last_dog := Vector2.ZERO
var flash := {}                           # color -> segundos de destello del contador
var last_penned := {}

func _ready() -> void:
	Engine.physics_ticks_per_second = 60
	demo = "--demo" in OS.get_cmdline_user_args()
	var btn := Button.new()
	btn.text = "R"
	btn.position = Vector2(FIELD.size.x - 64, 70)
	btn.size = Vector2(48, 36)
	btn.focus_mode = Control.FOCUS_NONE
	btn.pressed.connect(_reset)
	add_child(btn)
	mode_btn = Button.new()
	mode_btn.position = Vector2(FIELD.size.x - 224, 70)
	mode_btn.size = Vector2(150, 36)
	mode_btn.focus_mode = Control.FOCUS_NONE
	mode_btn.pressed.connect(_toggle_mode)
	add_child(mode_btn)
	reset_btn = Button.new()
	reset_btn.text = "Reset"
	reset_btn.position = Vector2(300, 700)
	reset_btn.size = Vector2(120, 60)
	reset_btn.focus_mode = Control.FOCUS_NONE
	reset_btn.pressed.connect(_reset)
	reset_btn.visible = false
	add_child(reset_btn)
	_reset()

func _toggle_mode() -> void:
	level_mode = not level_mode
	_reset()

func _reset() -> void:
	press_dog = -1
	hold = 0.0
	preview_ids = [] as Array[int]
	dog_active = false
	headings.clear()
	flash.clear()
	last_penned.clear()
	reset_btn.visible = false
	mode_btn.text = "Modo: Nivel" if level_mode else "Modo: Arrastrar"
	if level_mode:
		_build_level()
	else:
		_build_free()
	queue_redraw()

func _build_free() -> void:
	flock = Flock.new(FIELD, SEED)
	# Disposición propia con RNG local sembrado, independiente del de la sim.
	var r := RandomNumberGenerator.new()
	r.seed = SEED
	var names := COLOURS.keys()
	var centers: Array[Vector2] = []
	for c in CLUSTERS:
		centers.append(Vector2(r.randf_range(140, 580), r.randf_range(200, 1100)))
	for i in SHEEP_COUNT:
		var c := centers[i % CLUSTERS]
		var p := c + Vector2(r.randf_range(-70, 70), r.randf_range(-70, 70))
		flock.add_sheep(i, names[r.randi() % names.size()], p)

# Definición del nivel (estática: la usa también tools/measure_pace.gd).
static func level_def() -> Dictionary:
	var r := RandomNumberGenerator.new()
	r.seed = SEED
	var names := COLOURS.keys()
	var sheep := []
	for i in 18:
		sheep.append({"id": i, "colour": names[i % 3], "pos": Vector2(r.randf_range(120, 600), r.randf_range(300, 900))})
	var pens: Array[Pen] = [
		Pen.new("coral", 6, Vector2(0, 580)),
		Pen.new("sky", 6, Vector2(720, 580)),
		Pen.new("lime", 6, Vector2(360, 60)),
	]
	var dogs: Array[Dog] = [
		Dog.new("coral", 3, Vector2(100, 1100)),
		Dog.new("sky", 6, Vector2(250, 1100)),
		Dog.new("lime", 3, Vector2(400, 1100)),
		Dog.new("coral", 3, Vector2(550, 1100)),
		Dog.new("lime", 3, Vector2(650, 1100)),
	]
	return {"field": LEVEL_FIELD, "seed": SEED, "sheep": sheep, "pens": pens, "dogs": dogs}

func _build_level() -> void:
	level = LevelSim.new(level_def())
	flock = level.flock

func _dog_at(p: Vector2) -> int:
	for i in level.bench.size():
		if Rect2(_bench_pos(i) - Vector2(DOG_BOX, DOG_BOX) / 2.0, Vector2(DOG_BOX, DOG_BOX)).has_point(p):
			return i
	return -1

func _bench_pos(i: int) -> Vector2:
	return Vector2(level.bench[i].gate.x, BENCH_Y)

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and event.keycode == KEY_R:
		_reset()
	elif event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		if level_mode:
			if event.pressed:
				press_dog = _dog_at(event.position)
				hold = 0.0
				if press_dog >= 0:
					tapped = true
			else:
				if press_dog >= 0 and hold < HOLD_TIME:
					level.act(press_dog)
				press_dog = -1
				preview_ids = [] as Array[int]
		else:
			dog_active = event.pressed
			dog_pos = event.position
	elif event is InputEventMouseMotion and dog_active and not level_mode:
		dog_pos = event.position

func _physics_process(delta: float) -> void:
	frame += 1
	t += delta
	if demo and level_mode:
		if frame == 20:
			tapped = true
			level.act(0)
		elif frame == 30:
			level.act(2)    # el perro 0 sigue fuera: se encola (1º)
		elif frame == 40:
			level.act(4)    # 2º en la cola
	if level_mode:
		if press_dog >= 0:
			hold += delta
			if hold >= HOLD_TIME:
				preview_ids = level.preview(press_dog)
		level.tick()
		for c in level._penned:
			if last_penned.has(c) and level._penned[c] > last_penned[c]:
				flash[c] = 0.7
			last_penned[c] = level._penned[c]
		for c in flash.keys():
			flash[c] -= delta
		reset_btn.visible = level.status() != LevelSim.PLAYING
	else:
		var threats: Array[Vector2] = []
		if dog_active:
			threats.append(dog_pos)
		flock.step(threats)
	queue_redraw()

const OUTLINE := Color(0.13, 0.1, 0.1)

func _xf(pos: Vector2, ang := 0.0, scl := Vector2.ONE) -> void:
	draw_set_transform(pos, ang, scl)

func _xf_off() -> void:
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

# Oveja vista desde arriba: +x es el rumbo. Lana = nube de círculos teñida, cabeza y orejas oscuras, 4 patas.
func _draw_sheep() -> void:
	for s in flock.sheep:
		var moving: bool = s.velocity.length() > 4.0
		var h: float = headings.get(s.id, 0.0)
		if moving:
			h = lerp_angle(h, s.velocity.angle(), 0.2)
		headings[s.id] = h
		var col: Color = COLOURS[s.colour].lerp(Color.WHITE, 0.25)
		var bob := sin(t * 16.0 + s.id) * 2.0 if moving else 0.0
		_xf(s.position, h)
		# patas (alternadas en diagonal)
		for k in 4:
			var lx := 6.0 if k < 2 else -6.0
			var ly := 9.0 if k % 2 == 0 else -9.0
			var off := bob if (k == 0 or k == 3) else -bob
			draw_circle(Vector2(lx + off, ly * 1.12), 3.6, OUTLINE)
		# cabeza y orejas
		draw_circle(Vector2(14.5, 0), 7.0, OUTLINE)
		draw_circle(Vector2(11.5, 7.5), 3.4, Color(0.3, 0.2, 0.2))
		draw_circle(Vector2(11.5, -7.5), 3.4, Color(0.3, 0.2, 0.2))
		draw_circle(Vector2(17.5, 2.6), 1.3, Color.WHITE)
		draw_circle(Vector2(17.5, -2.6), 1.3, Color.WHITE)
		# lana
		var puffs := [Vector2(-8, 0), Vector2(-3, 8), Vector2(-3, -8), Vector2(4, 8), Vector2(4, -8), Vector2(6, 0), Vector2(-9, 7), Vector2(-9, -7)]
		for pf in puffs:
			draw_circle(pf, 7.2, col.darkened(0.4))
		draw_circle(Vector2(-1, 0), 11.0, col.darkened(0.4))
		for pf in puffs:
			draw_circle(pf, 5.8, col)
		draw_circle(Vector2(-1, 0), 9.6, col)
		draw_circle(Vector2(-3, -3), 4.5, col.lightened(0.35))
		draw_circle(Vector2(3, 4), 3.0, col.lightened(0.2))
		_xf_off()

# Perro de lado (estilo border collie), mirando a +x; dir -1 lo voltea.
func _draw_dog(pos: Vector2, dir: float, scl: float, colour: Color, grey := false) -> void:
	var dark := Color(0.12, 0.12, 0.15)
	var white := Color(0.97, 0.97, 0.97)
	var coll := colour
	if grey:
		dark = Color(0.45, 0.45, 0.47)
		white = Color(0.8, 0.8, 0.8)
		coll = Color(0.6, 0.6, 0.6)
	_xf(pos, 0.0, Vector2(dir * scl, scl))
	draw_polyline(PackedVector2Array([Vector2(-22, -2), Vector2(-33, -8), Vector2(-39, 2)]), dark, 6.0)
	draw_circle(Vector2(-39, 2), 3.5, white)
	for lx in [-15.0, -8.0, 12.0, 19.0]:
		draw_line(Vector2(lx, 4), Vector2(lx, 18), dark, 5.0)
		draw_circle(Vector2(lx, 18), 3.2, white)
	for bx in [-13.0, 0.0, 13.0]:
		draw_circle(Vector2(bx, 0), 11.5, dark)
	draw_circle(Vector2(17, 4), 7.0, white)
	draw_line(Vector2(19, -6), Vector2(26, -12), dark, 11.0)
	draw_circle(Vector2(26, -13), 9.5, dark)
	draw_colored_polygon(PackedVector2Array([Vector2(17, -17), Vector2(21, -30), Vector2(28, -19)]), dark.lightened(0.15))
	draw_circle(Vector2(33, -9), 5.5, white)
	draw_circle(Vector2(37, -10), 2.6, Color.BLACK)
	draw_circle(Vector2(27, -15), 2.3, white)
	draw_circle(Vector2(27.6, -15), 1.1, Color.BLACK)
	draw_line(Vector2(17.5, -6), Vector2(23.5, 0), coll, 5.0)
	draw_line(Vector2(17.5, -6), Vector2(23.5, 0), OUTLINE, 1.0)
	_xf_off()

func _draw_fence(a: Vector2, b: Vector2, col: Color) -> void:
	var wood := col.darkened(0.45)
	for off in [-5.0, 5.0]:
		var n: Vector2 = (b - a).orthogonal().normalized() * off
		draw_line(a + n, b + n, wood, 4.0)
	var steps := maxi(1, int((b - a).length() / 28.0))
	for k in steps + 1:
		var q := a.lerp(b, float(k) / steps)
		draw_circle(q, 6.5, OUTLINE)
		draw_circle(q, 5.0, col.darkened(0.15))

func _draw_pen(colour: String, p: Pen, font: Font) -> void:
	var col: Color = COLOURS[colour]
	var inward := LEVEL_FIELD.get_center() - p.position
	inward = Vector2(signf(inward.x), 0.0) if absf(inward.x) > absf(inward.y) else Vector2(0.0, signf(inward.y))
	var side := inward.orthogonal()
	var w := 70.0
	var back := p.position + inward * 4.0
	var front := p.position + inward * 60.0
	var c0 := back + side * w
	var c1 := back - side * w
	var c2 := front - side * w
	var c3 := front + side * w
	# suelo teñido
	draw_colored_polygon(PackedVector2Array([c0, c1, c2, c3]), Color(col.r, col.g, col.b, 0.5))
	draw_polyline(PackedVector2Array([c0, c3, c3, c2, c1, c0]), Color(0, 0, 0, 0.0), 1.0)
	# vallas: fondo y lados completos, frente con hueco (puerta abierta)
	_draw_fence(c0, c1, col)
	_draw_fence(c0, c3, col)
	_draw_fence(c1, c2, col)
	var gap := 30.0
	_draw_fence(c3, front + side * gap, col)
	_draw_fence(c2, front - side * gap, col)
	# hoja de la puerta abierta, abatida hacia fuera
	var hinge := front + side * gap
	var leaf := hinge + (side * 0.5 + inward * 0.85).normalized() * 34.0
	draw_line(hinge, leaf, OUTLINE, 9.0)
	draw_line(hinge, leaf, col.darkened(0.15), 6.0)
	# oveja-icono y contador
	var centre := back + inward * 40.0
	var fl: float = maxf(flash.get(colour, 0.0), 0.0)
	var cnt := "%d/%d" % [level._penned[colour], p.capacity]
	var sc := 1.0 + fl * 0.5
	if fl > 0.0:
		draw_circle(centre, 36.0 + fl * 20.0, Color(1, 1, 0.5, 0.55 * fl / 0.7))
	_xf(centre + Vector2(-20, 0), 0.0, Vector2(sc, sc) * 0.9)
	draw_circle(Vector2(0, 0), 10.0, col.darkened(0.4))
	draw_circle(Vector2(0, 0), 8.5, col.lerp(Color.WHITE, 0.3))
	draw_circle(Vector2(-6, 2), 6.0, col.lerp(Color.WHITE, 0.3))
	draw_circle(Vector2(8, -3), 4.5, OUTLINE)
	_xf_off()
	draw_string(font, centre + Vector2(-2, 9) * sc, cnt, HORIZONTAL_ALIGNMENT_LEFT, -1, int(24 * sc), Color(0.1, 0.1, 0.1) if fl <= 0.0 else Color(0.5, 0.1, 0.0))

func _draw_banner(font: Font, l1: String, l2: String) -> void:
	draw_rect(Rect2(0, 0, 720, 62), Color(0.1, 0.2, 0.12, 0.88))
	draw_string(font, Vector2(0, 28), l1, HORIZONTAL_ALIGNMENT_CENTER, 720, 26, Color.WHITE)
	draw_string(font, Vector2(0, 52), l2, HORIZONTAL_ALIGNMENT_CENTER, 720, 17, Color(0.85, 1.0, 0.85))

func _draw() -> void:
	draw_rect(FIELD, BG)
	var font := ThemeDB.fallback_font
	if level_mode:
		_draw_level(font)
		_draw_banner(font, "Lleva cada oveja a su redil del mismo color", "Toca un perro para soltarlo · mantén pulsado para ver a quién se llevará")
		return
	_draw_sheep()
	var pos := dog_pos if dog_active else Vector2(360, 1170)
	if pos.x != last_dog.x:
		dog_dir = 1.0 if pos.x > last_dog.x else -1.0
	last_dog = pos
	if dog_active:
		draw_arc(pos, Flock.FEAR_RADIUS, 0.0, TAU, 64, Color(0, 0, 0, 0.2), 2.0)
	_draw_dog(pos + Vector2(0, 0), dog_dir, 1.3, Color("ffd23f"))
	_draw_banner(font, "Arrastra el dedo: tú eres el perro", "Las ovejas huyen de ti")

func _draw_level(font: Font) -> void:
	draw_rect(Rect2(0, 1100, 720, 180), Color("8fbf82"))
	for colour in level.pens:
		_draw_pen(colour, level.pens[colour], font)
	_draw_sheep()
	var snap := level.snapshot()
	var active: int = snap["active"]
	if active >= 0:
		var dp: Vector2 = snap["dog_pos"]
		var ccol: Color = COLOURS[level.bench[active].colour]
		var pen_pos: Vector2 = level.pens[level.bench[active].colour].position
		var to_pen := pen_pos - dp
		if absf(to_pen.x) > 1.0 and snap["phase"] == 0:
			dog_dir = 1.0 if to_pen.x > 0.0 else -1.0
		elif absf(dp.x - last_dog.x) > 0.1:
			dog_dir = 1.0 if dp.x > last_dog.x else -1.0
		last_dog = dp
		if snap["phase"] == 0:
			var dir := to_pen.normalized()
			var end := pen_pos - dir * 40.0
			if (end - dp).length() > 60.0:
				draw_dashed_line(dp + dir * 36.0, end, ccol.darkened(0.25), 5.0, 14.0)
				draw_colored_polygon(PackedVector2Array([end + dir * 22.0, end + dir.orthogonal() * 12.0, end - dir.orthogonal() * 12.0]), ccol.darkened(0.25))
		draw_arc(dp, Flock.FEAR_RADIUS, 0.0, TAU, 64, Color(0, 0, 0, 0.18), 2.0)
		_draw_dog(dp, dog_dir, 1.3, ccol)
	for id in preview_ids:
		for s in flock.sheep:
			if s.id == id:
				draw_arc(s.position, 24.0, 0.0, TAU, 24, Color.WHITE, 4.0)
				draw_arc(s.position, 24.0, 0.0, TAU, 24, Color(0, 0, 0, 0.5), 1.5)
	var pulse := 0.5 + 0.5 * sin(t * 5.0)
	for i in level.bench.size():
		var d := level.bench[i]
		var used: bool = snap["used"][i]
		var col: Color = COLOURS[d.colour]
		var c := _bench_pos(i)
		var cush := col if not used else Color(0.6, 0.6, 0.6)
		_xf(c + Vector2(0, 30), 0.0, Vector2(1.0, 0.38))
		draw_circle(Vector2.ZERO, 44.0, cush.darkened(0.45))
		draw_circle(Vector2.ZERO, 40.0, cush)
		draw_circle(Vector2(0, -4), 28.0, cush.lightened(0.25))
		_xf_off()
		if not used and not tapped and level.status() == LevelSim.PLAYING:
			draw_arc(c + Vector2(0, 8), 46.0 + pulse * 8.0, 0.0, TAU, 32, Color(1, 1, 1, 0.9 - pulse * 0.5), 4.0)
		var qpos: int = snap["queue"].find(i)
		if qpos >= 0:
			draw_arc(c + Vector2(0, 8), 50.0, 0.0, TAU, 32, Color(1, 0.95, 0.4, 0.55 + 0.35 * pulse), 4.0)
		var sit := 0.0 if not used else 4.0
		_draw_dog(c + Vector2(0, 2 + sit), 1.0, 0.95, col, used)
		var bc := c + Vector2(30, -34)
		draw_circle(bc, 15.0, Color(0.1, 0.1, 0.1) if not used else Color(0.45, 0.45, 0.45))
		draw_circle(bc, 12.5, Color.WHITE)
		draw_string(font, bc + Vector2(-15, 8), str(d.capacity), HORIZONTAL_ALIGNMENT_CENTER, 30, 22, Color(0.1, 0.1, 0.1))
		if qpos >= 0:
			var qb := c + Vector2(-30, -34)
			draw_circle(qb, 18.0, Color(0.1, 0.1, 0.1))
			draw_circle(qb, 15.5, Color(1, 0.92, 0.35))
			draw_string(font, qb + Vector2(-18, 7), "%dº" % (qpos + 1), HORIZONTAL_ALIGNMENT_CENTER, 36, 20, Color(0.1, 0.1, 0.1))
	if not tapped and level.status() == LevelSim.PLAYING:
		draw_string(font, Vector2(0, 1120), "¡Toca un perro!", HORIZONTAL_ALIGNMENT_CENTER, 720, 28, Color(0.1, 0.25, 0.1, 0.6 + 0.4 * pulse))
	var total := 18
	draw_string(font, Vector2(16, 1262), "Ovejas en su redil: %d/%d" % [snap["penned_total"], total], HORIZONTAL_ALIGNMENT_LEFT, -1, 22, Color(0.1, 0.2, 0.1))
	var st := level.status()
	if st != LevelSim.PLAYING:
		draw_rect(Rect2(0, 560, 720, 120), Color(0, 0, 0, 0.45))
		draw_string(font, Vector2(0, 640), "¡Ganado!" if st == LevelSim.WON else "Perdido", HORIZONTAL_ALIGNMENT_CENTER, 720, 72, Color.WHITE)
