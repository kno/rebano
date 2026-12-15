class_name Dog
extends RefCounted
## A sheepdog on the bench: plain data. `gate` is its entry point on the field edge.

var colour: String
var capacity: int
var gate: Vector2

func _init(p_colour: String, p_capacity: int, p_gate: Vector2) -> void:
	colour = p_colour
	capacity = p_capacity
	gate = p_gate
