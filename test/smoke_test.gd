extends GdUnitTestSuite

func test_viewport_is_portrait_720x1558() -> void:
	assert_int(ProjectSettings.get_setting("display/window/size/viewport_width")).is_equal(720)
	assert_int(ProjectSettings.get_setting("display/window/size/viewport_height")).is_equal(1558)

func test_main_scene_loads() -> void:
	var path: String = ProjectSettings.get_setting("application/run/main_scene")
	assert_str(path).is_equal("res://scenes/main.tscn")
	assert_object(load(path)).is_instanceof(PackedScene)
