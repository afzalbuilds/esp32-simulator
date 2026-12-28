// The library TFT_eSPI asks for a file with this name to get its settings, and after that it chooses the driver for its chip.
// The settings may ask which chip it is, as on a real board. The driver must not know it, see compat/TFT_eSPI.h.
#include_next <User_Setup_Select.h>
#include "../compat/chip_off.h"
