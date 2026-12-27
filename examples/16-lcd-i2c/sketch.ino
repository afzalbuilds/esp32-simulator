// Shows temperature and humidity on an LCD with an I2C adapter.
#include <DHT.h>
#include <LiquidCrystal_PCF8574.h>

DHT dht(26, DHT11);
LiquidCrystal_PCF8574 lcd(0x27);   // the address of the adapter

byte degree[8] = {0b00110, 0b01001, 0b01001, 0b00110, 0, 0, 0, 0};   // our own sign

void setup() {
  Serial.begin(115200);
  dht.begin();
  lcd.begin(16, 2);   // 16 signs in 2 lines
  lcd.setBacklight(255);
  lcd.createChar(1, degree);
  lcd.setCursor(0, 0);
  lcd.print("Room climate");
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();

  lcd.setCursor(0, 1);
  if (isnan(t) || isnan(h)) {
    lcd.print("Sensor problem  ");
    Serial.println("Sensor problem");
  } else {
    lcd.print(t, 0);
    lcd.write(1);
    lcd.print("C   ");
    lcd.print(h, 0);
    lcd.print("% air  ");
    Serial.printf("%.0f C, %.0f %%\n", t, h);
  }
  delay(2000);   // a DHT11 needs time between two measurements
}
