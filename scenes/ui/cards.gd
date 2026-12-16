class_name Cards
extends RefCounted
## Card-shaped pieces of the "Juego de ovejas y perros pastores" proposal, drawn in code (render only): cream header cards
## with a hard drop shadow, the lane cards of the bench, the sheep and gear icons. Sizes are proposal pixels x Kit.SCALE.

const S := Kit.SCALE
const BORDER := 3.0 * S
const SHADOW := 5.0 * S
const LANE_CARD := Color("F3DDA8")

static func _box(ci: CanvasItem, rect: Rect2, fill: Color, border: Color, border_w: float, radii: Vector4) -> void:
	var s := StyleBoxFlat.new()
	s.bg_color = fill
	s.border_color = border
	s.set_border_width_all(int(round(border_w)))
	s.corner_radius_top_left = int(round(radii.x))
	s.corner_radius_top_right = int(round(radii.y))
	s.corner_radius_bottom_right = int(round(radii.z))
	s.corner_radius_bottom_left = int(round(radii.w))
	ci.draw_style_box(s, rect)

# Cream card: 3px ink border, radius 18, drop shadow 0 5px rgba(32,48,58,.35) (header cards of the proposal).
static func card(ci: CanvasItem, rect: Rect2, fill := Kit.CREMA, radius := 18.0 * S) -> void:
	var r := Vector4(radius, radius, radius, radius)
	_box(ci, Rect2(rect.position + Vector2(0, SHADOW), rect.size), Color(Kit.TINTA, 0.35), Color(0, 0, 0, 0), 0.0, r)
	_box(ci, rect, fill, Kit.TINTA, BORDER, r)

# Lane card of the bench: sand fill, ink border, radius 6 on top and 18 below, inset shadow 8px at the top.
static func lane_card(ci: CanvasItem, rect: Rect2) -> void:
	_box(ci, rect, LANE_CARD, Kit.TINTA, BORDER, Vector4(6.0 * S, 6.0 * S, 18.0 * S, 18.0 * S))
	_box(ci, Rect2(rect.position + Vector2(BORDER, BORDER), Vector2(rect.size.x - 2.0 * BORDER, 8.0 * S)),
		Color(Kit.TINTA, 0.18), Color(0, 0, 0, 0), 0.0, Vector4(3.0 * S, 3.0 * S, 0, 0))

# Outline only (halo around a card), `grow` px outside `rect`.
static func ring(ci: CanvasItem, rect: Rect2, col: Color, width: float, grow: float, radius: float) -> void:
	var s := StyleBoxFlat.new()
	s.draw_center = false
	s.border_color = col
	s.set_border_width_all(int(round(width)))
	s.set_corner_radius_all(int(round(radius)))
	ci.draw_style_box(s, rect.grow(grow))

# Dark ellipse/disc helpers for the icons: an ellipse is a unit circle under a scale transform.
static func _ellipse(ci: CanvasItem, c: Vector2, rx: float, ry: float, col: Color) -> void:
	ci.draw_set_transform(c, 0.0, Vector2(rx, ry))
	ci.draw_circle(Vector2.ZERO, 1.0, col)
	ci.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

# Sheep head of the OVEJAS card (the proposal's 52x52 svg, centred on `c`, `scl` px per svg unit).
static func sheep_icon(ci: CanvasItem, c: Vector2, scl: float) -> void:
	ci.draw_circle(c, 24.0 * scl, Color("D9EFC0"))
	for p in [Vector2(-8, -7), Vector2(5, -9), Vector2(-11, 5), Vector2(0, 9), Vector2(10, 3)]:
		ci.draw_circle(c + p * scl, 10.0 * scl, Kit.TINTA)   # r 9 + a 2-unit stroke
		ci.draw_circle(c + p * scl, 8.0 * scl, Color.WHITE)
	ci.draw_circle(c, 11.0 * scl, Color.WHITE)
	_ellipse(ci, c + Vector2(6, 2) * scl, 9.0 * scl, 10.0 * scl, Color("34444F"))
	ci.draw_circle(c + Vector2(3, 0) * scl, 2.0 * scl, Color.WHITE)
	ci.draw_circle(c + Vector2(10, 0) * scl, 2.0 * scl, Color.WHITE)

# Settings gear of the proposal (28x28 svg: eight teeth and a ring), dark ink, centred on `c`.
static func gear_icon(ci: CanvasItem, c: Vector2, scl: float) -> void:
	var tooth := StyleBoxFlat.new()
	tooth.bg_color = Kit.TINTA
	tooth.set_corner_radius_all(int(round(1.5 * scl)))
	for i in 8:
		ci.draw_set_transform(c, i * TAU / 8.0, Vector2.ONE)
		ci.draw_style_box(tooth, Rect2(Vector2(-2.6, -13.0) * scl, Vector2(5.2, 7.0) * scl))
	ci.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
	ci.draw_arc(c, 7.0 * scl, 0.0, TAU, 48, Kit.TINTA, 5.0 * scl, true)
