static uint32_t usb_read(uint32_t at, int size) { return io_get(at, size); }
static void usb_write(uint32_t at, uint32_t x, int size) { io_put(at, x, size); }
static void usb_fire(void) {}
static void usb_restart(void) {}
