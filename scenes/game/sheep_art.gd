class_name SheepArt
extends RefCounted
## One sheep of the kit (Kit.art("sheep", colour): colour + symbol, face to the right). Facing is a horizontal flip, never a
## rotation. Render only; shared by the field and the menu screens.

const SIZE := 56.0                # texture units (viewBox -28..28, sheep centred)
const FIELD_PX := 68.0            # px on the field (the sim keeps its 28 px minimum distance; the proposal draws ~81)
const FIELD_SCALE := FIELD_PX / SIZE

# `face` > 0 looks right, < 0 left. `bob` lifts the sheep (walk), `scale` multiplies FIELD_PX.
# The flip is a mirrored transform: a negative-width rect would draw displaced.
static func draw_team(ci: CanvasItem, pos: Vector2, colour: String, face: float, bob := 0.0, scale := 1.0) -> void:
	var size := SIZE * FIELD_SCALE * scale
	ci.draw_set_transform(pos, 0.0, Vector2(flip_scale(face), 1.0))
	ci.draw_texture_rect(Kit.art("sheep", colour), local_rect(size, bob), false)
	ci.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

# Mirror factor of `face`: 1 right, -1 left (a mirrored transform, never a negative-width rect).
static func flip_scale(face: float) -> float:
	return 1.0 if face >= 0.0 else -1.0

# Centred local rect of a `size` px sheep, lifted `bob` px (walk cycle).
static func local_rect(size: float, bob: float) -> Rect2:
	return Rect2(Vector2(-size * 0.5, -size * 0.5 - bob), Vector2(size, size))

# Menu-screen compatible: `wool` is a team colour (optionally lightened); the team with the nearest colour is drawn,
# facing right unless `heading` points left.
static func draw(ci: CanvasItem, pos: Vector2, heading: float, wool: Color, bob := 0.0, scale := Vector2.ONE) -> void:
	var best := "coral"
	var best_d := INF
	for c in Palette.COLOURS:
		var d := Vector3(wool.r - Palette.COLOURS[c].r, wool.g - Palette.COLOURS[c].g, wool.b - Palette.COLOURS[c].b).length()
		if d < best_d:
			best_d = d
			best = c
	draw_team(ci, pos, best, cos(heading), bob, scale.x)
