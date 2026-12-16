extends GdUnitTestSuite

const TMP := "user://settings_test.cfg"

func _exit_test() -> void:
	DirAccess.remove_absolute(ProjectSettings.globalize_path(TMP))

func test_missing_file_defaults_to_enabled() -> void:
	assert_bool(Settings.load_vibration("user://does_not_exist_settings.cfg")).is_true()

func test_round_trip() -> void:
	Settings.save_vibration(false, TMP)
	assert_bool(Settings.load_vibration(TMP)).is_false()
	Settings.save_vibration(true, TMP)
	assert_bool(Settings.load_vibration(TMP)).is_true()

func test_corrupt_file_defaults_to_enabled() -> void:
	var f := FileAccess.open(TMP, FileAccess.WRITE)
	f.store_string("not a config file {{{")
	f.close()
	assert_bool(Settings.load_vibration(TMP)).is_true()

func test_non_bool_value_defaults_to_enabled() -> void:
	var cfg := ConfigFile.new()
	cfg.set_value(Settings.SECTION, Settings.KEY_VIBRATION, "maybe")
	cfg.save(TMP)
	assert_bool(Settings.load_vibration(TMP)).is_true()
