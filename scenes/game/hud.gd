class_name Hud
extends CanvasLayer
## Header cards (level, pending sheep, gear), pause menu, the loss band and the victory modal.
## Emits `action_pressed` (overlay/modal primary button), `restart_pressed` (pause menu and
## "Repetir nivel") and `back_pressed` (pause menu).

signal action_pressed
signal back_pressed
signal restart_pressed

const S := Kit.SCALE
const LEVEL_CARD := Rect2(14.0 * S, 36.0 * S, 104.0 * S, 62.0 * S)    # header cards of the proposal (x S)
const SHEEP_CARD := Rect2(130.0 * S, 36.0 * S, 168.0 * S, 62.0 * S)
const GEAR_CARD := Rect2(310.0 * S, 36.0 * S, 66.0 * S, 62.0 * S)
const HEADER_HEIGHT := 192.0   # below the cards and their shadow: the end overlay starts here
const OVERLAY_HEIGHT := 190.0
const LOSS_CARD := Rect2(24.0, 10.0, 672.0, 186.0)   # the retry button and its shadow must stay inside

# Victory modal of Victoria.dc.html (proposal pixels x S): card, stars, buttons, dog.
const WIN_CARD := Rect2(30.0 * S, 218.0 * S, 330.0 * S, 482.0 * S)
const WIN_STAR_C := [Vector2(103.0 * S, 201.0 * S), Vector2(195.0 * S, 175.0 * S), Vector2(287.0 * S, 201.0 * S)]
const WIN_STAR_R := [45.0 * S, 55.0 * S, 45.0 * S]
const WIN_BTN_NEXT := Rect2(54.0 * S, 560.0 * S, 282.0 * S, 62.0 * S)
const WIN_BTN_REPEAT := Rect2(54.0 * S, 636.0 * S, 282.0 * S, 46.0 * S)
const WIN_DOG := Rect2(146.0 * S, 712.0 * S, 110.0 * S, 90.0 * S)
const STAR_PTS := [Vector2(0, -47.6), Vector2(13.5, -18.6), Vector2(47.6, -15.5), Vector2(21.9, 7.1),
		Vector2(29.4, 40.5), Vector2(0, 23), Vector2(-29.4, 40.5), Vector2(-21.9, 7.1),
		Vector2(-47.6, -15.5), Vector2(-13.5, -18.6)]   # the proposal's star polygon (viewBox 116)

var menu_open := false
var _header: Control
var _level_label: Label
var _sheep_label: Label
var _menu: Control
var _overlay: Control
var _overlay_title: Label
var _overlay_sub: Label
var _overlay_button: Button
var _win: Control
var _win_stars := 0
var _win_summary := {}
var _win_total := 0
var _win_last := false
var _win_t := 0.0
var _confetti: Array = []
var _btn_next: Button
var _btn_repeat: Button

const COLOUR_PLURALS := {"coral": "rojizos", "sky": "azules", "lime": "limas"}   # dog colour, plural, for the loss message

func _ready() -> void:
	layer = 10
	_build_header()
	_build_menu()
	_build_loss_band()
	_build_win()
	_build_confetti()

func _process(delta: float) -> void:
	if _win.visible:
		_win_t += delta
		_win.queue_redraw()

# Three cream cards (NIVEL n, OVEJAS n with a sheep icon, gear that opens the pause menu), laid out as Main.dc.html.
func _build_header() -> void:
	_header = Control.new()
	_header.size = Vector2(720, HEADER_HEIGHT)
	_header.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_header.draw.connect(func():
		for r in [LEVEL_CARD, SHEEP_CARD, GEAR_CARD]:
			Cards.card(_header, r)
		Cards.sheep_icon(_header, Vector2(SHEEP_CARD.position.x + _sheep_icon_dx(), SHEEP_CARD.get_center().y), 40.0 / 52.0 * S)
		Cards.gear_icon(_header, GEAR_CARD.get_center(), S))
	add_child(_header)
	var caption_font := _caption_font()
	var cap_h := 15.0 * S
	var top := LEVEL_CARD.position.y + (LEVEL_CARD.size.y - (cap_h + 28.0 * S)) / 2.0
	_header_label(LEVEL_CARD.position.x, LEVEL_CARD.size.x, top, cap_h, caption_font, int(11.0 * S), "NIVEL", HORIZONTAL_ALIGNMENT_CENTER)
	_level_label = _header_label(LEVEL_CARD.position.x, LEVEL_CARD.size.x, top + cap_h, 28.0 * S, Kit.title_font(700), int(28.0 * S), "", HORIZONTAL_ALIGNMENT_CENTER)
	var col_x := SHEEP_CARD.position.x + _sheep_icon_dx() + 20.0 * S + 10.0 * S   # text column: icon (40 wide) + gap 10
	var col_w := SHEEP_CARD.end.x - col_x - Cards.BORDER
	_header_label(col_x, col_w, top, cap_h, caption_font, int(11.0 * S), "OVEJAS", HORIZONTAL_ALIGNMENT_LEFT)
	_sheep_label = _header_label(col_x, col_w, top + cap_h, 28.0 * S, Kit.title_font(700), int(28.0 * S), "", HORIZONTAL_ALIGNMENT_LEFT)
	var gear := Button.new()
	gear.position = GEAR_CARD.position
	gear.size = GEAR_CARD.size
	gear.flat = true
	gear.focus_mode = Control.FOCUS_NONE
	gear.pressed.connect(toggle_menu)
	add_child(gear)

# Offset from the sheep card's left edge to the icon centre: icon + gap + caption centred as a group (flex centring).
func _sheep_icon_dx() -> float:
	var cap_w := _caption_font().get_string_size("OVEJAS", HORIZONTAL_ALIGNMENT_LEFT, -1, int(11.0 * S)).x
	var group := 40.0 * S + 10.0 * S + cap_w
	return (SHEEP_CARD.size.x - group) / 2.0 + 20.0 * S

# Nunito ExtraBold with the proposal's 2px letter spacing.
func _caption_font() -> Font:
	var f := FontVariation.new()
	f.base_font = load(Kit.FONT_TEXT)
	f.variation_opentype = {"weight": 800}
	f.spacing_glyph = int(2.0 * S)
	return f

func _header_label(x: float, w: float, y: float, h: float, font: Font, size: int, text: String, align: HorizontalAlignment) -> Label:
	var l := Label.new()
	l.position = Vector2(x, y)
	l.size = Vector2(w, h)
	l.text = text
	l.horizontal_alignment = align
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	l.add_theme_font_override("font", font)
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", Kit.TINTA)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_header.add_child(l)
	return l

# Pause menu: dimmed screen, cream card, green primary "Continuar" and cream secondary "Reiniciar" / "Salir".
func _build_menu() -> void:
	_menu = ColorRect.new()
	(_menu as ColorRect).color = Color(0, 0, 0, 0.6)
	_menu.size = FieldView.SCREEN
	_menu.mouse_filter = Control.MOUSE_FILTER_STOP   # swallows every touch aimed at the field
	add_child(_menu)
	var panel := Panel.new()
	panel.position = Vector2(110, 430)
	panel.size = Vector2(500, 700)
	panel.add_theme_stylebox_override("panel", _style(Kit.CREMA, Color(Kit.TINTA, 0.35), 24.0 * S, 5.0 * S))
	_menu.add_child(panel)
	var title := Label.new()
	title.position = Vector2(0, 28)
	title.size = Vector2(500, 90)
	title.text = "Pausa"
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	title.add_theme_font_override("font", Kit.title_font(700))
	title.add_theme_font_size_override("font_size", 68)
	title.add_theme_color_override("font_color", Kit.TINTA)
	panel.add_child(title)
	var entries := [["Continuar", 140.0, close_menu, true], ["Reiniciar", 284.0, _on_restart, false], ["Salir", 428.0, _on_exit, false]]
	for e in entries:
		var b := Button.new()
		b.text = e[0]
		b.position = Vector2(50, e[1])
		b.size = Vector2(400, 110)
		b.add_theme_font_override("font", Kit.title_font(600))
		b.add_theme_font_size_override("font_size", 44)
		for c in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
			b.add_theme_color_override(c, Kit.TINTA)
		var fill := Color("8EDB48") if e[3] else Kit.CREMA
		var drop := Kit.VERDE_OSC if e[3] else Color(Kit.TINTA, 0.35)
		for st in ["normal", "hover", "pressed", "focus"]:
			b.add_theme_stylebox_override(st, _style(fill if st != "pressed" else fill.darkened(0.08), drop, 20.0 * S, 6.0 * S, Kit.TINTA, 3.0 * S))
		b.focus_mode = Control.FOCUS_NONE
		b.pressed.connect(e[2])
		panel.add_child(b)
	# Volume sliders (user: music + SFX control): linear 0..1, persisted by the Audio autoload.
	_add_slider(panel, Vector2(50, 560), "Música", Audio.music_volume(), func(x: float): Audio.set_music_volume(x))
	_add_slider(panel, Vector2(50, 630), "Efectos", Audio.sfx_volume(), func(x: float): Audio.set_sfx_volume(x))
	_menu.visible = false

func _add_slider(panel: Panel, at: Vector2, label_text: String, value: float, on_change: Callable) -> void:
	var l := Label.new()
	l.position = at
	l.size = Vector2(150, 44)
	l.text = label_text
	l.add_theme_font_override("font", Kit.text_font(700))
	l.add_theme_font_size_override("font_size", 30)
	l.add_theme_color_override("font_color", Kit.TINTA)
	panel.add_child(l)
	var s := HSlider.new()
	s.position = at + Vector2(160, 2)
	s.size = Vector2(240, 44)
	s.min_value = 0.0
	s.max_value = 1.0
	s.step = 0.05
	s.value = value
	s.focus_mode = Control.FOCUS_NONE
	s.value_changed.connect(on_change)
	panel.add_child(s)

# Loss: a compact cream card in the band under the header; the field below stays visible (the sight
# shadow keeps cycling). Keeps the members the tests and the loss messages use.
func _build_loss_band() -> void:
	_overlay = Control.new()
	_overlay.position = Vector2(0, HEADER_HEIGHT)
	_overlay.size = Vector2(720, OVERLAY_HEIGHT)
	_overlay.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_overlay.draw.connect(func():
		Buttons.card(_overlay, LOSS_CARD))
	add_child(_overlay)
	_overlay_title = _label(_overlay, Vector2(0, 16), 40, Kit.TINTA)
	_overlay_title.text = "Perdido"
	_overlay_title.add_theme_font_override("font", Kit.title_font(700))
	_overlay_sub = _label(_overlay, Vector2(40, 66), 22, Kit.TINTA)
	_overlay_sub.add_theme_font_override("font", Kit.text_font(800))
	_overlay_button = Button.new()
	_overlay_button.position = Vector2(210, 100)
	_overlay_button.size = Vector2(300, 74)
	_overlay_button.add_theme_font_override("font", Kit.title_font(600))
	_overlay_button.add_theme_font_size_override("font_size", 34)
	for c in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		_overlay_button.add_theme_color_override(c, Kit.TINTA)
	for st in ["normal", "hover", "pressed", "focus"]:
		_overlay_button.add_theme_stylebox_override(st, _style(Color("8EDB48") if st != "pressed" else Color("8EDB48").darkened(0.08), Kit.VERDE_OSC, 20.0 * S, 6.0 * S, Kit.TINTA, 3.0 * S))
	_overlay_button.focus_mode = Control.FOCUS_NONE
	_overlay_button.text = "Reintentar"
	_overlay_button.pressed.connect(func(): action_pressed.emit())
	_overlay.add_child(_overlay_button)
	_overlay.visible = false

# Victory modal of Victoria.dc.html: dimmed meadow with confetti, cream card, three stars popping in
# sequence, title, per-colour summary, "Siguiente nivel" / "Repetir nivel" and the dog.
func _build_win() -> void:
	_win = Control.new()
	_win.size = FieldView.SCREEN
	_win.mouse_filter = Control.MOUSE_FILTER_STOP
	_win.draw.connect(_draw_win)
	add_child(_win)
	_btn_next = Button.new()
	_btn_next.position = WIN_BTN_NEXT.position
	_btn_next.size = WIN_BTN_NEXT.size
	_btn_next.add_theme_font_override("font", Kit.title_font(600))
	_btn_next.add_theme_font_size_override("font_size", int(22.0 * S))
	for c in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		_btn_next.add_theme_color_override(c, Kit.TINTA)
	for st in ["normal", "hover", "pressed", "focus"]:
		_btn_next.add_theme_stylebox_override(st, _style(Color("8EDB48") if st != "pressed" else Color("8EDB48").darkened(0.08), Kit.VERDE_OSC, 22.0 * S, 6.0 * S, Kit.TINTA, 3.0 * S))
	_btn_next.focus_mode = Control.FOCUS_NONE
	_btn_next.pressed.connect(func(): action_pressed.emit())
	_win.add_child(_btn_next)
	_btn_repeat = Button.new()
	_btn_repeat.position = WIN_BTN_REPEAT.position
	_btn_repeat.size = WIN_BTN_REPEAT.size
	_btn_repeat.add_theme_font_override("font", Kit.title_font(600))
	_btn_repeat.add_theme_font_size_override("font_size", int(17.0 * S))
	for c in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		_btn_repeat.add_theme_color_override(c, Kit.TINTA)
	for st in ["normal", "hover", "pressed", "focus"]:
		_btn_repeat.add_theme_stylebox_override(st, _style(Kit.CREMA if st != "pressed" else Kit.CREMA.darkened(0.08), Color(Kit.TINTA, 0.35), 18.0 * S, 4.0 * S, Kit.TINTA, 3.0 * S))
	_btn_repeat.focus_mode = Control.FOCUS_NONE
	_btn_repeat.text = "Repetir nivel"
	_btn_repeat.pressed.connect(func(): restart_pressed.emit())
	_win.add_child(_btn_repeat)
	_win.visible = false

func _build_confetti() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 7
	var cols := [Kit.ROJO, Kit.AZUL, Color("B4EC6E"), Kit.ACENTO]
	for i in 18:
		_confetti.append({"x": rng.randf() * 390.0, "y0": rng.randf() * 844.0, "speed": 40.0 + rng.randf() * 70.0,
			"spin": rng.randf_range(-2.0, 2.0), "phase": rng.randf() * TAU, "col": cols[i % 4]})

func _draw_win() -> void:
	_win.draw_rect(Rect2(Vector2.ZERO, _win.size), Color(20.0 / 255.0, 45.0 / 255.0, 30.0 / 255.0, 0.62))
	for c in _confetti:
		var y := fposmod(c["y0"] * S + _win_t * c["speed"] * S, _win.size.y + 60.0) - 30.0
		_win.draw_set_transform(Vector2(c["x"] * S, y), c["phase"] + _win_t * c["spin"], Vector2.ONE)
		_win.draw_rect(Rect2(-4.0 * S, -8.0 * S, 8.0 * S, 16.0 * S), c["col"])
		_win.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
	Cards.card(_win, WIN_CARD, Kit.CREMA, 32.0 * S)
	# stars: pop in one by one (0.15 s apart, ease-out-back)
	for i in 3:
		var t := (_win_t - 0.15 * i) / 0.25
		if t <= 0.0:
			continue
		var sc := 1.0 + 0.35 * pow(1.0 - clampf(t, 0.0, 1.0), 2.0) * sin(clampf(t, 0.0, 1.0) * PI) if t < 1.0 else 1.0
		_star(WIN_STAR_C[i], WIN_STAR_R[i], i < _win_stars, sc)
	var title := "¡Has terminado!" if _win_last else "¡Nivel %s completado!" % _level_label.text
	if _win_last:
		_win.draw_string(Kit.title_font(700), WIN_CARD.position + Vector2(0, 118.0 * S), title,
			HORIZONTAL_ALIGNMENT_CENTER, WIN_CARD.size.x, int(40.0 * S), Kit.TINTA)
	else:
		_win.draw_string(Kit.title_font(700), WIN_CARD.position + Vector2(0, 96.0 * S), "¡Nivel %s" % _level_label.text,
			HORIZONTAL_ALIGNMENT_CENTER, WIN_CARD.size.x, int(40.0 * S), Kit.TINTA)
		_win.draw_string(Kit.title_font(700), WIN_CARD.position + Vector2(0, 140.0 * S), "completado!",
			HORIZONTAL_ALIGNMENT_CENTER, WIN_CARD.size.x, int(40.0 * S), Kit.TINTA)
	_win.draw_string(Kit.text_font(800), WIN_CARD.position + Vector2(0, 168.0 * S),
		"Las %d ovejas están en su corral" % _win_total, HORIZONTAL_ALIGNMENT_CENTER, WIN_CARD.size.x, int(16.0 * S), Kit.TINTA)
	_summary_cards()
	_win.draw_texture_rect(Kit.art("dog", "lime"), WIN_DOG, false)

# One cream mini-card per team of the level: sheep + "penned/total" pill with the team symbol.
func _summary_cards() -> void:
	var colours: Array = _win_summary.keys()
	colours.sort()
	var n := colours.size()
	if n == 0:
		return
	var gap := 8.0 * S
	var total_w := n * 90.0 * S + (n - 1) * gap
	var x := (WIN_CARD.position.x + (WIN_CARD.size.x - total_w) / 2.0)
	var y := WIN_CARD.position.y + 210.0 * S
	for i in n:
		var c: String = colours[i]
		var r := Rect2(x + i * (90.0 * S + gap), y, 90.0 * S, 96.0 * S)
		var dark: Color = Kit.TEAMS[c]["dark"]
		var light := dark.lightened(0.55)
		_win.draw_style_box(_style(light, Color(0, 0, 0, 0), 20.0 * S, 0, dark, 3.0 * S), r)
		SheepArt.draw_team(_win, r.position + Vector2(45.0 * S, 37.0 * S), c, 1.0, 0.0, 58.0 * S / (SheepArt.SIZE * SheepArt.FIELD_SCALE))
		var pill := Rect2(r.position + Vector2(15.0 * S, 76.0 * S), Vector2(60.0 * S, 30.0 * S))
		Kit.draw_pill(_win, pill)
		Kit.draw_symbol(_win, Kit.TEAMS[c]["symbol"], pill.position + Vector2(14.0 * S, pill.size.y / 2.0), 12.0 * S, dark)
		var pair: Array = _win_summary[c]
		_win.draw_string(Kit.title_font(600), pill.position + Vector2(24.0 * S, pill.size.y / 2.0 + int(6.0 * S)),
			"%d/%d" % [pair[0], pair[1]], HORIZONTAL_ALIGNMENT_LEFT, -1, int(14.0 * S), Kit.TINTA)

func _star(c: Vector2, r: float, filled: bool, sc: float) -> void:
	var pts := PackedVector2Array()
	for p in STAR_PTS:
		pts.append(c + p * (r / 50.0) * sc)
	pts.append(pts[0])
	if filled:
		_win.draw_colored_polygon(pts, Kit.ACENTO)
		_win.draw_polyline(pts, Kit.TINTA, 5.0 * (r / 50.0) * sc, true)
	else:
		_win.draw_colored_polygon(pts, Color(Kit.TINTA, 0.15))
		_win.draw_polyline(pts, Color(Kit.TINTA, 0.35), 3.0, true)

# Rounded box with an ink border and a hard drop shadow `drop` px below (no blur).
func _style(fill: Color, shadow: Color, radius: float, drop: float, border := Kit.TINTA, border_w := 3.0 * S) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = fill
	s.border_color = border
	s.set_border_width_all(int(round(border_w)))
	s.set_corner_radius_all(int(round(radius)))
	s.shadow_color = shadow
	s.shadow_size = 1
	s.shadow_offset = Vector2(0, drop)
	return s

func toggle_menu() -> void:
	set_menu_open(not menu_open)

func close_menu() -> void:
	set_menu_open(false)

func set_menu_open(open: bool) -> void:
	menu_open = open
	_menu.visible = open

func _on_restart() -> void:
	close_menu()
	restart_pressed.emit()

func _on_exit() -> void:
	close_menu()
	back_pressed.emit()

func _label(parent: Node, pos: Vector2, font_size: int, colour: Color) -> Label:
	var l := Label.new()
	l.position = pos
	l.size = Vector2(720, font_size + 8)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.add_theme_font_size_override("font_size", font_size)
	l.add_theme_color_override("font_color", colour)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(l)
	return l

func show_progress(level_text: String, pending: int) -> void:
	_level_label.text = level_text
	_sheep_label.text = str(pending)

# status: LevelSim.PLAYING hides both overlays; WON shows the victory modal; LOST the loss band.
# `last`: the level just won is the final one. `blocked`: the loss is "no dog can see the sheep left".
# `stars`: 1..3 earned this run; `summary`: {colour: [penned, total]} for the modal.
func show_status(status: String, last := false, loss := "", blocked := false, stars := 0, summary := {}, total := 0) -> void:
	var was_win := _win.visible
	_win.visible = status == LevelSim.WON
	_overlay.visible = status == LevelSim.LOST
	if status == LevelSim.WON:
		if not was_win or _win_stars != stars or _win_total != total:
			_win_t = 0.0
		_win_stars = stars
		_win_summary = summary
		_win_total = total
		_win_last = last
		_btn_next.text = "Volver a empezar" if last else "Siguiente nivel"
		_win.queue_redraw()
	var lost := status == LevelSim.LOST and loss != ""
	_overlay_sub.visible = lost
	if lost:
		_overlay_sub.text = "Ningún perro puede ver las ovejas que quedan" if blocked else "No quedan perros %s suficientes para las ovejas que faltan" % COLOUR_PLURALS.get(loss, loss)