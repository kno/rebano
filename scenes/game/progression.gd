class_name Progression
extends RefCounted
## Which level comes next. Pure (no nodes) so it can be tested.

# Level index after the overlay button: a win advances (the last wraps to the first,
# an out-of-list level (-1) goes to the first), a loss retries the same level.
static func next_level(index: int, won: bool) -> int:
	return Levels.next_index(index) if won else index

static func is_last(index: int) -> bool:
	return index == Levels.PATHS.size() - 1

# Starting index for a --level path: "" = no override (first level), -1 = a path outside the list.
static func start_index(path: String) -> int:
	return 0 if path == "" else Levels.PATHS.find(path)
