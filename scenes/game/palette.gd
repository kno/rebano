class_name Palette
extends RefCounted
## Colours shared by the game views (render only). Team colours and ink come from the visual kit (Kit).

const COLOURS := {
	"coral": Kit.ROJO,
	"sky": Kit.AZUL,
	"lime": Kit.VERDE,
}
const BG := Kit.PRADERA
const BENCH_BG := Kit.MADERA
const GRASS := Color("8fbf82")
const FLOWER_PINK := Color("ff988a")
const FLOWER_YELLOW := Color("ffd66b")
const FLOWER_WHITE := Color(0.98, 0.97, 0.94)
const OUTLINE := Kit.TINTA
const INK := Kit.TINTA
