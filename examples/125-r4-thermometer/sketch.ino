// The matrix of the Uno R4 WiFi shows the temperature as a bar: the warmer, the longer.
// The bar is empty at 10 degrees and full at 34 degrees. Each column stands for 2 degrees.
// The sensor DHT22 works with 5 V here.
#include <Arduino_LED_Matrix.h>
#include <DHT.h>

const int SENSOR = 2;

DHT dht(SENSOR, DHT22);
ArduinoLEDMatrix matrix;
byte frame[8][12];                   // 8 rows of 12 lights: 1 is on, 0 is off

void showBar(int columns) {
  for (int row = 0; row < 8; row++) {
    for (int column = 0; column < 12; column++) {
      // the bar is in the rows 2 to 5, in the middle of the matrix
      frame[row][column] = (row >= 2 && row <= 5 && column < columns) ? 1 : 0;
    }
  }
  matrix.renderBitmap(frame, 8, 12);
}

void setup() {
  Serial.begin(115200);
  delay(1000);                       // the computer needs a moment to find the USB port
  dht.begin();
  matrix.begin();
}

void loop() {
  delay(2000);                       // this sensor is slow: it measures every two seconds
  float celsius = dht.readTemperature();
  if (isnan(celsius)) {
    Serial.println("Sensor does not answer");
    showBar(0);
    return;
  }
  int columns = constrain((celsius - 10) / 2, 0, 12);
  showBar(columns);
  Serial.print(celsius, 1);
  Serial.print(" C, columns: ");
  Serial.println(columns);
}
