class_name Palette
extends RefCounted
## Colours shared by the game views (render only).

const COLOURS := {
	"coral": Color("ff7f6e"),
	"sky": Color("6ec1ff"),
	"lime": Color("a6e34f"),
}
const BG := Color("a8d89a")
const BENCH_BG := Color("8fbf82")
# Subtle per-level ground tones so each pasture reads differently while sheep
# and hedges stay high-contrast. Index by level.
const GROUNDS := [Color("a8d89a"), Color("b7dd92"), Color("9fd0a8"), Color("c9dc8e")]
const GRASS := Color("8fbf82")
const FLOWER_PINK := Color("ff988a")
const FLOWER_YELLOW := Color("ffd66b")
const FLOWER_WHITE := Color(0.98, 0.97, 0.94)
const OUTLINE := Color(0.13, 0.1, 0.1)
const INK := Color(0.1, 0.1, 0.1)
