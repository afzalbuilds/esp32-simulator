// More functions of the web server than the example "A web page on the board" uses.
#include <LittleFS.h>
#include <WebServer.h>
#include <WiFi.h>
#include <uri/UriBraces.h>
#include "arduino_secrets.h"

WebServer server(80);
File upload;

void takeFile() {
  HTTPUpload &u = server.upload();
  if (u.status == UPLOAD_FILE_START) upload = LittleFS.open("/" + u.filename, "w");
  else if (u.status == UPLOAD_FILE_WRITE) upload.write(u.buf, u.currentSize);
  else if (u.status == UPLOAD_FILE_END) {
    upload.close();
    Serial.printf("Got %s with %u bytes\n", u.filename.c_str(), (unsigned)u.totalSize);
  }
}

void setup() {
  Serial.begin(115200);
  LittleFS.begin(true);
  File f = LittleFS.open("/index.html", "w");
  f.print("<h1>From the flash</h1>");
  f.close();
  WiFi.onEvent([](WiFiEvent_t event, WiFiEventInfo_t) { Serial.printf("Event %s\n", WiFi.eventName(event)); });
  WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS);
  while (WiFi.status() != WL_CONNECTED) delay(50);

  server.on("/form", HTTP_POST, []() {
    String all;
    for (int i = 0; i < server.args(); i++) all += server.argName(i) + "=" + server.arg(i) + ";";
    server.send(200, "text/plain", all);
  });
  server.on(UriBraces("/led/{}"), []() { server.send(200, "text/plain", "led " + server.pathArg(0)); });
  server.on("/secret", []() {
    if (!server.authenticate("admin", "open sesame")) return server.requestAuthentication();
    server.send(200, "text/plain", "inside");
  });
  server.on("/upload", HTTP_POST, []() { server.send(200, "text/plain", "stored"); }, takeFile);
  server.on("/pieces", []() {   // the length is not known at the start
    server.setContentLength(CONTENT_LENGTH_UNKNOWN);
    server.send(200, "text/plain", "");
    server.sendContent("one ");
    server.sendContent("two");
    server.sendContent("");
  });
  server.serveStatic("/files", LittleFS, "/");
  server.onNotFound([]() { server.send(404, "text/plain", "nothing at " + server.uri()); });
  server.begin();
  Serial.println("Ready");
}

void loop() {
  server.handleClient();
  delay(2);
}
