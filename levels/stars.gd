class_name Stars
extends RefCounted
## Star rating by game time (user decision: "Por tiempo de partida"). Pure logic; the game times it.
## Thresholds calibrated with tools/calibrate_stars.gd: the fastest competent play (the validator's
## example order, one dog after another) needs ~0.7 s of simulation per dog plus the player's
## reflection. A margin of 4.5 s per dog (plus 5 s to start) gives 3 stars; a slower winning play
## (9 s per dog plus 12 s) gives 2; anything slower still wins with 1.

static func par(dogs: int) -> Dictionary:
	return {"three": 5.0 + 4.5 * dogs, "two": 12.0 + 9.0 * dogs}

# 3, 2 or 1 stars for `seconds` of game time on a level with `dogs` dogs.
static func for_time(seconds: float, dogs: int) -> int:
	var p := par(dogs)
	if seconds <= p["three"]:
		return 3
	if seconds <= p["two"]:
		return 2
	return 1