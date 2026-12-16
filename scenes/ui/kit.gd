class_name Kit
extends RefCounted
## Visual kit of the "Juego de ovejas y perros pastores" proposal (design/propuesta-ovejas/): exact palette, bundled fonts
## and art loaders. Render only; the simulation never reads it.

const PRADERA := Color("A0D36B")
const ARBUSTO := Color("1F6B37")
const MADERA := Color("8A5A34")
const CREMA := Color("FFF6DF")
const ACENTO := Color("FFCB3D")
const TINTA := Color("20303A")
const ROJO := Color("F2645A")
const AZUL := Color("3DA9F0")
const VERDE := Color("72C733")
# Darker tone of each team (pen rails, counter symbol).
const ROJO_OSC := Color("B5362F")
const AZUL_OSC := Color("1B6CA8")
const VERDE_OSC := Color("43801C")

const SCALE := 720.0 / 390.0            # proposal pixels -> game pixels (the proposal is 390x844)
const FONT_TITLE := "res://assets/fonts/Fredoka-Variable.ttf"
const FONT_TEXT := "res://assets/fonts/Nunito-Variable.ttf"

# Sim colour name -> proposal team: art file suffix, symbol, colours.
const TEAMS := {
	"coral": {"art": "red", "symbol": "circle", "main": ROJO, "dark": ROJO_OSC},
	"sky": {"art": "blue", "symbol": "square", "main": AZUL, "dark": AZUL_OSC},
	"lime": {"art": "green", "symbol": "triangle", "main": VERDE, "dark": VERDE_OSC},
}

static var _fonts := {}
static var _textures := {}

# Fredoka at `weight` (500 Medium, 600 SemiBold, 700 Bold): titles and numbers.
static func title_font(weight := 600) -> Font:
	return _font(FONT_TITLE, weight)

# Nunito at `weight` (600 SemiBold, 800 ExtraBold): text.
static func text_font(weight := 600) -> Font:
	return _font(FONT_TEXT, weight)

static func _font(path: String, weight: int) -> Font:
	var key := "%s@%d" % [path, weight]
	if not _fonts.has(key):
		var f := FontVariation.new()
		f.base_font = load(path)
		f.variation_opentype = {"weight": weight}
		_fonts[key] = f
	return _fonts[key]

# Imported SVG texture of `kind` ("sheep", "dog", "pen") for the sim colour name; kind alone for team-less art ("hedge_long", "hedge_round", "meadow").
static func art(kind: String, colour := "") -> Texture2D:
	var file := kind if colour == "" else "%s_%s" % [kind, TEAMS[colour]["art"]]
	if not _textures.has(file):
		_textures[file] = load("res://assets/art/%s.svg" % file)
	return _textures[file]

# Team symbol (circle / square / triangle) centred on `pos`, `size` px wide.
static func draw_symbol(ci: CanvasItem, symbol: String, pos: Vector2, size: float, col: Color) -> void:
	var r := size * 0.5
	match symbol:
		"circle":
			ci.draw_circle(pos, r * 0.85, col)
		"square":
			ci.draw_rect(Rect2(pos - Vector2(r, r) * 0.8, Vector2(r, r) * 1.6), col)
		"triangle":
			var pts := PackedVector2Array([pos + Vector2(0, -r), pos + Vector2(r, r * 0.75), pos + Vector2(-r, r * 0.75)])
			ci.draw_colored_polygon(pts, col)
			ci.draw_polyline(pts + PackedVector2Array([pts[0]]), col, size * 0.13, true)

# Cream pill with a dark outline and a hard drop shadow, as the proposal's counters.
static func draw_pill(ci: CanvasItem, rect: Rect2) -> void:
	var s := StyleBoxFlat.new()
	s.set_corner_radius_all(int(rect.size.y / 2.0))
	s.bg_color = Color(TINTA.r, TINTA.g, TINTA.b, 0.3)
	ci.draw_style_box(s, Rect2(rect.position + Vector2(0, 3.0 * SCALE), rect.size))
	s = StyleBoxFlat.new()
	s.set_corner_radius_all(int(rect.size.y / 2.0))
	s.bg_color = CREMA
	s.border_color = TINTA
	s.set_border_width_all(int(2.0 * SCALE))
	ci.draw_style_box(s, rect)
