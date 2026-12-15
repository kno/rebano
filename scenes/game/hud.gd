class_name Hud
extends CanvasLayer
## Banner, progress line and end overlay. Emits `action_pressed` when the overlay button is pressed.

signal action_pressed
signal back_pressed

var _banner_title: Label
var _banner_hint: Label
var _progress: Label
var _overlay: Control
var _overlay_title: Label
var _overlay_sub: Label
var _overlay_button: Button

const COLOUR_NAMES := {"coral": "rojizo", "sky": "azul", "lime": "lima"}

func _ready() -> void:
	layer = 10
	var banner := ColorRect.new()
	banner.color = Color(0.1, 0.2, 0.12, 0.88)
	banner.position = Vector2.ZERO
	banner.size = Vector2(720, 62)
	banner.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(banner)
	_banner_title = _label(banner, Vector2(0, 2), 26, Color.WHITE)
	_banner_title.text = "Lleva cada oveja a su redil del mismo color"
	_banner_hint = _label(banner, Vector2(0, 34), 17, Color(0.85, 1.0, 0.85))
	_banner_hint.text = "Toca un perro para soltarlo · mantén pulsado para ver a quién se llevará"
	var back := Button.new()
	back.position = Vector2(10, 7)
	back.size = Vector2(48, 48)
	back.text = "←"
	back.add_theme_font_size_override("font_size", 26)
	back.focus_mode = Control.FOCUS_NONE
	back.pressed.connect(func(): back_pressed.emit())
	add_child(back)
	_progress = _label(self, Vector2(16, 1248), 20, Color(0.1, 0.2, 0.1))
	_progress.horizontal_alignment = HORIZONTAL_ALIGNMENT_LEFT
	_overlay = ColorRect.new()
	(_overlay as ColorRect).color = Color(0, 0, 0, 0.45)
	_overlay.position = Vector2(0, 480)
	_overlay.size = Vector2(720, 260)
	add_child(_overlay)
	_overlay_title = _label(_overlay, Vector2(0, 20), 72, Color.WHITE)
	_overlay_sub = _label(_overlay, Vector2(40, 108), 24, Color(1, 0.9, 0.8))
	_overlay_button = Button.new()
	_overlay_button.position = Vector2(230, 150)
	_overlay_button.size = Vector2(260, 80)
	_overlay_button.add_theme_font_size_override("font_size", 32)
	_overlay_button.focus_mode = Control.FOCUS_NONE
	_overlay_button.pressed.connect(func(): action_pressed.emit())
	_overlay.add_child(_overlay_button)
	_overlay.visible = false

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

func show_progress(label: String, penned: int, total: int) -> void:
	_progress.text = "%s · Ovejas en su redil: %d/%d" % [label, penned, total]

# status: LevelSim.PLAYING hides the overlay; WON/LOST show it with their title and button.
# `last`: the level just won is the final one, so the message says the game is finished.
func show_status(status: String, last := false, loss := "") -> void:
	_overlay.visible = status != LevelSim.PLAYING
	var won_text := "¡Has terminado!" if last else "¡Ganado!"
	_overlay_title.text = won_text if status == LevelSim.WON else "Perdido"
	_overlay_button.text = "Siguiente" if status == LevelSim.WON else "Reintentar"
	var lost := status == LevelSim.LOST and loss != ""
	_overlay_sub.visible = lost
	if lost:
		_overlay_sub.text = "Te quedaste sin perros %s con ovejas fuera" % COLOUR_NAMES.get(loss, loss)
