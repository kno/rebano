extends SceneTree
## Validates a level: plays every dog order and reports how many win.
## Uso: godot --headless -s tools/validate.gd -- levels/level_01.tres [--seeds N] [--list]
## Exit: 0 solvable, 1 not solvable, 2 bad input.

func _init() -> void:
	quit(run(OS.get_cmdline_user_args()))

static func run(args: PackedStringArray) -> int:
	var path := ""
	var seeds := 1
	var list := false
	var i := 0
	while i < args.size():
		var a := args[i]
		if a == "--list":
			list = true
		elif a == "--seeds" and i + 1 < args.size() and args[i + 1].is_valid_int() and int(args[i + 1]) >= 1:
			i += 1
			seeds = int(args[i])
		elif not a.begins_with("--") and path == "":
			path = a
		else:
			return _usage("bad argument: " + a)
		i += 1
	if path == "":
		return _usage("missing level path")
	var def = load(path) if ResourceLoader.exists(path) else null
	if not def is LevelDef:
		return _usage("not a LevelDef: " + path)
	if def.dogs.size() > LevelValidator.MAX_DOGS:
		return _usage("too many dogs (max %d)" % LevelValidator.MAX_DOGS)
	var r := LevelValidator.new().validate(def, {"seeds": seeds})
	print("Level: %s (%s)" % [def.title, path])
	print("Dogs: %d  orders: %d  won: %d (%.1f%%)  solvable: %s" % [
		r["dogs"], r["orders_total"], r["orders_won"], r["win_ratio"] * 100.0, r["solvable"]])
	print("Example winning order: ", r["example_order"] if r["solvable"] else "none")
	print("Wins by first dog: ", r["wins_by_first_dog"])
	if seeds > 1:
		print("Seeds: %d  won per seed: %s  sensitive orders: %d (%.1f%%)" % [
			seeds, r["won_by_seed"], r["sensitive_orders"], r["sensitive_ratio"] * 100.0])
	print("Outings simulated: %d  elapsed: %d ms" % [r["outings"], r["elapsed_ms"]])
	if list:
		for row in r["orders"]:
			print("%s  %s  penned=%d%s" % [row["order"], "WIN " if row["won"] else "LOSE", row["penned"],
				"  sensitive" if row.get("sensitive", false) else ""])
	return 0 if r["solvable"] else 1

static func _usage(msg: String) -> int:
	printerr("error: ", msg, "\nusage: godot --headless -s tools/validate.gd -- <level.tres> [--seeds N] [--list]")
	return 2
