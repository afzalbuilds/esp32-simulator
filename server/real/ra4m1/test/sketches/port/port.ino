// SoftwareSerial: a timer and the DMA unit send the bits, and an edge at the pin starts the timer that reads them.
#include <SoftwareSerial.h>
SoftwareSerial port(2, 2);   // one pin sends and listens at the same time, so every byte must come back

void setup() {
  Serial.begin(115200); delay(1000);
  port.begin(9600);
  R_IOPORT_PinCfg(&g_ioport_ctrl, g_pin_cfg[2].pin, IOPORT_CFG_PORT_DIRECTION_OUTPUT | IOPORT_CFG_PORT_OUTPUT_HIGH | IOPORT_CFG_IRQ_ENABLE);
  delay(10); while (port.available()) port.read();
  Serial.println("ready");
}
void loop() {
  if (Serial.read() != 'e') return;
  unsigned long start = micros(); port.print("Hello 0123456789 ~U"); unsigned long took = micros() - start; delay(20);
  Serial.print("echo ["); while (port.available()) Serial.print((char)port.read());
  Serial.print("] in "); Serial.println(took);
}
