class_name Pen
extends RefCounted
## The pen of one colour: plain data. `position` is its opening on the field edge.

var colour: String
var capacity: int
var position: Vector2

func _init(p_colour: String, p_capacity: int, p_position: Vector2) -> void:
	colour = p_colour
	capacity = p_capacity
	position = p_position
