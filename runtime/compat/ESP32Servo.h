// On the ESP32-S3 this library gives its number to the chip as it is. So it wants the GPIO, also on a board where a sketch writes other numbers.
#ifdef SIM_LIBRARY_ESP32Servo
#define SIM_RAW_PINS
#endif
