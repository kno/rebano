class_name Levels
extends RefCounted
## Ordered list of the handmade levels (progression order).

const PATHS: Array[String] = [
	"res://levels/level_01.tres", "res://levels/level_02.tres", "res://levels/level_03.tres",
	"res://levels/level_04.tres", "res://levels/level_05.tres", "res://levels/level_06.tres",
	"res://levels/level_07.tres", "res://levels/level_08.tres", "res://levels/level_09.tres",
	"res://levels/level_10.tres",
	"res://levels/level_11.tres", "res://levels/level_12.tres", "res://levels/level_13.tres",
	"res://levels/level_14.tres", "res://levels/level_15.tres", "res://levels/level_16.tres",
	"res://levels/level_17.tres", "res://levels/level_18.tres", "res://levels/level_19.tres",
	"res://levels/level_20.tres", "res://levels/level_21.tres", "res://levels/level_22.tres",
]

# Index after `i`; the last level wraps to the first. -1 (a level outside the list) goes to the first.
static func next_index(i: int) -> int:
	return (i + 1) % PATHS.size()
