class_name Buttons
extends RefCounted
## Shared look of the menu screens (start, levels, options): meadow background, cream cards and the kit's
## primary (green) / secondary (cream) buttons. Render only; the screens own the rects they draw and click.

const W := 720.0
const H := 1558.0
const MIN_TOUCH := 110.0   # smallest button height on screen (≈ 60 px of the 390x844 proposal)

static func meadow(ci: CanvasItem) -> void:
	ci.draw_texture_rect(Kit.art("meadow"), Rect2(0, 0, W, H), false)

static func _box(ci: CanvasItem, rect: Rect2, fill: Color, border: Color, radius: float, border_w: float) -> void:
	var s := StyleBoxFlat.new()
	s.bg_color = fill
	s.border_color = border
	s.set_border_width_all(int(border_w))
	s.set_corner_radius_all(int(radius))
	ci.draw_style_box(s, rect)

# Cream card, dark outline, soft hard drop shadow (Kit.dc.html cards: 3px border, radius 24, shadow 0 5px).
static func card(ci: CanvasItem, rect: Rect2, fill := Kit.CREMA) -> void:
	_box(ci, Rect2(rect.position + Vector2(0, 5.0 * Kit.SCALE), rect.size), Color(Kit.TINTA, 0.35), Color(0, 0, 0, 0), 24.0 * Kit.SCALE, 0)
	_box(ci, rect, fill, Kit.TINTA, 24.0 * Kit.SCALE, 3.0 * Kit.SCALE)

# Primary: green with a dark green bottom shadow. Secondary: cream card style. Label in Fredoka, ink.
static func primary(ci: CanvasItem, rect: Rect2, label: String, size: int) -> void:
	_box(ci, Rect2(rect.position + Vector2(0, 6.0 * Kit.SCALE), rect.size), Kit.VERDE_OSC, Color(0, 0, 0, 0), 20.0 * Kit.SCALE, 0)
	_box(ci, rect, Color("8EDB48"), Kit.TINTA, 20.0 * Kit.SCALE, 3.0 * Kit.SCALE)
	_label(ci, rect, label, size)

static func secondary(ci: CanvasItem, rect: Rect2, label: String, size: int) -> void:
	_box(ci, Rect2(rect.position + Vector2(0, 5.0 * Kit.SCALE), rect.size), Color(Kit.TINTA, 0.35), Color(0, 0, 0, 0), 20.0 * Kit.SCALE, 0)
	_box(ci, rect, Kit.CREMA, Kit.TINTA, 20.0 * Kit.SCALE, 3.0 * Kit.SCALE)
	_label(ci, rect, label, size)

static func _label(ci: CanvasItem, rect: Rect2, label: String, size: int) -> void:
	ci.draw_string(Kit.title_font(600), rect.position + Vector2(0, rect.size.y / 2.0 + size * 0.35), label,
		HORIZONTAL_ALIGNMENT_CENTER, rect.size.x, size, Kit.TINTA)

# Centred big title with ink outline and a drop shadow.
static func title(ci: CanvasItem, baseline: Vector2, text: String, size: int, fill := Kit.CREMA) -> void:
	var f := Kit.title_font(700)
	ci.draw_string_outline(f, baseline + Vector2(0, 8), text, HORIZONTAL_ALIGNMENT_CENTER, W, size, size / 5, Color(Kit.TINTA, 0.35))
	ci.draw_string_outline(f, baseline, text, HORIZONTAL_ALIGNMENT_CENTER, W, size, size / 5, Kit.TINTA)
	ci.draw_string(f, baseline, text, HORIZONTAL_ALIGNMENT_CENTER, W, size, fill)

# Canvas-space point of a mouse event (same transform the screens use to click).
static func point(node: CanvasItem, event: InputEventMouse) -> Vector2:
	return node.get_viewport().get_canvas_transform().affine_inverse() * event.position

# Sheep facing either way (SheepArt.draw_team flips with a mirrored transform; a negative-width
# rect would draw displaced).
static func sheep(ci: CanvasItem, pos: Vector2, colour: String, face: float, bob := 0.0, scale := 1.0) -> void:
	SheepArt.draw_team(ci, pos, colour, face, bob, scale)
