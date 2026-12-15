class_name Sheep
extends RefCounted
## One sheep: plain data owned and advanced by Flock.

var id: int
var colour: String
var position: Vector2
var velocity: Vector2 = Vector2.ZERO

func _init(p_id: int, p_colour: String, p_position: Vector2) -> void:
	id = p_id
	colour = p_colour
	position = p_position
