/** Functions of the program where the chip stops for a moment, because the bus does not tell how many bytes the program wants to read. The numbers are those of watch() in chip.c. */
export const WATCHED = { R_IIC_MASTER_Read: 1, R_SCI_I2C_Read: 1 };
