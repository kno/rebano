class_name DogArt
extends RefCounted
## Border-collie drawing shared by the field and the bench (render only).

static func draw(ci: CanvasItem, pos: Vector2, dir: float, scl: float, colour: Color, grey := false, gait := 0.0) -> void:
	var dark := Color(0.12, 0.12, 0.15)
	var white := Color(0.97, 0.97, 0.97)
	var coll := colour
	if grey:
		dark = Color(0.45, 0.45, 0.47)
		white = Color(0.8, 0.8, 0.8)
		coll = Color(0.6, 0.6, 0.6)
	ci.draw_set_transform(pos, 0.0, Vector2(dir * scl, scl))
	ci.draw_polyline(PackedVector2Array([Vector2(-22, -2), Vector2(-33, -8), Vector2(-39, 2)]), dark, 6.0)
	ci.draw_circle(Vector2(-39, 2), 3.5, white)
	var leg_i := 0
	for lx in [-15.0, -8.0, 12.0, 19.0]:
		var sw := sin(gait + float(leg_i) * 2.1) * 2.5
		ci.draw_line(Vector2(lx + sw, 4), Vector2(lx + sw, 18), dark, 5.0)
		ci.draw_circle(Vector2(lx + sw, 18), 3.2, white)
		leg_i += 1
	for bx in [-13.0, 0.0, 13.0]:
		ci.draw_circle(Vector2(bx, 0), 11.5, dark)
	ci.draw_circle(Vector2(17, 4), 7.0, white)
	ci.draw_line(Vector2(19, -6), Vector2(26, -12), dark, 11.0)
	ci.draw_circle(Vector2(26, -13), 9.5, dark)
	ci.draw_colored_polygon(PackedVector2Array([Vector2(17, -17), Vector2(21, -30), Vector2(28, -19)]), dark.lightened(0.15))
	ci.draw_circle(Vector2(33, -9), 5.5, white)
	ci.draw_circle(Vector2(37, -10), 2.6, Color.BLACK)
	ci.draw_circle(Vector2(27, -15), 2.3, white)
	ci.draw_circle(Vector2(27.6, -15), 1.1, Color.BLACK)
	ci.draw_line(Vector2(17.5, -6), Vector2(23.5, 0), coll, 5.0)
	ci.draw_line(Vector2(17.5, -6), Vector2(23.5, 0), Palette.OUTLINE, 1.0)
	ci.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
