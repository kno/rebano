class_name Dog
extends RefCounted
## A sheepdog on the bench: plain data. `gate` is its entry point on the field edge. `lane` is the bench
## queue it waits in. A dog herds exactly one sheep: `capacity` is always 1 (the argument is kept only so
## older callers `Dog.new(colour, n, gate)` still compile; it is ignored).

var colour: String
var capacity := 1
var gate: Vector2
var lane := 0

func _init(p_colour: String, _p_capacity: int, p_gate: Vector2, p_lane := 0) -> void:
	colour = p_colour
	gate = p_gate
	lane = p_lane
