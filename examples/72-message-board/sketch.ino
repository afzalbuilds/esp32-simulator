// The board makes its own Wi-Fi. A phone that joins it opens the page of the board by itself, as in a hotel.
// How it works: a phone looks for the internet first. The DNS server sends it to the board for every name,
// and the web server answers with "go to my page". So the phone knows: this network has a page for me.
#include <DNSServer.h>
#include <LiquidCrystal_PCF8574.h>
#include <WebServer.h>
#include <WiFi.h>

DNSServer dns;
WebServer server(80);
LiquidCrystal_PCF8574 lcd(0x27);   // the address of the adapter

const char PAGE[] = R"(<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width">
  <title>Message</title>
  <style>body { font: 20px sans-serif; margin: 24px } input, button { font: inherit; padding: 8px; margin: 6px 0; width: 100%; box-sizing: border-box }</style>
</head>
<body>
  <h1>Hello!</h1>
  <form action="/show" method="post">
    <label>Your message for the display<input name="text" maxlength="16" autofocus></label>
    <button>Show it</button>
  </form>
</body>
</html>)";

void showPage() { server.send(200, "text/html", PAGE); }

void showMessage() {
  String text = server.arg("text").substring(0, 16);   // one line of the LCD
  lcd.setCursor(0, 1);
  lcd.print(text);
  for (int i = text.length(); i < 16; i++) lcd.print(' ');   // nothing of the last message stays
  Serial.println("New message: " + text);
  server.sendHeader("Location", "/");
  server.send(303);
}

void goToPage() {   // every address that we do not know
  server.sendHeader("Location", "http://" + WiFi.softAPIP().toString() + "/");
  server.send(302);
}

void setup() {
  Serial.begin(115200);
  lcd.begin(16, 2);
  lcd.setBacklight(255);
  lcd.print("Wi-Fi: Messages");

  WiFi.softAP("Messages");   // without a password
  dns.start(53, "*", WiFi.softAPIP());   // "*": every name leads to this board
  server.on("/", HTTP_GET, showPage);
  server.on("/show", HTTP_POST, showMessage);
  server.onNotFound(goToPage);
  server.begin();
  Serial.println("Join the network Messages with your phone");
}

void loop() {
  dns.processNextRequest();   // package 3.x answers by itself. Older ones need this line
  server.handleClient();
  delay(2);
}
