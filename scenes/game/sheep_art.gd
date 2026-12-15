class_name SheepArt
extends RefCounted
## Draws one sheep seen from above (+x is the heading): wool = tinted cloud of circles, dark head and
## ears, four legs with a walk bob. Render only; shared by the field and the menu screens.

const PUFFS := [Vector2(-8, 0), Vector2(-3, 8), Vector2(-3, -8), Vector2(4, 8), Vector2(4, -8),
	Vector2(6, 0), Vector2(-9, 7), Vector2(-9, -7)]

static func draw(ci: CanvasItem, pos: Vector2, heading: float, wool: Color, bob := 0.0, scale := Vector2.ONE) -> void:
	ci.draw_set_transform(pos, heading, scale)
	for k in 4:
		var lx := 6.0 if k < 2 else -6.0
		var ly := 9.0 if k % 2 == 0 else -9.0
		var off := bob if (k == 0 or k == 3) else -bob
		ci.draw_circle(Vector2(lx + off, ly * 1.12), 3.6, Palette.OUTLINE)
	ci.draw_circle(Vector2(14.5, 0), 7.0, Palette.OUTLINE)
	ci.draw_circle(Vector2(11.5, 7.5), 3.4, Color(0.3, 0.2, 0.2))
	ci.draw_circle(Vector2(11.5, -7.5), 3.4, Color(0.3, 0.2, 0.2))
	ci.draw_circle(Vector2(17.5, 2.6), 1.3, Color.WHITE)
	ci.draw_circle(Vector2(17.5, -2.6), 1.3, Color.WHITE)
	for pf in PUFFS:
		ci.draw_circle(pf, 7.2, wool.darkened(0.4))
	ci.draw_circle(Vector2(-1, 0), 11.0, wool.darkened(0.4))
	for pf in PUFFS:
		ci.draw_circle(pf, 5.8, wool)
	ci.draw_circle(Vector2(-1, 0), 9.6, wool)
	ci.draw_circle(Vector2(-3, -3), 4.5, wool.lightened(0.35))
	ci.draw_circle(Vector2(3, 4), 3.0, wool.lightened(0.2))
	ci.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
