extends GdUnitTestSuite
## Visual kit: exact palette of the proposal, team = colour + symbol, bundled fonts and art.

func test_kit_palette_matches_the_proposal() -> void:
	assert_str(Kit.PRADERA.to_html(false).to_upper()).is_equal("A0D36B")
	assert_str(Kit.ARBUSTO.to_html(false).to_upper()).is_equal("1F6B37")
	assert_str(Kit.MADERA.to_html(false).to_upper()).is_equal("8A5A34")
	assert_str(Kit.CREMA.to_html(false).to_upper()).is_equal("FFF6DF")
	assert_str(Kit.ACENTO.to_html(false).to_upper()).is_equal("FFCB3D")
	assert_str(Kit.TINTA.to_html(false).to_upper()).is_equal("20303A")
	assert_str(Kit.ROJO.to_html(false).to_upper()).is_equal("F2645A")
	assert_str(Kit.AZUL.to_html(false).to_upper()).is_equal("3DA9F0")
	assert_str(Kit.VERDE.to_html(false).to_upper()).is_equal("72C733")

func test_game_palette_uses_the_kit() -> void:
	assert_object(Palette.COLOURS["coral"]).is_equal(Kit.ROJO)
	assert_object(Palette.COLOURS["sky"]).is_equal(Kit.AZUL)
	assert_object(Palette.COLOURS["lime"]).is_equal(Kit.VERDE)
	assert_object(Palette.BG).is_equal(Kit.PRADERA)
	assert_object(Palette.INK).is_equal(Kit.TINTA)

func test_each_team_has_its_symbol() -> void:
	assert_str(Kit.TEAMS["coral"]["symbol"]).is_equal("circle")
	assert_str(Kit.TEAMS["sky"]["symbol"]).is_equal("square")
	assert_str(Kit.TEAMS["lime"]["symbol"]).is_equal("triangle")

func test_art_loads_for_every_team_with_enough_resolution() -> void:
	for colour in Palette.COLOURS:
		for kind in ["sheep", "dog", "pen"]:
			var t := Kit.art(kind, colour)
			assert_object(t).is_not_null()
		# 56 units drawn at ~70 px: the 3x import is at least 2x the drawn size
		assert_int(Kit.art("sheep", colour).get_width()).is_greater_equal(150)
	assert_object(Kit.art("hedge_long")).is_not_null()
	assert_object(Kit.art("hedge_round")).is_not_null()

func test_fonts_load_and_the_weight_axis_applies() -> void:
	assert_object(Kit.title_font(600)).is_not_null()
	assert_float(Kit.title_font(700).get_string_size("Nivel 10", HORIZONTAL_ALIGNMENT_LEFT, -1, 40).x).is_greater(0.0)
	# Nunito's advances grow with weight: proves the variable axis is wired (Fredoka's advances do not change)
	var semi := Kit.text_font(600).get_string_size("OVEJAS", HORIZONTAL_ALIGNMENT_LEFT, -1, 40).x
	var extra := Kit.text_font(800).get_string_size("OVEJAS", HORIZONTAL_ALIGNMENT_LEFT, -1, 40).x
	assert_float(extra).is_greater(semi)
