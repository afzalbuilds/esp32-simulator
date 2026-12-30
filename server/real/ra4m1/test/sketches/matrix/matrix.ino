// The 12 x 8 lights of the Uno R4 WiFi
#include <Arduino_LED_Matrix.h>
ArduinoLEDMatrix matrix;
uint8_t frame[8][12] = {};
void setup() { Serial.begin(115200); matrix.begin(); Serial.println("ready"); }
void loop() {
  switch (Serial.read()) {
    case 'h': matrix.loadFrame(LEDMATRIX_HEART_BIG); Serial.println("heart"); break;
    case 'c': frame[0][0] = frame[0][11] = frame[7][0] = frame[3][5] = 1; matrix.renderBitmap(frame, 8, 12); Serial.println("corners"); break;
    case 'n': matrix.clear(); Serial.println("clear"); break;
  }
}
