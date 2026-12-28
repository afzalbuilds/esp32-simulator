// For libraries that must not know that they are on an ESP32. chip_on.h brings the words back.
#pragma push_macro("ESP32")
#pragma push_macro("ARDUINO_ARCH_ESP32")
#pragma push_macro("ARDUINO_ESP32_DEV")
#pragma push_macro("CONFIG_IDF_TARGET_ESP32")
#pragma push_macro("CONFIG_IDF_TARGET_ESP32C3")
#pragma push_macro("CONFIG_IDF_TARGET_ESP32S3")
#pragma push_macro("CONFIG_IDF_TARGET_ESP32C6")
#undef ESP32
#undef ARDUINO_ARCH_ESP32
#undef ARDUINO_ESP32_DEV
#undef CONFIG_IDF_TARGET_ESP32
#undef CONFIG_IDF_TARGET_ESP32C3
#undef CONFIG_IDF_TARGET_ESP32S3
#undef CONFIG_IDF_TARGET_ESP32C6
