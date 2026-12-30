// The peripherals of one chip, connected to host.h. chip.c includes this file twice, once for each chip:
// S(type) is the type of the emulator for this chip, F(type, function) one of its functions, chip the chip.

// ---- pins ----
static inline S(GPIOPin)* N(pin)(int n) { return n < PINS ? chip->gpio[n] : 0; }
/** What the program has given this pin to: 5 is the program itself, 4 is PWM, 6 and more are the PIO blocks. */
static inline int N(use)(int n) { return n < PINS ? chip->gpio[n]->ctrl & 31 : 31; }
static void N(input)(int n, bool level) { S(GPIOPin)* p = chip->gpio[n]; if (p->rawInputValue != level) F(GPIOPin, setInputValue)(p, level); }
static void N(button)(bool level) { if (chip->qspi[1]->rawInputValue != level) F(GPIOPin, setInputValue)(chip->qspi[1], level); }
static uint32_t N(pads)(int n) { return chip->gpio[n]->padValue; }
static bool N(is_pin)(int n, void* p) { return n < PINS && chip->gpio[n] == p; }
/** PWM made by the hardware: how often, and how long HIGH (of 65535). 0: it is off. */
static float N(pwm_of)(int n, uint32_t* share) {
  PWM_CHANNEL* c = chip->pwm->channels[n < 32 ? n / 2 % 8 : 8 + (n - 32) / 2 % 4]; int side = n & 1;
  uint32_t top = (c->top & 0xffff) + 1, cc = (uint32_t)c->cc >> 16 * side & 0xffff; bool twice = c->csr & 2, not = c->csr >> (2 + side) & 1;
  if (!(c->csr & 1)) return 0;
  uint32_t high = cc >= top ? 65535 : (uint32_t)((uint64_t)cc * 65535 / top);
  *share = not ? 65535 - high : high;
  uint32_t div = c->div & 0xfff; if (div < 16) div = 256 * 16;
  return (float)((double)chip->clkSys * 16 / div / top / (twice ? 2 : 1));
}
static void N(adc)(int channel, int32_t value) { chip->adc->channelValues[channel] = value; }
static void N(adc_start)(void* ctx, int32_t channel) { look_around(); F(RPADC, onADCRead_default)(ctx, channel); }

// ---- serial ports ----
static void N(uart_byte)(void* ctx, int32_t v) { uart_sent((int)(intptr_t)ctx, v & 255, F(RPUART, baudRate_get)(chip->uart[(intptr_t)ctx])); }
static int N(uart_speed)(int i) { return F(RPUART, baudRate_get)(chip->uart[i]); }
/** When the port is off, or its buffer is full, the byte is lost, as on the real chip. */
static void N(uart_feed)(int i, int v) { S(RPUART)* u = chip->uart[i]; if ((u->ctrlRegister & 0x201) == 0x201 && !FULL(u->rxFIFO)) F(RPUART, feedByte)(u, v); }

// ---- I2C and SPI ----
static void N(i2c_start)(void* ctx, bool again) { i2c_step((Wire*)ctx, I_START, 0); }
static void N(i2c_connect)(void* ctx, int32_t address, I2CMode mode) { i2c_step((Wire*)ctx, I_CONNECT, address | (mode == I2CMode_Read) << 16); }
static void N(i2c_write)(void* ctx, int32_t v) { i2c_step((Wire*)ctx, I_WRITE, v); }
static void N(i2c_read)(void* ctx, bool more) { i2c_step((Wire*)ctx, I_READ, 0); }
static void N(i2c_stop)(void* ctx) { i2c_step((Wire*)ctx, I_STOP, 0); }
static void N(i2c_done)(int i, int step, int v) {
  S(RPI2C)* c = chip->i2c[i];
  if (step == I_START) F(RPI2C, completeStart)(c);
  else if (step == I_CONNECT) F(RPI2C, completeConnect)(c, v, 0);
  else if (step == I_WRITE) F(RPI2C, completeWrite)(c, v);
  else if (step == I_READ) F(RPI2C, completeRead)(c, v);
  else F(RPI2C, completeStop)(c);
}
static double N(i2c_bit)(int i) { S(RPI2C)* c = chip->i2c[i]; int n = F(RPI2C, sclLowPeriod_get)(c) + F(RPI2C, sclHighPeriod_get)(c); return n * cycle_ns; }
static void N(spi_send)(void* ctx, int32_t v) {
  Bus* s = ctx; S(RPSPI)* c = chip->spi[s->number]; int bits = (c->control0 & 15) + 1, clocks = (c->clockDivisor & 254 ? c->clockDivisor & 254 : 2) * ((c->control0 >> 8 & 255) + 1);
  spi_byte(s, v, bits, 1e9 / chip->clkPeri * clocks * (bits + 0.5));
}
static void N(spi_done)(int i, int v) { F(RPSPI, completeTransmit)(chip->spi[i], v); }

// ---- USB: the Serial of the sketch ----
static S(USBCDC)* N(cdc);
static void N(usb_text)(void* ctx, uint8_t* data, int32_t n) { if (n) tell(13, 0, 0, 0, 0, data, n); }
static void N(usb_there)(void* ctx) { usb_open = true; tell(17, 1, 0, 0, 0, 0, 0); }
static bool N(usb_type)(int v) { if (!usb_open || FULL(N(cdc)->txFIFO)) return false; F(USBCDC, sendSerialByte)(N(cdc), v); return true; }
static void N(usb_again)(void) { S(USBCDC)* c = N(cdc); c->initialized = false; c->descriptorsSize = c->descriptorsCount = c->pendingOutReadSize = 0; c->inEndpoint = c->outEndpoint = -1; }

static void N(connect)(void) {
  for (int i = 0; i < 2; i++) {
    chip->uart[i]->onByte_fn = N(uart_byte); chip->uart[i]->onByte_ctx = (void*)(intptr_t)i;
    S(RPI2C)* c = chip->i2c[i];
    c->onStart_fn = N(i2c_start); c->onConnect_fn = N(i2c_connect); c->onWriteByte_fn = N(i2c_write); c->onReadByte_fn = N(i2c_read); c->onStop_fn = N(i2c_stop);
    c->onStart_ctx = c->onConnect_ctx = c->onWriteByte_ctx = c->onReadByte_ctx = c->onStop_ctx = &wires[i];
    chip->spi[i]->onTransmit_fn = N(spi_send); chip->spi[i]->onTransmit_ctx = &buses[i];
  }
  chip->adc->onADCRead_fn = N(adc_start); chip->adc->onADCRead_ctx = chip->adc;
  chip->watchdog->onWatchdogTrigger_fn = watchdog_bites;
  N(cdc) = F(USBCDC, new)(chip->usbCtrl); N(cdc)->onSerialData_fn = N(usb_text); N(cdc)->onDeviceConnected_fn = N(usb_there);
}
