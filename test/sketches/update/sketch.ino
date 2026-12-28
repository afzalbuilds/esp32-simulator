// The board gets a new firmware over its own web page, as in the example "OTAWebUpdater" of the Arduino IDE.
#include <Update.h>
#include <WebServer.h>
#include <WiFi.h>
#include <esp_ota_ops.h>

WebServer server(80);

void answer() {
  server.send(200, "text/plain", Update.hasError() ? "FAIL" : "OK");
  delay(300);
  ESP.restart();
}

void takeFile() {
  HTTPUpload &upload = server.upload();
  if (upload.status == UPLOAD_FILE_START) Update.begin(UPDATE_SIZE_UNKNOWN);
  else if (upload.status == UPLOAD_FILE_WRITE) Update.write(upload.buf, upload.currentSize);
  else if (upload.status == UPLOAD_FILE_END && Update.end(true)) Serial.println("The new firmware is complete.");
  if (Update.hasError()) Update.printError(Serial);
}

void setup() {
  Serial.begin(115200);
  Serial.printf("The firmware runs in %s.\n", esp_ota_get_running_partition()->label);
  WiFi.begin("Simulator-WiFi", "12345678");
  while (WiFi.status() != WL_CONNECTED) delay(100);
  server.on("/update", HTTP_POST, answer, takeFile);
  server.begin();
  Serial.println("Ready");
}

void loop() {
  server.handleClient();
  delay(2);
}
