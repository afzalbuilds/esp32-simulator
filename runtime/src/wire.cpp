// I2C: one message of the bus is one question to the server. It takes as long as on real wires.
#include "../include/Wire.h"
#include "sim.h"
#include "tasks.h"

using namespace sim;
TwoWire Wire(0), Wire1(1);

bool TwoWire::setPins(int sda, int scl) { if (open_) return false; sda_ = gpioOf(sda); scl_ = gpioOf(scl); return true; }
bool TwoWire::begin(int sda, int scl, uint32_t hertz) {
  if (number_ >= board.i2cs) { hint("The %s has only one I2C bus: Wire.", board.chip); return false; }
  if (sda >= 0) sda_ = gpioOf(sda);
  if (scl >= 0) scl_ = gpioOf(scl);
  if (sda_ < 0) sda_ = number_ ? -1 : board.sda;
  if (scl_ < 0) scl_ = number_ ? -1 : board.scl;
  if (number_ && number_ == board.slowI2c && (sda_ != board.slowSda || scl_ != board.slowScl)) { hint("Wire1 of the %s works only at GPIO %d (SDA) and GPIO %d (SCL).", board.chip, board.slowSda, board.slowScl); sda_ = scl_ = -1; return false; }
  if (sda_ < 0 || scl_ < 0) { hint("Wire1 has no usual pins. Call Wire1.begin(SDA pin, SCL pin)."); return false; }
  if (sda_ == scl_) { hint("I2C needs two different pins."); return false; }
  for (int pin : {sda_, scl_}) if (among(board.readOnly, pin)) { hint("GPIO %d can only read. I2C cannot use it.", pin); return false; }
  if (hertz) setClock(hertz);
  open_ = true;
  pinMode(static_cast<uint8_t>(sda_), INPUT_PULLUP);
  pinMode(static_cast<uint8_t>(scl_), INPUT_PULLUP);
  return true;
}
bool TwoWire::begin(uint8_t, int, int, uint32_t) { hint("The simulated board can only be the leader of an I2C bus. Wire.begin(address) does not work."); return false; }
void TwoWire::onReceive(const std::function<void(int)> &) { begin(0, 0, 0, 0); }
void TwoWire::onRequest(const std::function<void()> &) { begin(0, 0, 0, 0); }
bool TwoWire::end() { open_ = false; flush(); return true; }
bool TwoWire::setClock(uint32_t hertz) { if (!hertz) return false; hertz_ = min<uint32_t>(hertz, 1000000); return true; }
bool TwoWire::ready(const char *what) { if (open_) return true; hint("%s does nothing before Wire.begin().", what); return false; }

void TwoWire::beginTransmission(uint8_t address) { address_ = address; out_.clear(); waiting_ = true; }
size_t TwoWire::write(uint8_t b) { return write(&b, 1); }
size_t TwoWire::write(const uint8_t *data, size_t size) {
  size_t n = min(size, size_ - min(size_, out_.size()));
  if (n < size) hint("One I2C message can have at most %u bytes. Use Wire.setBufferSize() or send it in parts.", static_cast<unsigned>(size_));
  out_.append(reinterpret_cast<const char *>(data), n);
  return n;
}
uint8_t TwoWire::talk(uint8_t address, bool write, size_t count) {
  checkpoint();
  sync();
  uint64_t start = realMicros();
  char head[60];
  snprintf(head, sizeof head, "i2c %d %d %u %d ", sda_, scl_, static_cast<unsigned>(hertz_), address);
  std::string answer = ask(head + (!write ? "-" : out_.empty() ? "=" : hex(out_)) + " " + std::to_string(count));
  int status = answer.empty() ? 5 : answer[0] - '0';
  in_ = status || answer.size() < 3 ? "" : unhex(answer.c_str() + 2);
  at_ = 0;
  size_t bytes = status == 2 ? 1 : (write ? 1 + out_.size() : 0) + (count ? 1 + count : 0);   // each byte needs 9 clocks
  waitUntil(start + (bytes * 9 + 3) * 1000000ULL / hertz_);
  return static_cast<uint8_t>(status);
}
uint8_t TwoWire::endTransmission(bool stop) {
  if (!ready("Wire.endTransmission()")) return 4;
  if (!stop) return 0;   // the bytes leave together with the next requestFrom()
  waiting_ = false;
  uint8_t status = talk(address_, true, 0);
  out_.clear();
  return status;
}
size_t TwoWire::requestFrom(uint8_t address, size_t size, bool) {
  if (!ready("Wire.requestFrom()")) return 0;
  bool write = waiting_ && address == address_;
  waiting_ = false;
  if (size > size_) { hint("One I2C message can have at most %u bytes.", static_cast<unsigned>(size_)); size = size_; }
  talk(address, write, size);
  out_.clear();
  return in_.size();
}
