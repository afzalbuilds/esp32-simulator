// Blynk writes one empty function for each virtual pin and lets the sketch replace it. It uses a way that the compiler of a Mac
// does not have. This says the same in another way: a function that does nothing and may be replaced. One thing is
// different on a Mac: BLYNK_WRITE_DEFAULT() is not called for a pin without a function.
#if defined(__APPLE__) && defined(__cplusplus)
#include <Arduino.h>
#define alias(name) weak)) {} extern int simNothing __attribute__((unused
#endif
