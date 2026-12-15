extends SceneTree
## Mide el ritmo de las salidas del nivel del sandbox: ticks y ovejas guardadas por salida.
## Uso: godot --headless -s tools/measure_pace.gd
const ORDERS := [[0, 1, 2, 3, 4], [4, 3, 2, 1, 0], [1, 0, 2, 4, 3], [2, 0, 1, 3, 4]]

func _init() -> void:
	var sb := load("res://scenes/sandbox/sandbox.gd")
	var all_ticks := 0
	var all_penned := 0
	var outings := 0
	var worst := 0
	for order in ORDERS:
		var sim := LevelSim.new(sb.level_def())
		var row := []
		for i in order:
			if sim.status() != LevelSim.PLAYING:
				break
			var before: int = sim.snapshot()["penned_total"]
			var t0: int = sim.snapshot()["ticks"]
			var r := sim.act(i)
			if not r["accepted"]:
				continue
			sim.run_to_rest()
			var ticks: int = sim.snapshot()["ticks"] - t0
			var penned: int = sim.snapshot()["penned_total"] - before
			row.append("%d:%dt/%dp" % [i, ticks, penned])
			all_ticks += ticks
			all_penned += penned
			outings += 1
			worst = maxi(worst, ticks)
		print("order ", order, " -> ", row, " status=", sim.status())
	print("MEDIA: %.0f ticks (%.1f s a 60 fps) por salida, %.2f ovejas/salida; peor %d ticks (%.1f s); salidas=%d penned=%d" % [
		float(all_ticks) / outings, float(all_ticks) / outings / 60.0, float(all_penned) / outings, worst, worst / 60.0, outings, all_penned])
	quit()
