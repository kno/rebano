class_name LevelDef
extends Resource
## A level as plain data (saved as levels/*.tres). `to_sim_def()` builds the Dictionary LevelSim takes.
## sheep: [{id: int, colour: String, pos: Vector2}], pens: [{colour, capacity: int, position: Vector2}],
## dogs: [{colour, lane: int, gate: Vector2}] (a dog herds one sheep). Within a lane the array order is the queue order
## (first = front, the only one that can be tapped).
## hedges: axis-aligned Rect2 in field coordinates, inside the field: block a dog's sight and are solid (none by default).
## mud: axis-aligned Rect2 in field coordinates, inside the field: slow the sheep whose centre is inside (velocity
## halved per step, Flock); mud never blocks sight or movement (none by default).
## gates: [{rect: Rect2, on: String}] door segments that start closed (they block sight and movement like a hedge) and
## open on "release:<colour>" (a dog of that colour is released) or "ticks:<n>" (the sim tick reaches n); an opened
## gate stops blocking (LevelSim).
## stones / whistles: power-up charges per level (LevelSim.throw_stone / LevelSim.whistle); none by default.

@export var title := ""
@export var field := Rect2(70, 130, 580, 940)
@export var seed := 1
@export var sheep: Array[Dictionary] = []
@export var pens: Array[Dictionary] = []
@export var dogs: Array[Dictionary] = []
@export var hedges: Array[Rect2] = []
@export var mud: Array[Rect2] = []   # rects that slow the sheep whose centre is inside; never solid (LevelSim)
@export var jumps := 0   # jump power-up charges: arming one lets the next released dog leap over one hedge
@export var gates: Array[Dictionary] = []   # [{rect: Rect2, on: String}] doors opened by a release colour or a tick count
@export var stones := 0    # power-up: stone throws per level (LevelSim.throw_stone)
@export var whistles := 0   # power-up: whistle recalls per level (LevelSim.whistle)

func to_sim_def() -> Dictionary:
	var sim_pens: Array[Pen] = []
	for p in pens:
		sim_pens.append(Pen.new(p["colour"], p["capacity"], p["position"]))
	var sim_dogs: Array[Dog] = []
	for d in dogs:
		sim_dogs.append(Dog.new(d["colour"], 1, d["gate"], d.get("lane", 0)))
	return {"field": field, "seed": seed, "sheep": sheep.duplicate(true), "pens": sim_pens, "dogs": sim_dogs, "hedges": hedges.duplicate(), "mud": mud.duplicate(), "jumps": jumps, "gates": gates.duplicate(true), "stones": stones, "whistles": whistles}
