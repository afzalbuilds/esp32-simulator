// Keys of your own: the board is a USB keyboard and a mouse for the computer.
// Only the ESP32-S3 can do that, and it needs the USB Mode "USB-OTG (TinyUSB)" (menu Tools).
// The tab "USB" below shows what the computer gets. On a real board, this is your own computer:
// click into an empty text first, because the board really writes there.

#include <USB.h>
#include <USBHIDConsumerControl.h>
#include <USBHIDKeyboard.h>
#include <USBHIDMouse.h>

USBHIDKeyboard Keyboard;
USBHIDMouse Mouse;
USBHIDConsumerControl Media;   // louder, quieter, play ...

const int WRITE = D0, LOUDER = D1, DRAW = D2;

// The computer tells every keyboard if Caps Lock is on. Here the light of the board shows it.
void lightsChanged(void *who, esp_event_base_t base, int32_t id, void *data) {
  auto *lights = (arduino_usb_hid_keyboard_event_data_t *)data;
  digitalWrite(LED_BUILTIN, lights->capslock ? LOW : HIGH);   // this light is on at LOW
}

// Is the button pressed now, and was it not pressed before?
bool clicked(int pin) {
  static bool before[50];
  bool now = digitalRead(pin) == LOW, fresh = now && !before[pin];
  before[pin] = now;
  return fresh;
}

void setup() {
  Serial.begin(115200);
  pinMode(WRITE, INPUT_PULLUP);
  pinMode(LOUDER, INPUT_PULLUP);
  pinMode(DRAW, INPUT_PULLUP);
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, HIGH);

  Keyboard.onEvent(lightsChanged);
  Keyboard.begin();
  Mouse.begin();
  Media.begin();
  USB.begin();
  delay(1000);   // the computer needs a moment to know the new keyboard
  Serial.println("Press a button");
}

void loop() {
  if (clicked(WRITE)) {
    Keyboard.println("Hello from my ESP32!");
    Serial.println("I wrote a line");
  }
  if (clicked(LOUDER)) {
    Media.press(CONSUMER_CONTROL_VOLUME_INCREMENT);
    Media.release();   // without this, the key stays down
    Serial.println("Louder");
  }
  if (clicked(DRAW)) {
    // With the left button down, a paint program draws. 36 small steps make a circle.
    Mouse.press(MOUSE_LEFT);
    for (int step = 0; step < 36; step++) {
      float angle = step * 10 * DEG_TO_RAD;
      Mouse.move(round(20 * cos(angle)), round(20 * sin(angle)));
      delay(15);
    }
    Mouse.release(MOUSE_LEFT);
    Serial.println("A circle");
  }
  delay(10);
}
