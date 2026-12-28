// Sound over I2S. A port of the chip works without the sketch: it goes around in a ring of buffers, and after each one it makes an interrupt.
// Here an alarm does this. The sketch only fills or empties buffers that are finished, and it waits when there is none.
// Sound that goes out: the server gives it to the amplifiers at these pins. Sound that comes in is made here, because it needs exact times.
// The server only says which microphone is at which pins, and how loud it is there.
#include <algorithm>
#include <cmath>
#include <cstring>
#include <mutex>
#include <tuple>
#include <vector>

#include "../include/Arduino.h"
#include "../include/ESP_I2S.h"
#include "../include/freertos/queue.h"
#include "../include/freertos/semphr.h"
#include "sim.h"
#include "tasks.h"

using namespace sim;

struct i2s_channel_obj_t {
  int port = 0; bool sends = false, old = false, anywhere = false; i2s_chan_config_t c = {}; i2s_chan_handle_t pair = nullptr;   // old: from driver/i2s.h. anywhere: the sketch did not choose the port
  simI2sFormat f = {}, w = {}; uint32_t own = 0; bool ready = false; std::atomic<bool> on{false};   // f: what the sketch wants, and the pins. w: what the chip really does, see onWires(). own: its rate without the other direction, see clocks()
  std::vector<std::string> ring; std::vector<void *> places;   // the buffers
  int frames = 0, step = 0, bytes = 0;   // frames: steps of one buffer. step: bytes of one step. bytes: of one number
  QueueHandle_t done = nullptr;          // finished buffers, the oldest first
  SemaphoreHandle_t open = nullptr;      // the channel is on, and no other task writes or reads now
  int mine = -1; size_t at = 0;          // the buffer that the sketch has now, and how far it is
  uint64_t start = 0, turn = 0, alarm = 0;
  i2s_event_callbacks_t calls = {}; void *user = nullptr;
  std::string out; int outFrames = 0; bool loud = false, told = false;   // on the way to the server
  uint32_t held[2] = {};                 // see received()
  int id() const { return port * 2 + (sends ? 0 : 1); }
};
static std::mutex mutex;                 // for the lists here, and for the bytes in the buffers
static std::vector<i2s_chan_handle_t> channels;
static std::vector<I2SClass *> objects;
#define ALONE std::lock_guard<std::mutex> lock(mutex)

/** The first ESP32 is an older generation of this part of the chip. */
static bool first() { return !board.open; }
static uint64_t timeOf(i2s_chan_handle_t ch, uint64_t turn) { return ch->start + turn * static_cast<uint64_t>(ch->frames) * 1000000ULL / ch->w.rate; }
/** What the chip really does with the settings of the sketch. The registers of both generations were read with the real driver, and docs/LIMITS.md names the documents. */
static simI2sFormat onWires(const i2s_chan_handle_t ch, simI2sFormat f) {
  if (f.pdm || f.width == f.slot || (first() && f.width != 1)) f.width = 0;
  if (!f.pdm) {
    const int multiple = f.multiple ? f.multiple : 256, turns = 2 * f.slot, wanted = static_cast<int>(f.rate), clock = static_cast<int>(static_cast<int64_t>(multiple) * f.rate / std::max(1, multiple / turns));   // the bits come with this speed, because the chip divides only by whole numbers
    if (first() && f.slot > f.bits) f.slot = f.bits;
    f.rate = static_cast<uint32_t>(clock / (2 * f.slot));
    if (turns > 2 * f.slot) hint("On the first ESP32, one side has as many clocks as the numbers have bits. With %d for numbers of %d bits, only the clock gets faster: it makes %u numbers in a second, not %d. Use numbers with %d bits.", turns / 2, f.bits, static_cast<unsigned>(f.rate), wanted, turns / 2);
    else if (static_cast<int>(f.rate) > wanted + wanted / 100) hint("With %d bits for each side, the chip makes %u numbers in a second, not %d, so every tone is too high. Write .mclk_multiple = I2S_MCLK_MULTIPLE_384, or use 32 bits.", f.slot, static_cast<unsigned>(f.rate), wanted);
  }
  if (!ch->sends && f.words == I2S_SLOT_MODE_STEREO && f.sides != 3) { if (first()) f.sides = 3; else f.words = I2S_SLOT_MODE_MONO; }   // the first ESP32 always takes both sides. The others then only give the numbers of this one
  return f;
}

/** A sender and a receiver of one port that belong together have one clock, and it is the one of the sender. So the receiver stands still while the sender is off. */
static bool follows(const i2s_chan_handle_t ch) { return !ch->sends && ch->pair && ch->pair->ready && !ch->f.pdm && !ch->f.old; }
static bool still(const i2s_chan_handle_t ch) { return follows(ch) && !ch->pair->on; }
static const simI2sFormat &wires(const i2s_chan_handle_t ch) { return follows(ch) ? ch->pair->w : ch->w; }

// ---------- what the server hears ----------
/** i2s: the format of Philips, the usual one. left: the data come one clock earlier. cut: WS changes in the middle of the left side. pulse: WS is only one clock long. */
static const char *shape(const simI2sFormat &f) { return f.width == 1 ? "pulse" : f.width ? "cut" : f.late || f.pdm ? "i2s" : "left"; }
static void tell(i2s_chan_handle_t ch) {   // the pins and the speed of a running channel
  const simI2sFormat &f = ch->f, &w = ch->w;
  if (!ch->on) queue("i " + std::to_string(ch->id()));
  else queue("i " + std::to_string(ch->id()) + (ch->sends ? f.pdm ? " pdm-out " : " out " : f.pdm ? " pdm-in " : " in ") + std::to_string(f.clk) + " " + std::to_string(f.ws) + " " + std::to_string(ch->sends ? f.out : f.in) + " " + std::to_string(still(ch) ? 0 : w.rate) + " " + std::to_string(wires(ch).slot) + " " + std::to_string(w.words == I2S_SLOT_MODE_MONO && !ch->sends ? w.sides == 2 ? 2 : 1 : w.sides) + " " + shape(w));
  outputsChanged();
}
static void flush(i2s_chan_handle_t ch) {
  if (ch->outFrames) queue("a " + std::to_string(ch->id()) + " " + std::to_string(ch->outFrames) + (ch->loud ? " " + hex(ch->out) : ""));
  ch->out.clear(); ch->outFrames = 0; ch->loud = false;
}

// ---------- from the memory to the wires ----------
static uint32_t top(int bits) { return bits < 32 ? ~(~0u >> bits) : ~0u; }
/** The bits of a number, the first one at the top. bit_order_lsb: the last one goes first. */
static uint32_t ordered(const simI2sFormat &f, uint32_t v) {
  v &= top(f.bits);
  if (!f.reversed) return v;
  uint32_t turned = 0;
  for (int i = 0; i < f.bits; i++) turned |= (v >> (31 - i) & 1) << (32 - f.bits + i);
  return turned;
}
/** One number of the sketch, with its first bit at the top of 32 bits. */
static uint32_t numberAt(const i2s_chan_handle_t ch, const std::string &buffer, int n) {
  const auto *b = reinterpret_cast<const uint8_t *>(buffer.data()) + static_cast<size_t>(n) * ch->bytes;
  uint32_t v = 0;
  for (int i = 0; i < ch->bytes; i++) v |= static_cast<uint32_t>(b[ch->f.big ? ch->bytes - 1 - i : i]) << (8 * (4 - ch->bytes + i));
  return ordered(ch->f, v);
}
/** One step on the wires: a number at its start, and one that begins `from` clocks later. Somebody reads two numbers there. The second one begins `to` clocks after the first, and both `late` clocks (-1, 0 or 1) after the start. */
static void wire(uint32_t *a, uint32_t *b, int from, int to, int late) {
  if (from == to && !late) return;
  uint64_t bits = static_cast<uint64_t>(*a & top(from)) << 32 | static_cast<uint64_t>(*b) << 32 >> from;
  bits = late > 0 ? bits << 1 : late < 0 ? bits >> 1 : bits;
  *a = static_cast<uint32_t>(bits >> 32) & top(to); *b = static_cast<uint32_t>(bits << to >> 32);
}
/** When WS changes in the middle of a step. */
static int half(const simI2sFormat &f) { return f.width ? f.width : f.slot; }
/** WS is HIGH on the left side. On the first ESP32, ws_pol only says which side comes first, and that changes nothing here. */
static bool leftIsHigh(const simI2sFormat &f) { return (f.first && !first()) != f.inverted; }
/** Both sides of one step. The order is that of the tables of Espressif, see docs/LIMITS.md. */
static void sidesAt(const i2s_chan_handle_t ch, const std::string &buffer, int n, uint32_t *left, uint32_t *right) {
  const simI2sFormat &f = ch->w;
  uint32_t l, r;
  if (f.words == I2S_SLOT_MODE_MONO) l = r = numberAt(ch, buffer, first() && ch->bytes == 2 && !f.pdm ? n ^ 1 : n);
  else { const bool turned = f.old && first() && f.bits > 16; l = numberAt(ch, buffer, 2 * n + turned); r = numberAt(ch, buffer, 2 * n + !turned); }   // the older driver puts the right side first there, see received()
  if (first() && f.words == I2S_SLOT_MODE_STEREO && f.sides != 3) l = r = (f.sides == 1) == (f.old || f.bits <= 16) ? l : r;   // one side goes to both. With more than 16 bits, the newer driver takes the other one
  else { if (!(f.sides & 1)) l = 0; if (!(f.sides & 2)) r = 0; }
  // An amplifier reads the format of Philips: WS says which side it is, and the data come one clock later. The parts say what is wrong with another format.
  if (f.width == 1) l = r = 0;   // it cannot see a WS that is only one clock long
  if (f.end && !f.pdm) { l >>= f.slot - f.bits; r >>= f.slot - f.bits; }
  wire(&l, &r, f.slot, half(f), !f.late && !f.pdm);
  if (leftIsHigh(f)) std::swap(l, r);
  *left = l; *right = r;
}
static void sent(i2s_chan_handle_t ch, const std::string &buffer) {
  for (int n = 0; n < ch->frames; n++) {
    uint32_t l, r;
    sidesAt(ch, buffer, n, &l, &r);
    if ((l | r) >> 16) ch->loud = true;
    const char data[4] = {static_cast<char>(l >> 16), static_cast<char>(l >> 24), static_cast<char>(r >> 16), static_cast<char>(r >> 24)};
    ch->out.append(data, 4);
  }
  ch->outFrames += ch->frames;
  if (ch->loud && !ch->told && ch->f.out < 0 && !ch->f.old) { ch->told = true; hint("The sketch sends sound, but I2S has no pin for the data."); }
  if (ch->loud && !ch->told && first() && !ch->w.pdm && ch->bytes == 2 && ch->w.words == I2S_SLOT_MODE_MONO) {
    ch->told = true;
    hint("On the first ESP32, 16 bit numbers for one side go out in the wrong order: 2, 1, 4, 3 and so on. The sound gets a noise from it, also on a real board. Use %s, and write every number twice.", ch->f.old ? "I2S_CHANNEL_FMT_RIGHT_LEFT" : "I2S_SLOT_MODE_STEREO");
  }
  if (ch->outFrames * 50 >= static_cast<int>(ch->w.rate)) flush(ch);
}

// ---------- microphones ----------
struct Microphone {
  int data = -1, side = 0, clk = -1, ws = -1; bool pdm = false; double db = 0, hz = 0, offset = 0; int claps = 0;
  double phase = 0, burst = 0; uint32_t noise = 0x2545F491; uint64_t clocks = 0, heard = 0;
};
static std::vector<Microphone> microphones;
/** M data side clk ws pdm loudness pitch offset claps. "M data side" alone: it is not there any more. */
void sim::microphone(const char *line) {
  Microphone m;
  int pdm = 0, n = sscanf(line, "%d %d %d %d %d %lf %lf %lf %d", &m.data, &m.side, &m.clk, &m.ws, &pdm, &m.db, &m.hz, &m.offset, &m.claps);
  if (n < 2) return;
  m.pdm = pdm != 0;
  ALONE;
  auto old = std::find_if(microphones.begin(), microphones.end(), [&](const Microphone &o) { return o.data == m.data && o.side == m.side; });
  if (n < 9) { if (old != microphones.end()) microphones.erase(old); return; }
  if (old == microphones.end()) { microphones.push_back(m); return; }
  if (m.claps != old->claps) old->burst = 1;
  old->clk = m.clk; old->ws = m.ws; old->pdm = m.pdm; old->db = m.db; old->hz = m.hz; old->offset = m.offset; old->claps = m.claps;
}
/** One number of a microphone: -1 to 1. 120 dB is the loudest sound that these microphones can hear, and 94 dB gives -26 dB of that. */
static double listen(Microphone &m, uint32_t rate) {
  auto random = [&m] { m.noise ^= m.noise << 13; m.noise ^= m.noise >> 17; m.noise ^= m.noise << 5; return m.noise / 2147483648.0 - 1; };
  double v = pow(10, (m.db - 120) / 20) * sin(m.phase) + 5.5e-5 * random();   // its own noise: 61 dB less than a tone of 94 dB, so it sounds like 33 dB
  m.phase = fmod(m.phase + 2 * M_PI * m.hz / rate, 2 * M_PI);
  if (m.burst > 0.001) { v += 0.7 * m.burst * random(); m.burst *= exp(-1.0 / (0.012 * rate)); }   // a clap: loud, and over after some hundredths of a second
  return v + m.offset;
}
static void received(i2s_chan_handle_t ch, std::string &buffer, uint64_t now) {
  const simI2sFormat &f = ch->w, &pins = ch->f;
  Microphone *at[2] = {};
  for (Microphone &m : microphones) {
    if (pins.in < 0 || m.data != pins.in || m.clk != pins.clk || m.pdm != f.pdm || (!f.pdm && m.ws != pins.ws)) continue;
    at[(m.side != 0) != leftIsHigh(f)] = &m;
    if (!m.heard || now > m.heard + 100000) m.clocks = m.heard ? (1 << 18) - (1 << 14) : 0;   // from the data sheet of the INMP441: silence for so many clocks after the power comes, and less after the clock did stop
    m.heard = now;
  }
  buffer.assign(buffer.size(), '\0');
  for (int n = 0; n < ch->frames; n++) {
    uint32_t v[2] = {};
    for (int side = 0; side < 2; side++) if (Microphone *m = at[side]) {
      const double s = std::max(-1.0, std::min(1.0, listen(*m, f.rate)));
      if (!m->pdm && (m->clocks += 2 * static_cast<uint64_t>(wires(ch).slot)) < 1 << 18) continue;
      v[side] = static_cast<uint32_t>(static_cast<int32_t>(lrint(s * 8388607))) << 8;   // 24 bits, the highest one first
    }
    if (f.width == 1) v[0] = v[1] = 0;
    v[1] &= top(2 * wires(ch).slot - half(wires(ch)));   // the microphone on this side has only these clocks
    wire(&v[0], &v[1], half(wires(ch)), f.slot, f.late || f.pdm ? 0 : -1);
    if (f.end && !f.pdm) for (uint32_t &number : v) number <<= f.slot - f.bits;
    auto put = [&](int place, uint32_t value) { value = ordered(f, value); for (int i = 0; i < ch->bytes; i++) buffer[static_cast<size_t>(place) * ch->bytes + (f.big ? ch->bytes - 1 - i : i)] = static_cast<char>(value >> (8 * (4 - ch->bytes + i))); };
    if (f.words == I2S_SLOT_MODE_STEREO) { const bool turned = f.pdm ? !first() : f.old && first() && f.bits > 16; put(2 * n, v[turned]); put(2 * n + 1, v[!turned]); continue; }   // right comes first with PDM on the newer chips, and with 24 or 32 bits in the older driver on the first ESP32
    uint32_t value = v[f.sides == 2];
    if (first() && ch->bytes == 2 && !f.pdm && n & 1) std::swap(value, ch->held[0]);   // the first ESP32 changes the order of 16 bit numbers: 1 0 5 3 9 7 ...
    put(n, value);
  }
}

// ---------- the ring of buffers ----------
static void over(i2s_chan_handle_t ch);
static void next(i2s_chan_handle_t ch) { if (ch->w.sides && !still(ch)) ch->alarm = interruptAt(timeOf(ch, ch->turn + 1), [ch] { over(ch); }); }
static void finished(i2s_chan_handle_t ch, int n) {
  std::string &buffer = ch->ring[static_cast<size_t>(n)];
  { ALONE; if (ch->sends) sent(ch, buffer); else received(ch, buffer, realMicros()); if (ch->sends && ch->c.auto_clear_before_cb) buffer.assign(buffer.size(), '\0'); }
  i2s_event_data_t event = {&ch->places[static_cast<size_t>(n)], ch->places[static_cast<size_t>(n)], buffer.size()};
  if (auto call = ch->sends ? ch->calls.on_sent : ch->calls.on_recv) call(ch, &event, ch->user);
  if (!uxQueueSpacesAvailable(ch->done)) {   // the sketch did not take them: the oldest one is lost
    int lost;
    xQueueReceive(ch->done, &lost, 0);
    event.data = event.dma_buf = nullptr;
    if (auto call = ch->sends ? ch->calls.on_send_q_ovf : ch->calls.on_recv_q_ovf) call(ch, &event, ch->user);
  }
  if (ch->sends && ch->c.auto_clear) { ALONE; buffer.assign(buffer.size(), '\0'); }
  xQueueSend(ch->done, &n, 0);
}
static void over(i2s_chan_handle_t ch) {   // the interrupt after a buffer
  ch->alarm = 0;
  const uint64_t count = ch->ring.size(), most = std::max<uint64_t>(1, count - 2);
  const uint64_t now = realMicros(), last = timeOf(ch, ch->turn + most);
  if (now > last) ch->start += now - last;   // this computer was busy for a moment. The clock of the sound waits for it, so nothing gets lost
  while (ch->on && timeOf(ch, ch->turn + 1) <= now) { finished(ch, static_cast<int>(ch->turn % count)); ch->turn++; }
  if (ch->on) next(ch);
}

/** The fast clock of a port (MCLK), from which each direction makes its own one. */
static uint64_t fast(const i2s_chan_handle_t ch) { return static_cast<uint64_t>(ch->f.rate) * static_cast<uint64_t>(ch->f.pdm ? ch->sends ? 1024 : 512 : ch->f.multiple ? ch->f.multiple : 256); }
/** After new settings: the speed of both directions of this port. The first ESP32 has one MCLK for both, and the last settings count. */
static void clocks(const i2s_chan_handle_t last) {
  i2s_chan_handle_t way[2] = {};
  for (i2s_chan_handle_t ch : channels) if (ch->port == last->port && ch->ready) way[ch->sends ? 0 : 1] = ch;
  for (i2s_chan_handle_t ch : way) if (ch) {
    const uint32_t rate = follows(ch) ? ch->pair->w.rate : first() && ch != last ? static_cast<uint32_t>(ch->own * fast(last) / fast(ch)) : ch->own;
    if (rate != ch->w.rate) {
      const uint64_t now = realMicros();
      if (ch->on) { flush(ch); ch->start = now - (now - ch->start) * ch->w.rate / rate; }
      ch->w.rate = rate;
      if (ch->on) tell(ch);
    }
    if (rate > ch->own + ch->own / 100 || rate < ch->own - ch->own / 100)
      hint(first() && way[1]->f.pdm ? "On the first ESP32, PDM works only at port 0, and both directions of a port have one clock. So the sketch %s %u numbers in a second, not %u. Start the PDM microphone before the speaker: then the speaker gets port 1."
        : "Sound out and sound in have one clock here, because they share a port. So the sketch %s %u numbers in a second, not %u. Give both the same rate, or make them separately: two objects of I2SClass, or two calls of i2s_new_channel() with I2S_NUM_AUTO.", ch->sends ? "sends" : "gets", static_cast<unsigned>(rate), static_cast<unsigned>(ch->own));
  }
}
static bool same(const simI2sFormat &a, const simI2sFormat &b) {
  auto all = [](const simI2sFormat &f) { return std::make_tuple(f.rate, f.multiple, f.bits, f.slot, f.words, f.sides, f.width, f.pdm, f.late, f.first, f.inverted, f.end, f.big, f.reversed, f.clk, f.ws, f.out, f.in, f.mclk); };
  return all(a) == all(b);
}

/** Copies between the sketch and the finished buffers. */
static esp_err_t transfer(i2s_chan_handle_t ch, uint8_t *data, size_t size, size_t *done, uint32_t ms) {
  if (done) *done = 0;
  const TickType_t wait = ms == portMAX_DELAY ? portMAX_DELAY : pdMS_TO_TICKS(ms);
  if (!xSemaphoreTake(ch->open, wait)) { if (!ch->on && !ch->f.old) hint("%s works only after i2s_channel_enable().", ch->sends ? "i2s_channel_write()" : "i2s_channel_read()"); return ESP_ERR_INVALID_STATE; }
  esp_err_t result = ESP_OK;
  while (size && ch->on) {
    if (ch->mine < 0 || ch->at == ch->ring[0].size()) {
      ch->mine = -1;
      if (!xQueueReceive(ch->done, &ch->mine, wait)) { result = ESP_ERR_TIMEOUT; break; }
      if (ch->mine < 0) break;   // i2s_channel_disable()
      ch->at = 0;
    }
    std::string &buffer = ch->ring[static_cast<size_t>(ch->mine)];
    const size_t n = std::min(size, buffer.size() - ch->at);
    { ALONE; if (ch->sends) memcpy(&buffer[ch->at], data, n); else memcpy(data, &buffer[ch->at], n); }
    data += n; size -= n; ch->at += n;
    if (done) *done += n;
  }
  xSemaphoreGive(ch->open);
  return result;
}

// ---------- the functions of the ESP-IDF ----------
static esp_err_t need(bool good, const char *text) { if (good) return ESP_OK; hint("%s", text); return ESP_ERR_INVALID_STATE; }
extern "C" {
esp_err_t simI2sOpen(const i2s_chan_config_t *config, i2s_chan_handle_t *tx, i2s_chan_handle_t *rx, bool old) {
  if (!config || (!tx && !rx) || config->dma_desc_num < 2 || (config->id != I2S_NUM_AUTO && (config->id < 0 || config->id >= board.i2s))) return ESP_ERR_INVALID_ARG;
  if (std::any_of(channels.begin(), channels.end(), [&](i2s_chan_handle_t ch) { return ch->old != old; })) { hint("A sketch can use driver/i2s.h, or ESP_I2S.h and driver/i2s_std.h, but not both. On the board this is a crash."); return ESP_FAIL; }
  if (config->role != I2S_ROLE_MASTER) { hint("The simulator knows I2S only with the clock of the board (I2S_ROLE_MASTER)."); return ESP_ERR_NOT_SUPPORTED; }
  int port = -1;
  {
    ALONE;
    for (int n = config->id == I2S_NUM_AUTO ? 0 : config->id; n < (config->id == I2S_NUM_AUTO ? board.i2s : config->id + 1) && port < 0; n++)
      if (std::none_of(channels.begin(), channels.end(), [&](i2s_chan_handle_t ch) { return ch->port == n && (ch->sends ? tx != nullptr : rx != nullptr); })) port = n;
  }
  if (port < 0) { hint("The %s has %s for I2S, and %s in use.", board.chip, board.i2s > 1 ? "two ports" : "only one port", board.i2s > 1 ? "they are" : "it is"); return ESP_ERR_NOT_FOUND; }
  i2s_chan_handle_t made[2] = {};
  for (int i = 0; i < 2; i++) if (i ? rx : tx) {
    auto *ch = made[i] = new i2s_channel_obj_t;
    ch->port = port; ch->sends = !i; ch->old = old; ch->anywhere = config->id == I2S_NUM_AUTO; ch->c = *config; ch->c.id = static_cast<i2s_port_t>(port);
    ch->done = xQueueCreate(config->dma_desc_num - 1, sizeof(int)); ch->open = simSemaphoreCreate(0, 1, 0);
    ALONE;
    channels.push_back(ch);
  }
  if (tx) *tx = made[0];
  if (rx) *rx = made[1];
  if (tx && rx) { made[0]->pair = made[1]; made[1]->pair = made[0]; }
  return ESP_OK;
}
esp_err_t i2s_new_channel(const i2s_chan_config_t *config, i2s_chan_handle_t *tx, i2s_chan_handle_t *rx) { return simI2sOpen(config, tx, rx, false); }
esp_err_t i2s_del_channel(i2s_chan_handle_t ch) {
  if (!ch) return ESP_ERR_INVALID_ARG;
  if (esp_err_t e = need(!ch->on, "Call i2s_channel_disable() before i2s_del_channel().")) return e;
  { ALONE; channels.erase(std::remove(channels.begin(), channels.end(), ch), channels.end()); if (ch->pair) ch->pair->pair = nullptr; }
  vQueueDelete(ch->done); vQueueDelete(ch->open);
  delete ch;
  return ESP_OK;
}
simI2sFormat simI2sNow(i2s_chan_handle_t ch) { return ch->f; }
esp_err_t simI2sInit(i2s_chan_handle_t ch, const simI2sFormat *f, bool again) {
  if (ch->on || ch->ready != again) return ESP_ERR_INVALID_STATE;
  if (f->rate > 192000) hint("I2S cannot send or receive %u numbers in a second.", static_cast<unsigned>(f->rate));
  if (!f->rate || f->rate > 192000 || f->bits < 8 || f->words < 1 || (!(f->sides & 3) && !f->old)) return ESP_ERR_INVALID_ARG;
  if (!f->pdm && !f->old && f->slot == 24 && f->multiple % 3) { hint("I2S does not start with 24 bits, because its clock does not fit. Use 32 bits. With driver/i2s_std.h, you can also write clk_cfg.mclk_multiple = I2S_MCLK_MULTIPLE_384."); return ESP_ERR_INVALID_ARG; }
  if (f->raw || (f->pdm && !ch->sends && !board.pdm)) { hint("The simulator knows no raw PDM data.%s", board.pdm || ch->sends ? "" : " And this chip cannot turn PDM into numbers by itself. Use a microphone with I2S, such as the INMP441."); return ESP_ERR_NOT_SUPPORTED; }
  if (f->pdm && ch->port) { hint("PDM works only at I2S_NUM_0, and this channel has the other port."); return ESP_ERR_INVALID_ARG; }
  for (int pin : {f->clk, f->ws, ch->sends ? f->out : f->in, f->mclk}) if (pin >= 0 && !among(board.gpio, pin)) { hint("I2S: this chip has no GPIO %d.", pin); return ESP_ERR_INVALID_ARG; }
  for (int pin : {f->clk, f->ws, ch->sends ? f->out : -1, f->mclk}) if (among(board.readOnly, pin)) { hint("GPIO %d can only read. For I2S, it can only be the pin for data in.", pin); return ESP_ERR_INVALID_ARG; }
  if (const size_t all = ch->c.dma_desc_num * std::min<size_t>(4092, ch->c.dma_frame_num * static_cast<size_t>(f->words * (f->bits > 16 ? 4 : 2))), free = ESP.getFreeHeap(); all > free) {
    hint("The buffers for I2S need %u KB of memory, and the board has only %u KB. Make them smaller.", static_cast<unsigned>(all / 1024), static_cast<unsigned>(free / 1024));
    return ESP_ERR_NO_MEM;
  }
  std::lock_guard<std::recursive_mutex> quiet(interruptLock);
  ALONE;
  if (!again && !f->pdm && !f->old && !ch->pair) for (i2s_chan_handle_t other : channels) if (other->port == ch->port && other->sends != ch->sends && other->ready) {
    if (same(other->f, *f)) { ch->pair = other; other->pair = ch; break; }   // the driver makes a pair of them
    if (!first()) break;   // on the newer chips, each direction has its own clock and its own pins
    int free = -1;
    if (ch->anywhere) for (int n = 0; n < board.i2s; n++) if (std::none_of(channels.begin(), channels.end(), [&](i2s_chan_handle_t o) { return o->port == n && o->sends == ch->sends; })) free = n;
    if (free < 0) { hint("On the first ESP32, sound out and sound in of one port need exactly the same settings and pins. Use I2S_NUM_0 for the one and I2S_NUM_1 for the other, or I2S_NUM_AUTO for both."); return ESP_ERR_INVALID_ARG; }
    ch->port = free; ch->c.id = static_cast<i2s_port_t>(free);
    break;
  }
  ch->f = *f; ch->w = onWires(ch, *f); ch->own = ch->w.rate; ch->ready = true;
  clocks(ch);
  const int even = f->bits > 16 ? 4 : 2, size = (f->old ? even : ch->bytes = first() ? even : (f->bits + 7) / 8) * f->words;   // the first ESP32 keeps every number in 2 or in 4 bytes. The older driver always counts this way
  if (f->old) ch->bytes = first() ? even : (f->bits + 7) / 8;
  ch->step = ch->bytes * ch->w.words;
  ch->frames = static_cast<int>(std::min<uint32_t>(ch->c.dma_frame_num, 4092u / static_cast<uint32_t>(size))) * size / ch->step;   // a buffer cannot be bigger than 4092 bytes
  ch->ring.assign(ch->c.dma_desc_num, std::string(static_cast<size_t>(ch->frames) * ch->step, '\0'));
  ch->places.clear();
  for (std::string &b : ch->ring) ch->places.push_back(&b[0]);
  ch->mine = -1; ch->at = 0;
  return ESP_OK;
}
esp_err_t i2s_channel_enable(i2s_chan_handle_t ch) {
  if (!ch) return ESP_ERR_INVALID_ARG;
  if (esp_err_t e = need(ch->ready, "i2s_channel_enable() needs i2s_channel_init_std_mode() or another init first.")) return e;
  if (ch->on) return ESP_ERR_INVALID_STATE;
  for (int pin : {ch->f.clk, ch->f.ws, ch->sends ? ch->f.out : ch->f.in, ch->f.mclk}) if (pin >= 0) busTakes(static_cast<uint8_t>(pin), "I2S");
  std::lock_guard<std::recursive_mutex> quiet(interruptLock);
  xQueueReset(ch->done);
  ch->mine = -1; ch->at = 0; ch->turn = 0; ch->start = realMicros(); ch->on = true;
  tell(ch);
  next(ch);
  if (i2s_chan_handle_t rx = ch->pair; rx && rx->on && follows(rx)) { rx->start += realMicros() - timeOf(rx, rx->turn); tell(rx); next(rx); }
  xSemaphoreGive(ch->open);
  return ESP_OK;
}
esp_err_t i2s_channel_disable(i2s_chan_handle_t ch) {
  if (!ch) return ESP_ERR_INVALID_ARG;
  if (!ch->on.exchange(false)) return ESP_ERR_INVALID_STATE;
  const int none = -1;
  xQueueReset(ch->done); xQueueSend(ch->done, &none, 0);
  xSemaphoreTake(ch->open, portMAX_DELAY);   // a task that writes or reads now must come to its end first
  std::lock_guard<std::recursive_mutex> quiet(interruptLock);
  if (ch->alarm) forget(ch->alarm);
  ch->alarm = 0; ch->mine = -1; ch->at = 0;
  ALONE;
  flush(ch); tell(ch);
  if (i2s_chan_handle_t rx = ch->pair; rx && rx->on && follows(rx)) { if (rx->alarm) forget(rx->alarm); rx->alarm = 0; tell(rx); }
  return ESP_OK;
}
esp_err_t i2s_channel_write(i2s_chan_handle_t ch, const void *data, size_t size, size_t *written, uint32_t ms) { return !ch || !data || !ch->sends ? ESP_ERR_INVALID_ARG : transfer(ch, static_cast<uint8_t *>(const_cast<void *>(data)), size, written, ms); }
esp_err_t i2s_channel_read(i2s_chan_handle_t ch, void *data, size_t size, size_t *read, uint32_t ms) { return !ch || !data || ch->sends ? ESP_ERR_INVALID_ARG : transfer(ch, static_cast<uint8_t *>(data), size, read, ms); }
esp_err_t i2s_channel_preload_data(i2s_chan_handle_t ch, const void *data, size_t size, size_t *loaded) {
  if (!ch || !data || !loaded || !ch->sends) return ESP_ERR_INVALID_ARG;
  if (!ch->ready || ch->on) return ESP_ERR_INVALID_STATE;
  ALONE;
  *loaded = 0;
  if (ch->mine < 0) ch->mine = 0;
  while (size) {
    if (ch->at == ch->ring[0].size()) { if (ch->mine + 1 == static_cast<int>(ch->ring.size())) break; ch->mine++; ch->at = 0; }
    const size_t n = std::min(size, ch->ring[0].size() - ch->at);
    memcpy(&ch->ring[static_cast<size_t>(ch->mine)][ch->at], static_cast<const char *>(data) + *loaded, n);
    ch->at += n; *loaded += n; size -= n;
  }
  return ESP_OK;
}
esp_err_t i2s_channel_register_event_callback(i2s_chan_handle_t ch, const i2s_event_callbacks_t *calls, void *user) {
  if (!ch || !calls) return ESP_ERR_INVALID_ARG;
  if (esp_err_t e = need(!ch->on, "Call i2s_channel_register_event_callback() before i2s_channel_enable().")) return e;
  ch->calls = *calls; ch->user = user;
  return ESP_OK;
}
esp_err_t i2s_channel_get_info(i2s_chan_handle_t ch, i2s_chan_info_t *info) {
  if (!ch || !info) return ESP_ERR_INVALID_ARG;
  *info = {};
  info->id = static_cast<i2s_port_t>(ch->port); info->role = ch->c.role; info->dir = ch->sends ? I2S_DIR_TX : I2S_DIR_RX; info->mode = !ch->ready ? static_cast<i2s_comm_mode_t>(first() ? 2 : 3) : ch->f.pdm ? I2S_COMM_MODE_PDM : I2S_COMM_MODE_STD;
  info->is_enabled = ch->on; info->pair_chan = ch->pair; info->total_dma_buf_size = ch->ready ? static_cast<uint32_t>(ch->ring.size() * ch->ring[0].size()) : 0;
  info->sclk_hz = 160000000; info->mclk_hz = static_cast<uint32_t>(fast(ch)); info->bclk_hz = ch->f.pdm ? info->mclk_hz / 8 : ch->f.rate * static_cast<uint32_t>(2 * ch->f.slot);
  return ESP_OK;
}
}

// ---------- for the older driver, see i2s_old.cpp ----------
void simI2sWires(i2s_chan_handle_t ch, const simI2sFormat *f) {
  if (ch->on) for (auto [is, was] : {std::pair(f->clk, ch->f.clk), std::pair(f->ws, ch->f.ws), std::pair(ch->sends ? f->out : f->in, ch->sends ? ch->f.out : ch->f.in), std::pair(f->mclk, ch->f.mclk)}) if (is >= 0 && is != was) busTakes(static_cast<uint8_t>(is), "I2S");
  ALONE;
  ch->f.clk = f->clk; ch->f.ws = f->ws; ch->f.out = f->out; ch->f.in = f->in; ch->f.mclk = f->mclk;
  if (ch->on) { flush(ch); tell(ch); }
}
void simI2sEmpty(i2s_chan_handle_t ch) { ALONE; for (std::string &buffer : ch->ring) buffer.assign(buffer.size(), '\0'); }
int simI2sBytes(i2s_chan_handle_t ch) { return ch->frames * ch->step; }
bool simI2sLate(i2s_chan_handle_t ch) { return !uxQueueSpacesAvailable(ch->done); }

/** pinMode() and other functions give a pin of I2S another task. The class of the ESP32 package ends then. The driver below it goes on, but this pin has no signal any more. */
void sim::soundLoses(uint8_t pin, const char *function) {
  I2SClass *object = nullptr;
  { ALONE; for (I2SClass *o : objects) if (o->simUses(pin)) object = o; }
  if (object) { hint("%s() took GPIO %d away from I2S, so the sound has ended. Do not call it after I2S.begin().", function, pin); object->end(); return; }
  ALONE;
  for (i2s_chan_handle_t ch : channels) {
    bool lost = false;
    for (int *p : {&ch->f.clk, &ch->f.ws, &ch->f.out, &ch->f.in}) if (*p == pin && ch->on) { *p = -1; lost = true; }
    if (lost) { hint("%s() took GPIO %d away from I2S. Do not call it after i2s_channel_enable().", function, pin); tell(ch); }
  }
}

// ---------- the class of the ESP32 package ----------
I2SClass::I2SClass() {}
I2SClass::~I2SClass() { end(); }
bool I2SClass::simUses(int pin) const { return (tx_.channel || rx_.channel) && (std::count(pins_, pins_ + 5, pin) + std::count(pdmOut_, pdmOut_ + 3, pin) * (mode_ == I2S_MODE_PDM_TX) + std::count(pdmIn_, pdmIn_ + 5, pin) * (mode_ == I2S_MODE_PDM_RX)) > 0; }
static void take(int8_t *pins, std::initializer_list<int8_t> numbers) { for (int8_t n : numbers) *pins++ = static_cast<int8_t>(gpioOf(n)); }
void I2SClass::setPins(int8_t bclk, int8_t ws, int8_t dout, int8_t din, int8_t mclk) { take(pins_, {bclk, ws, dout, din, mclk}); }
void I2SClass::setInverted(bool, bool ws, bool) { turnedWs_ = ws; }
void I2SClass::setPinsPdmTx(int8_t clk, int8_t dout0, int8_t dout1) { take(pdmOut_, {clk, dout0, dout1}); }
void I2SClass::setPinsPdmRx(int8_t clk, int8_t din0, int8_t din1, int8_t din2, int8_t din3) { take(pdmIn_, {clk, din0, din1, din2, din3}); }

static int usualSides(i2s_slot_mode_t words) { return words == I2S_SLOT_MODE_MONO && first() ? 1 : 3; }
bool I2SClass::open(Way &way, simI2sFormat f) {
  way.rate = f.rate; way.bits = static_cast<i2s_data_bit_width_t>(f.bits); way.words = static_cast<i2s_slot_mode_t>(f.words);
  return !(error_ = simI2sInit(way.channel, &f, false)) && !(error_ = i2s_channel_enable(way.channel));
}
bool I2SClass::begin(i2s_mode_t mode, uint32_t rate, i2s_data_bit_width_t bits, i2s_slot_mode_t words, int8_t sides) {
  if (mode >= I2S_MODE_MAX) return false;
  end();
  for (int pin : mode == I2S_MODE_PDM_TX ? std::vector<int>(pdmOut_, pdmOut_ + 3) : mode == I2S_MODE_PDM_RX ? std::vector<int>(pdmIn_, pdmIn_ + 5) : std::vector<int>(pins_, pins_ + 5)) if (pin >= 0) soundLoses(static_cast<uint8_t>(pin), "Another I2S.begin");
  mode_ = mode;
  if (mode == 1) { hint("The simulator knows I2S only with one or two sides. I2S_MODE_TDM is for more."); return false; }
  const bool pdm = mode != I2S_MODE_STD;
  const int8_t *p = mode == I2S_MODE_PDM_TX ? pdmOut_ : mode == I2S_MODE_PDM_RX ? pdmIn_ : pins_;
  const int out = mode == I2S_MODE_PDM_TX ? p[1] : pdm ? -1 : p[2], in = mode == I2S_MODE_PDM_RX ? p[1] : pdm ? -1 : p[3];
  if (p[0] < 0 && out < 0 && in < 0) hint("Call %s before I2S.begin().", mode == I2S_MODE_PDM_RX ? "I2S.setPinsPdmRx()" : mode == I2S_MODE_PDM_TX ? "I2S.setPinsPdmTx()" : "I2S.setPins()");
  i2s_chan_config_t config = I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_AUTO, I2S_ROLE_MASTER);
  config.auto_clear = true;
  if (out >= 0 || in >= 0 || pdm) if ((error_ = i2s_new_channel(&config, out >= 0 || mode == I2S_MODE_PDM_TX ? &tx_.channel : nullptr, in >= 0 || mode == I2S_MODE_PDM_RX ? &rx_.channel : nullptr))) return false;
  simI2sFormat f = {rate, bits, pdm ? 16 : static_cast<int>(bits), words, pdm ? words == I2S_SLOT_MODE_MONO && !tx_.channel ? 1 : 3 : sides >= 0 && sides <= 3 ? sides : usualSides(words), pdm, false, !pdm, false, p[0], pdm ? -1 : p[1], out, in, pdm ? -1 : p[4], 0, 256, false, !pdm && turnedWs_, false, false, false};
  if (tx_.channel && !open(tx_, f)) return false;
  if (rx_.channel && !open(rx_, f)) return false;
  change_ = I2S_RX_TRANSFORM_NONE;
  ALONE;
  objects.push_back(this);
  return true;
}
bool I2SClass::end() {
  { ALONE; objects.erase(std::remove(objects.begin(), objects.end(), this), objects.end()); }
  if (mode_ == I2S_MODE_MAX) return true;
  for (Way *way : {&tx_, &rx_}) if (way->channel) {
    if ((error_ = i2s_channel_disable(way->channel))) return false;   // begin() did not work. The real class then keeps the port, too
    i2s_del_channel(way->channel);
    way->channel = nullptr;
  }
  mode_ = I2S_MODE_MAX;
  return true;
}
bool I2SClass::again(Way &way, uint32_t rate, i2s_data_bit_width_t bits, i2s_slot_mode_t words, int sides) {
  if (way.rate == rate && way.bits == bits && way.words == words) return true;
  simI2sFormat f = simI2sNow(way.channel);
  f.rate = rate; f.bits = f.slot = bits; f.words = words; f.sides = sides >= 0 && sides <= 3 ? sides : usualSides(words); f.late = true; f.pdm = false;
  if ((error_ = i2s_channel_disable(way.channel)) || (error_ = simI2sInit(way.channel, &f, true)) || (error_ = i2s_channel_enable(way.channel))) return false;
  way.rate = rate; way.bits = bits; way.words = words;
  return true;
}
bool I2SClass::configureTX(uint32_t rate, i2s_data_bit_width_t bits, i2s_slot_mode_t words, int8_t sides) { return tx_.channel && again(tx_, rate, bits, words, sides); }
bool I2SClass::configureRX(uint32_t rate, i2s_data_bit_width_t bits, i2s_slot_mode_t words, i2s_rx_transform_t want) {
  if (!rx_.channel) return false;
  const bool same = rx_.rate == rate && rx_.bits == bits && rx_.words == words;
  return again(rx_, rate, bits, words, -1) && ((same && want == change_) || change(want));
}
/** The class can make 16 bit out of 32, or one side out of two. Then it also says that it has 16 bit, or one side. */
bool I2SClass::change(i2s_rx_transform_t want) {
  if (want == I2S_RX_TRANSFORM_32_TO_16) { if (rx_.bits != I2S_DATA_BIT_WIDTH_32BIT) return false; rx_.bits = I2S_DATA_BIT_WIDTH_16BIT; }
  else if (want == I2S_RX_TRANSFORM_16_STEREO_TO_MONO) { if (rx_.words != I2S_SLOT_MODE_STEREO) return false; rx_.words = I2S_SLOT_MODE_MONO; }
  else if (want != I2S_RX_TRANSFORM_NONE) return false;
  change_ = want;
  return true;
}

size_t I2SClass::write(const uint8_t *data, size_t size) {
  size_t all = 0;
  error_ = ESP_FAIL;
  if (!tx_.channel) { hint(rx_.channel ? "This I2S object only receives. For sound out, setPins() or setPinsPdmTx() needs a pin for data out." : "I2S.write() needs I2S.begin() first."); return 0; }
  while (all < size) {
    size_t n = 0;
    error_ = i2s_channel_write(tx_.channel, data + all, size - all, &n, timeout_);
    setWriteError(error_);
    if (error_) return all;
    all += n;
  }
  return all;
}
size_t I2SClass::readBytes(char *out, size_t size) {
  size_t all = 0;
  error_ = ESP_FAIL;
  if (!rx_.channel) { hint(tx_.channel ? "This I2S object only sends. For sound in, setPins() needs a pin for data in, as the fourth number." : "I2S.read() needs I2S.begin() first."); return 0; }
  std::vector<uint16_t> twice;
  while (all < size) {
    size_t n = 0, want = size - all;
    if (change_ == I2S_RX_TRANSFORM_NONE) error_ = i2s_channel_read(rx_.channel, out + all, want, &n, timeout_);
    else {   // both changes keep one of two 16 bit numbers
      want = std::min<size_t>(want, 1920);
      twice.assign(want, 0);
      error_ = i2s_channel_read(rx_.channel, twice.data(), want * 2, &n, timeout_);
      if (!error_) for (size_t i = 0; i + 1 < n / 2; i += 2) memcpy(out + all + i, &twice[i + (change_ == I2S_RX_TRANSFORM_32_TO_16)], 2);
      n /= 2;
    }
    if (error_) return 0;
    all += n;
  }
  return all;
}
int I2SClass::available() { return rx_.channel ? 1920 : -1; }   // the class does not ask the chip. It is always this number
int I2SClass::read() { int out = 0; const size_t size = static_cast<size_t>(rx_.bits) / 8; return readBytes(reinterpret_cast<char *>(&out), size) == size ? out : -1; }

// ---------- WAV ----------
static void put(uint8_t *at, uint32_t value, int bytes) { for (int i = 0; i < bytes; i++) at[i] = static_cast<uint8_t>(value >> (8 * i)); }
static uint32_t get(const uint8_t *at, int bytes) { uint32_t v = 0; for (int i = 0; i < bytes; i++) v |= static_cast<uint32_t>(at[i]) << (8 * i); return v; }
uint8_t *I2SClass::recordWAV(size_t seconds, size_t *size) {
  const uint32_t rate = rx_.rate, bits = static_cast<uint32_t>(rx_.bits), sides = static_cast<uint32_t>(rx_.words), length = static_cast<uint32_t>(seconds) * rate * (bits / 8) * sides;
  *size = 0;
  if (const size_t most = std::max(ESP.getMaxAllocHeap(), ESP.getMaxAllocPsram()); length + 44 > most) {
    hint("recordWAV(%u) needs %u KB of memory in one piece, and the board has only %u KB. So it returns NULL. Record for a shorter time, or read small pieces and write each into a file.", static_cast<unsigned>(seconds), static_cast<unsigned>((length + 44) / 1024), static_cast<unsigned>(most / 1024));
    return nullptr;
  }
  auto *wav = static_cast<uint8_t *>(malloc(length + 44));
  if (!wav) return nullptr;
  memcpy(wav, "RIFF    WAVEfmt                     data    ", 44);
  put(wav + 4, length + 36, 4); put(wav + 16, 16, 4); put(wav + 20, 1, 2); put(wav + 22, sides, 2); put(wav + 24, rate, 4);
  put(wav + 28, rate * sides * bits / 8, 4); put(wav + 32, sides * bits / 8, 2); put(wav + 34, bits, 2); put(wav + 40, length, 4);
  if (readBytes(reinterpret_cast<char *>(wav + 44), length) == length) { *size = length + 44; return wav; }
  free(wav);
  return nullptr;
}
void I2SClass::playWAV(uint8_t *data, size_t size) {
  if (size < 44 || memcmp(data, "RIFF", 4) || memcmp(data + 8, "WAVE", 4)) { hint("playWAV() needs a complete WAV file, and this is none."); return; }
  if (get(data + 20, 2) != 1) { hint("playWAV() can only play WAV files with PCM data. This file has another format."); return; }
  size_t at = 36;   // other information can stand before the sound
  while (at + 8 <= size && memcmp(data + at, "data", 4)) at += 8 + get(data + at + 4, 4);
  if (at + 8 > size) { hint("This WAV file has no sound in it."); return; }
  configureTX(get(data + 24, 4), static_cast<i2s_data_bit_width_t>(get(data + 34, 2)), static_cast<i2s_slot_mode_t>(get(data + 22, 2)));
  write(data + at + 8, std::min<size_t>(get(data + at + 4, 4), size - at - 8));
}
bool I2SClass::playMP3(uint8_t *, size_t) { hint("playMP3() works only in real hardware mode. Here, use a WAV file and playWAV()."); return false; }
