class_name DogArt
extends RefCounted
## Sheepdog of the kit with its coloured cushion (Kit.art("dog", colour)), shared by the field and the bench (render only).

const WIDTH := 100.0              # texture units (viewBox 0 -2 100 82)
const HEIGHT := 82.0
const CENTRE := Vector2(50.0, 39.0)   # the point drawn at `pos`: body centre

# `dir` 1 faces right, -1 left; `scl` px per unit. `grey` tints a dog that cannot go out. `gait` (radians) bobs it while running.
static func draw(ci: CanvasItem, pos: Vector2, dir: float, scl: float, colour: String, grey := false, gait := 0.0) -> void:
	var sx := scl * (1.0 if dir >= 0.0 else -1.0)
	var top_left := pos + Vector2(-CENTRE.x * sx, -CENTRE.y * scl - absf(sin(gait)) * 2.5 * scl)
	ci.draw_texture_rect(Kit.art("dog", colour), Rect2(top_left, Vector2(WIDTH * sx, HEIGHT * scl)), false,
		Color(0.6, 0.6, 0.6, 1.0) if grey else Color.WHITE)
