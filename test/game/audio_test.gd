extends GdUnitTestSuite
## The Audio autoload: CC0 streams load, the music bed loops, the buses exist and the slider
## volumes round-trip through the tolerant user:// save.

func test_every_sfx_stream_loads_and_the_music_loops() -> void:
	for name in Audio.SFX_PATHS:
		assert_bool((load(Audio.SFX_PATHS[name]) as AudioStream) != null).is_true()
	var music := load(Audio.MUSIC_PATH) as AudioStreamOggVorbis
	assert_bool(music.loop).is_true()

func test_mix_buses_exist() -> void:
	assert_int(AudioServer.get_bus_index("Music")).is_greater_equal(0)
	assert_int(AudioServer.get_bus_index("SFX")).is_greater_equal(0)

func test_slider_volumes_round_trip_through_the_save() -> void:
	Audio.set_music_volume(0.35)
	assert_float(Audio.music_volume()).is_equal_approx(0.35, 0.001)
	Audio.set_sfx_volume(1.0)
	assert_float(Audio.sfx_volume()).is_equal_approx(1.0, 0.001)
	Audio.set_music_volume(Audio.DEFAULT_VOLUME)   # leave the user's file at the default
	Audio.set_sfx_volume(Audio.DEFAULT_VOLUME)