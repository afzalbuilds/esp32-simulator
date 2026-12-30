/** Functions of the firmware where the chip stops for a moment, because it cannot see in another way what the program wants. The numbers are those of saw() in host.h. */
export const WATCHED = { i2c_read_blocking_until: 1, i2c_read_blocking: 1, i2c_read_burst_blocking: 1, i2c_read_timeout_per_char_us: 1, _Z6_probeihhi: 2 };
