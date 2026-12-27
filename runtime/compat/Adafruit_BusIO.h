// For single libraries. server/build.mjs reads the file with the name of the library's folder before everything else.
// Adafruit_BusIO writes the levels of the pins through a pointer when it makes SPI itself. The simulator cannot see each
// of these changes. So the library gets the way that it has for boards without such registers: digitalWrite().
#ifdef __cplusplus
#include <Arduino.h>
#include <SPI.h>
#ifndef __MBED__
#define __MBED__
#include <Adafruit_SPIDevice.h>
#undef __MBED__
#endif
#endif
