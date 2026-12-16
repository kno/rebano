class_name GateArt
extends RefCounted
## Wooden lane gates of the bench (the strip above the dog cards in the proposal, here uncoloured wood as the user asked):
## two leaves hinged to the lane's posts with a latch post in the middle. A gate is open while its lane's dog is out.
## Render only: the sim is never touched, the animation runs on frame time.

const S := Kit.SCALE
const OPEN_TIME := 0.25                  # seconds to open or close
const OPEN_ANGLE := deg_to_rad(105.0)    # leaves swing up and outwards, as in the proposal
const WOOD := Color("C9955F")
const WOOD_LIGHT := Color("D89A5E")
const RAIL := Color("B57B48")
const LEAF := Vector2(43.0 * S, 34.0 * S)
const LEAF_Y := 643.0 * S
const POST := Vector2(14.0 * S, 46.0 * S)
const POST_Y := 638.0 * S
const RAIL_Y := 654.0 * S
const RAIL_H := 12.0 * S

# True when the lane's gate must be open: the dog out on the field (snapshot "active") came from that lane.
static func is_open(snap: Dictionary, dogs: Array, lane: int) -> bool:
	if snap.is_empty():
		return false
	var a: int = snap["active"]
	return a >= 0 and a < dogs.size() and dogs[a].lane == lane

# Openness (0 closed .. 1 open) after `delta` seconds heading to `target`.
static func step(openness: float, target: float, delta: float) -> float:
	return move_toward(openness, target, delta / OPEN_TIME)

# Leaf angle for an openness (eased).
static func angle(openness: float) -> float:
	return OPEN_ANGLE * smoothstep(0.0, 1.0, openness)

# Full strip: rail across the width, then a gate per lane (`lefts` = card x of each lane) and the posts between them.
static func draw_strip(ci: CanvasItem, lefts: Array, openness: Array) -> void:
	var rail := StyleBoxFlat.new()
	rail.bg_color = RAIL
	rail.border_color = Kit.TINTA
	rail.border_width_top = int(round(3.0 * S))
	rail.border_width_bottom = int(round(3.0 * S))
	ci.draw_style_box(rail, Rect2(0, RAIL_Y, 720.0, RAIL_H))
	for l in lefts.size():
		_draw_gate(ci, lefts[l], openness[l])
	for l in lefts.size():
		_post(ci, lefts[l] - 9.0 * S)
	_post(ci, lefts[lefts.size() - 1] + 83.0 * S)

static func _post(ci: CanvasItem, x: float) -> void:
	_plank(ci, Rect2(x, POST_Y, POST.x, POST.y), 7.0 * S, false)

static func _plank(ci: CanvasItem, rect: Rect2, radius: float, stripes: bool) -> void:
	var s := StyleBoxFlat.new()
	s.bg_color = WOOD if stripes else WOOD_LIGHT
	s.border_color = Kit.TINTA
	s.set_border_width_all(int(round(3.0 * S)))
	s.set_corner_radius_all(int(round(radius)))
	ci.draw_style_box(s, rect)
	if stripes:   # plank joints: 2px lines every 14px
		var inner := rect.grow(-3.0 * S)
		var x := 12.0 * S
		while x + 2.0 * S <= inner.size.x:
			ci.draw_rect(Rect2(inner.position + Vector2(x, 0), Vector2(2.0 * S, inner.size.y)), Color(Kit.TINTA, 0.28))
			x += 14.0 * S

# One gate: left leaf hinged at its left edge, right leaf at its right edge, latch post over the join.
static func _draw_gate(ci: CanvasItem, left: float, openness: float) -> void:
	var a := angle(openness)
	_leaf(ci, Vector2(left + 1.0 * S, LEAF_Y + LEAF.y / 2.0), -a, false)
	_leaf(ci, Vector2(left + 87.0 * S, LEAF_Y + LEAF.y / 2.0), a, true)
	var mid := left + 44.0 * S
	_plank(ci, Rect2(mid - 4.0 * S, LEAF_Y - 3.0 * S, 8.0 * S, 40.0 * S), 3.0 * S, false)

# A leaf rotated by `rot` around its hinge at `pivot` (the middle of its outer edge); `mirror` hangs it to the left of the hinge.
static func _leaf(ci: CanvasItem, pivot: Vector2, rot: float, mirror: bool) -> void:
	ci.draw_set_transform(pivot, rot, Vector2.ONE)
	var x0 := -LEAF.x if mirror else 0.0
	var rect := Rect2(x0, -LEAF.y / 2.0, LEAF.x, LEAF.y)
	var shadow := StyleBoxFlat.new()
	shadow.bg_color = Color(Kit.TINTA, 0.35)
	shadow.set_corner_radius_all(int(round(7.0 * S)))
	ci.draw_style_box(shadow, Rect2(rect.position + Vector2(0, 5.0 * S), rect.size))
	_plank(ci, rect, 7.0 * S, true)
	var hx := x0 + (3.0 * S if not mirror else LEAF.x - 9.0 * S)   # hinge plates on the outer edge
	for y in [-LEAF.y / 2.0 + 4.0 * S, LEAF.y / 2.0 - 12.0 * S]:
		var plate := StyleBoxFlat.new()
		plate.bg_color = Kit.TINTA
		plate.set_corner_radius_all(int(round(2.0 * S)))
		ci.draw_style_box(plate, Rect2(hx, y, 6.0 * S, 8.0 * S))
		ci.draw_circle(Vector2(hx + 3.0 * S, y + 4.0 * S), 1.3 * S, Kit.CREMA)
	ci.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
