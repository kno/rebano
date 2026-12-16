extends SceneTree
## Measures the fastest competent play per level: plays the validator's example winning order,
## waiting for each dog to come back before releasing the next one (a human pace).
## Prints the minimum game seconds (60 fps ticks) from the first release to the win.
## Uso: godot --headless -s tools/calibrate_stars.gd

func _init() -> void:
	var rows := []
	for i in Levels.PATHS.size():
		var def = load(Levels.PATHS[i])
		var r := LevelValidator.new().validate(def)
		var order: Array = r["example_order"]
		var sim := LevelSim.new(def.to_sim_def())
		var t0 := -1
		for d in order:
			var res := sim.act(d)
			if not res["accepted"]:
				continue
			if t0 < 0:
				t0 = sim.snapshot()["ticks"]
			sim.run_to_rest()
		var secs := float(sim.snapshot()["ticks"] - t0) / 60.0
		rows.append([i + 1, def.dogs.size(), def.sheep.size(), secs, sim.status()])
		print("nivel %2d  perros=%d  ovejas=%d  minimo=%6.1f s  (%s)" % [i + 1, def.dogs.size(), def.sheep.size(), secs, sim.status()])
	quit()