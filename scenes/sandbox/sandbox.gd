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

var level_mode := false
var level: LevelSim
var press_dog := -1
var hold := 0.0
var preview_ids: Array[int] = []
var mode_btn: Button
var reset_btn: Button

func _ready() -> void:
	Engine.physics_ticks_per_second = 60
	var label := Label.new()
	label.text = "Sandbox — arrastra para hacer de perro"
	label.position = Vector2(16, 12)
	label.add_theme_color_override("font_color", Color(0.1, 0.2, 0.1))
	add_child(label)
	var btn := Button.new()
	btn.text = "R"
	btn.position = Vector2(FIELD.size.x - 64, 8)
	btn.size = Vector2(48, 40)
	btn.focus_mode = Control.FOCUS_NONE
	btn.pressed.connect(_reset)
	add_child(btn)
	mode_btn = Button.new()
	mode_btn.position = Vector2(FIELD.size.x - 224, 8)
	mode_btn.size = Vector2(150, 40)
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

func _build_level() -> void:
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
	level = LevelSim.new({"field": LEVEL_FIELD, "seed": SEED, "sheep": sheep, "pens": pens, "dogs": dogs})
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
	if level_mode:
		if press_dog >= 0:
			hold += delta
			if hold >= HOLD_TIME:
				preview_ids = level.preview(press_dog)
		level.tick()
		reset_btn.visible = level.status() != LevelSim.PLAYING
	else:
		var threats: Array[Vector2] = []
		if dog_active:
			threats.append(dog_pos)
		flock.step(threats)
	queue_redraw()

func _draw_sheep() -> void:
	var rad := Flock.MIN_DISTANCE / 2.0
	for s in flock.sheep:
		var col: Color = COLOURS[s.colour]
		draw_circle(s.position, rad, col)
		draw_arc(s.position, rad, 0.0, TAU, 20, col.darkened(0.45), 2.0)
		if s.velocity.length() > 1.0:
			draw_circle(s.position + s.velocity.normalized() * rad * 0.7, 3.0, col.darkened(0.7))

func _draw() -> void:
	draw_rect(FIELD, BG)
	if level_mode:
		_draw_level()
		return
	_draw_sheep()
	if dog_active:
		draw_arc(dog_pos, Flock.FEAR_RADIUS, 0.0, TAU, 64, Color(0, 0, 0, 0.2), 2.0)
		draw_rect(Rect2(dog_pos - Vector2(18, 18), Vector2(36, 36)), Color(0.15, 0.12, 0.12))

func _draw_level() -> void:
	var font := ThemeDB.fallback_font
	draw_rect(Rect2(0, 1100, 720, 180), Color("8fbf82"))
	draw_rect(LEVEL_FIELD, Color(0, 0, 0, 0.0), false, 2.0)
	# Corrales: caja abierta hacia el campo, centrada en la apertura.
	for colour in level.pens:
		var p: Pen = level.pens[colour]
		var col: Color = COLOURS[colour]
		var inward := (LEVEL_FIELD.get_center() - p.position)
		inward = Vector2(signf(inward.x), 0.0) if absf(inward.x) > absf(inward.y) else Vector2(0.0, signf(inward.y))
		var side := inward.orthogonal()
		var a := p.position + side * 60.0
		var b := p.position - side * 60.0
		var a2 := a - inward * 70.0
		var b2 := b - inward * 70.0
		draw_polyline(PackedVector2Array([a, a2, b2, b]), col.darkened(0.3), 6.0)
		var cnt := "%d/%d" % [level._penned[colour], p.capacity]
		draw_string(font, p.position - inward * 40.0 - Vector2(14, -6), cnt, HORIZONTAL_ALIGNMENT_LEFT, -1, 22, col.darkened(0.5))
	_draw_sheep()
	var snap := level.snapshot()
	var active: int = snap["active"]
	if active >= 0:
		var dp: Vector2 = snap["dog_pos"]
		draw_arc(dp, Flock.FEAR_RADIUS, 0.0, TAU, 64, Color(0, 0, 0, 0.2), 2.0)
		draw_rect(Rect2(dp - Vector2(18, 18), Vector2(36, 36)), COLOURS[level.bench[active].colour].darkened(0.6))
	for id in preview_ids:
		for s in flock.sheep:
			if s.id == id:
				draw_arc(s.position, Flock.MIN_DISTANCE / 2.0 + 6.0, 0.0, TAU, 24, Color(1, 1, 1), 3.0)
	for i in level.bench.size():
		var d := level.bench[i]
		var used: bool = snap["used"][i]
		var col: Color = COLOURS[d.colour]
		if used:
			col = col.lerp(Color(0.5, 0.5, 0.5), 0.7)
		var rect := Rect2(_bench_pos(i) - Vector2(DOG_BOX, DOG_BOX) / 2.0, Vector2(DOG_BOX, DOG_BOX))
		draw_rect(rect, col)
		draw_rect(rect, col.darkened(0.5), false, 3.0)
		draw_string(font, rect.position + Vector2(0, DOG_BOX / 2.0 + 10), str(d.capacity), HORIZONTAL_ALIGNMENT_CENTER, DOG_BOX, 30, Color(0.1, 0.1, 0.1))
	var total := 18
	draw_string(font, Vector2(16, 1250), "%d/%d" % [snap["penned_total"], total], HORIZONTAL_ALIGNMENT_LEFT, -1, 28, Color(0.1, 0.2, 0.1))
	var st := level.status()
	if st != LevelSim.PLAYING:
		draw_rect(Rect2(0, 560, 720, 120), Color(0, 0, 0, 0.45))
		draw_string(font, Vector2(0, 640), "¡Ganado!" if st == LevelSim.WON else "Perdido", HORIZONTAL_ALIGNMENT_CENTER, 720, 72, Color.WHITE)
