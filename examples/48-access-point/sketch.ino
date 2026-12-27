// The board makes its own Wi-Fi network, for example for a lamp in the garden.
#include <WebServer.h>
#include <WiFi.h>

const int LAMP = 4;
WebServer server(80);

void showPage() {
  String page = "<!DOCTYPE html><meta name='viewport' content='width=device-width'><title>Garden</title><h1>Garden lamp</h1>";
  page += digitalRead(LAMP) ? "<p>It is on.</p>" : "<p>It is off.</p>";
  page += "<form action='/change' method='post'><button>Change</button></form>";
  server.send(200, "text/html", page);
}

void change() {
  digitalWrite(LAMP, !digitalRead(LAMP));
  Serial.println("The lamp has changed");
  server.sendHeader("Location", "/");
  server.send(303);
}

void setup() {
  Serial.begin(115200);
  pinMode(LAMP, OUTPUT);
  WiFi.softAP("Garden-Lamp", "sunflower");   // the password must have 8 letters or more
  server.on("/", HTTP_GET, showPage);
  server.on("/change", HTTP_POST, change);
  server.begin();
  Serial.print("Connect with the network Garden-Lamp and open http://");
  Serial.println(WiFi.softAPIP());
}

void loop() {
  server.handleClient();
  delay(2);
}
