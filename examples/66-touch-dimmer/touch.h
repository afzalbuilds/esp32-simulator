// The glass of a touch display. Its chip XPT2046 measures where a finger presses.
// Libraries such as XPT2046_Touchscreen do the same, and more.
#pragma once
#include <SPI.h>

class Touch {
public:
  // What the glass measures at the finger, from 0 to 4095.
  // To find the numbers for edges(): touch the edges of your display and print these two.
  int rawX = 0, rawY = 0;

  Touch(int cs, int irq) : cs(cs), irq(irq) {}

  // The usual SPI bus, or another one that you have started before
  void begin(SPIClass &bus = SPI) {
    spi = &bus;
    pinMode(cs, OUTPUT);
    digitalWrite(cs, HIGH);
    pinMode(irq, INPUT);
  }

  void edges(int atLeft, int atRight, int atTop, int atBottom) {
    left = atLeft;
    right = atRight;
    top = atTop;
    bottom = atBottom;
  }

  // Is a finger there? Then x and y are its place in the picture: 320 wide, 240 high.
  bool read(int &x, int &y) {
    if (digitalRead(irq) == HIGH) return false;   // T_IRQ is LOW while somebody touches the glass
    spi->beginTransaction(SPISettings(2000000, MSBFIRST, SPI_MODE0));
    digitalWrite(cs, LOW);
    rawX = measure(0x90);
    rawY = measure(0xD0);
    digitalWrite(cs, HIGH);
    spi->endTransaction();
    x = constrain(map(rawX, left, right, 0, 319), 0, 319);
    y = constrain(map(rawY, top, bottom, 0, 239), 0, 239);
    return digitalRead(irq) == LOW;               // the finger is still there, so the numbers are right
  }

private:
  const int cs, irq;
  SPIClass *spi = nullptr;
  int left = 200, right = 3700, top = 240, bottom = 3800;

  // The average of eight answers. A real glass is never quite still.
  int measure(byte command) {
    long sum = 0;
    ask(command);                                 // the first answer is not exact yet
    for (int i = 0; i < 8; i++) sum += ask(command);
    return sum / 8;
  }

  int ask(byte command) {
    spi->transfer(command);
    return spi->transfer16(0) >> 3;               // 12 bits
  }
};
