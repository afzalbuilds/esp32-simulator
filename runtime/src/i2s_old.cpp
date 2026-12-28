// The older driver for sound (driver/i2s.h). It stands on the newer one in i2s.cpp. It has a file of its own, because its i2s_mode_t is not the one of ESP_I2S.h.
// The real driver ran as firmware on the emulated chips and gave its answers there. These are the same, also the strange ones.
#include <algorithm>
#include <cstring>
#include <string>

#include "../include/Arduino.h"
#include "../include/driver/i2s.h"
#include "../include/driver/i2s_common.h"
#include "sim.h"
#include "tasks.h"

using namespace sim;

namespace {
struct Port { i2s_chan_handle_t tx = nullptr, rx = nullptr; simI2sFormat f = {}; bool right = false; QueueHandle_t events = nullptr; };   // right: the sketch did choose the right side
std::atomic<Port *> installed[2];

bool first() { return !board.open; }   // the first ESP32 is an older generation
bool exists(i2s_port_t n) { return static_cast<int>(n) >= 0 && static_cast<int>(n) < board.i2s; }
esp_err_t crash(const char *what, const char *function = "") { hint((std::string("%s") + what + " On the board this is a crash.").c_str(), function); return ESP_FAIL; }
esp_err_t early(const char *function) { return crash("() is called before i2s_driver_install().", function); }

/** The real driver divides by these numbers. A chip with one core does not notice it. */
esp_err_t zero(const char *what) { if (board.cores > 1) return crash(what); hint("%s There is no sound then.", what); return ESP_ERR_INVALID_ARG; }

/** After each buffer. The queue of the sketch gets what happened. When it is full, the new events are lost. */
bool happened(i2s_chan_handle_t ch, i2s_event_data_t *data, void *user) {
  const Port *p = static_cast<Port *>(user);
  i2s_event_t event = {I2S_EVENT_DMA_ERROR, data->size};
  for (const i2s_event_type_t type : {ch == p->tx ? I2S_EVENT_TX_Q_OVF : I2S_EVENT_RX_Q_OVF, ch == p->tx ? I2S_EVENT_TX_DONE : I2S_EVENT_RX_DONE}) {
    event.type = type;
    if (type == I2S_EVENT_TX_DONE || type == I2S_EVENT_RX_DONE || simI2sLate(ch)) xQueueSendFromISR(p->events, &event, nullptr);
  }
  return false;
}

/** The settings of the port for one direction. */
simI2sFormat way(const Port *p, i2s_chan_handle_t ch) {
  simI2sFormat f = p->f;
  if (ch != p->tx && f.pdm && first() && f.words == 1) f.sides = 1;   // it never chooses the side
  if (ch == p->tx || !f.pdm || first() || f.words == 2) return f;
  hint("On the %s, the older driver gives no numbers for PDM with one side. Use I2S_CHANNEL_FMT_RIGHT_LEFT, or the newer ESP_I2S.h.", board.chip);
  f.sides = 0;
  return f;
}
esp_err_t start(Port *p, bool on) {
  for (i2s_chan_handle_t ch : {p->tx, p->rx}) if (ch) { if (on) i2s_channel_enable(ch); else i2s_channel_disable(ch); }   // twice is no mistake here
  return ESP_OK;
}
void close(Port *p) {
  for (i2s_chan_handle_t ch : {p->tx, p->rx}) if (ch) { i2s_channel_disable(ch); i2s_del_channel(ch); }
  if (p->events) vQueueDelete(p->events);
  delete p;
}
void widths(simI2sFormat &f, int bits, int slot, bool pcm) { f.bits = bits; f.slot = f.pdm ? 16 : std::max(bits, slot); f.width = pcm ? 1 : bits; }   // WS changes after the bits of a number, also when a side is longer

/** Writes or reads. When the port stops, the task waits for the next i2s_start(). When the time is over, it returns with fewer bytes. */
esp_err_t carry(i2s_port_t n, bool out, char *data, size_t size, size_t *done, TickType_t wait) {
  const char *function = out ? "i2s_write" : "i2s_read";
  if (!exists(n)) return ESP_ERR_INVALID_ARG;
  Port *p = installed[n];
  if (!p) return early(function);
  if (!done) return crash("() needs a variable for the number of bytes, and not NULL.", function);
  *done = 0;
  i2s_chan_handle_t ch = out ? p->tx : p->rx;
  if (!ch) { hint("%s() needs %s in the mode of the driver.", function, out ? "I2S_MODE_TX" : "I2S_MODE_RX"); return ESP_ERR_INVALID_ARG; }
  if (!data && size) return crash("() has no data: the address is NULL.", function);
  if ((out ? p->f.out : p->f.in) < 0) hint("%s() has no pin for the sound. Call i2s_set_pin() with %s first.", function, out ? "data_out_num" : "data_in_num");
  for (uint32_t since = millis(); *done < size && installed[n] == p;) {
    size_t part = 0;
    const uint32_t left = wait == portMAX_DELAY ? 50 : std::min<uint32_t>(50, wait - std::min<uint32_t>(wait, millis() - since));   // in short pieces, because another task can uninstall the driver
    if (out) i2s_channel_write(ch, data + *done, size - *done, &part, left); else i2s_channel_read(ch, data + *done, size - *done, &part, left);
    *done += part;
    if (part) since = millis(); else if (wait != portMAX_DELAY && millis() - since >= wait) break;
  }
  return ESP_OK;
}
}  // namespace

extern "C" {
esp_err_t simI2sInstall(i2s_port_t n, const simI2sOld *s, int places, void *queue) {
  auto wrong = [](esp_err_t e, const char *text) { hint("%s", text); return e; };
  if (!exists(n)) { hint("The %s has only %s.", board.chip, board.i2s > 1 ? "I2S_NUM_0 and I2S_NUM_1" : "I2S_NUM_0"); return ESP_ERR_INVALID_ARG; }
  if (installed[n]) return wrong(ESP_ERR_INVALID_STATE, "i2s_driver_install() works only once for a port. Call i2s_driver_uninstall() first.");
  if (!(s->mode & (I2S_MODE_TX | I2S_MODE_RX))) return wrong(ESP_ERR_INVALID_ARG, "The mode of the I2S driver needs I2S_MODE_TX (sound out) or I2S_MODE_RX (sound in).");
  if (s->count < 2 || s->count > 128) return wrong(ESP_ERR_INVALID_ARG, "dma_buf_count must be a number from 2 to 128.");
  if (s->length < 8 || s->length > 1024) return wrong(ESP_ERR_INVALID_ARG, "dma_buf_len must be a number from 8 to 1024.");
  if (!first() && (s->format < 1 || s->format > 12)) return wrong(ESP_ERR_INVALID_ARG, "The I2S driver needs a format. Write .communication_format = I2S_COMM_FORMAT_STAND_I2S");
  if (s->mode & I2S_MODE_PDM && n) return wrong(ESP_ERR_INVALID_ARG, "PDM works only at I2S_NUM_0.");
  if (s->mode & 48) return wrong(ESP_ERR_NOT_SUPPORTED, "The simulator knows no sound at the DAC or the analog pins (I2S_MODE_DAC_BUILT_IN, I2S_MODE_ADC_BUILT_IN). Use an amplifier or a microphone with I2S.");
  if (!(s->mode & I2S_MODE_MASTER)) return wrong(ESP_ERR_NOT_SUPPORTED, "The simulator knows I2S only with the clock of the board. Write I2S_MODE_MASTER in the mode.");
  if (s->sides > I2S_CHANNEL_FMT_ONLY_LEFT) return wrong(ESP_ERR_NOT_SUPPORTED, "The simulator knows I2S only with one or two sides, not with I2S_CHANNEL_FMT_MULTIPLE.");
  if (!s->rate) return zero("The sample rate of I2S is 0.");
  auto *p = new Port;
  i2s_chan_config_t c = I2S_CHANNEL_DEFAULT_CONFIG(n, I2S_ROLE_MASTER);
  c.dma_desc_num = static_cast<uint32_t>(s->count); c.dma_frame_num = static_cast<uint32_t>(s->length); c.auto_clear = s->clear;
  esp_err_t e = simI2sOpen(&c, s->mode & I2S_MODE_TX ? &p->tx : nullptr, s->mode & I2S_MODE_RX ? &p->rx : nullptr, true);
  simI2sFormat &f = p->f;
  f.rate = s->rate; f.pdm = (s->mode & I2S_MODE_PDM) != 0; f.old = true; f.multiple = s->multiple;
  f.words = s->sides < I2S_CHANNEL_FMT_ONLY_RIGHT ? 2 : 1; p->right = s->sides == I2S_CHANNEL_FMT_ALL_RIGHT || s->sides == I2S_CHANNEL_FMT_ONLY_RIGHT; f.sides = s->sides == I2S_CHANNEL_FMT_RIGHT_LEFT ? 3 : p->right ? 2 : 1;
  f.late = (s->format & 4) != 0 || s->format == 1; f.first = (s->format & 4) != 0;
  f.end = !first() && !s->start; f.big = s->big; f.reversed = s->reversed;
  widths(f, s->bits, s->slot, f.first);
  f.clk = f.ws = f.out = f.in = f.mclk = -1;
  if (!e && queue && places > 0) *static_cast<QueueHandle_t *>(queue) = p->events = xQueueCreate(static_cast<UBaseType_t>(places), sizeof(i2s_event_t));
  i2s_event_callbacks_t calls = {};
  calls.on_recv = calls.on_sent = happened;
  for (i2s_chan_handle_t ch : {p->tx, p->rx}) if (!e && ch) { const simI2sFormat mine = way(p, ch); if (p->events) i2s_channel_register_event_callback(ch, &calls, p); e = simI2sInit(ch, &mine, false); }
  if (e) { close(p); return e; }
  installed[n] = p;
  return start(p, true);
}
esp_err_t i2s_driver_uninstall(i2s_port_t n) {
  if (!exists(n)) return ESP_ERR_INVALID_ARG;
  Port *p = installed[n].exchange(nullptr);
  if (!p) return ESP_ERR_INVALID_STATE;
  close(p);
  return ESP_OK;
}
esp_err_t i2s_set_pin(i2s_port_t n, const i2s_pin_config_t *pin) {
  if (!exists(n) || (!pin && !first())) return ESP_ERR_INVALID_ARG;
  if (!pin) return i2s_set_dac_mode(I2S_DAC_CHANNEL_BOTH_EN);
  Port *p = installed[n];
  if (!p) return early("i2s_set_pin");
  for (int io : {pin->mck_io_num, pin->bck_io_num, pin->ws_io_num, pin->data_out_num, pin->data_in_num}) if (io != I2S_PIN_NO_CHANGE && !among(board.gpio, io)) { hint("I2S: this chip has no GPIO %d.", io); return ESP_ERR_INVALID_ARG; }
  if (first() && pin->mck_io_num > 3) { hint("On the first ESP32, the fast clock of I2S (mck_io_num) can only come out at GPIO 0, 1 or 3."); return ESP_ERR_INVALID_ARG; }
  if (!pin->mck_io_num && pins[0].mode) hint("mck_io_num is not set, so it is 0, and the fast clock of I2S now comes out at GPIO 0. The sketch did use GPIO 0 for something else. Write .mck_io_num = I2S_PIN_NO_CHANGE.");
  simI2sFormat &f = p->f;
  auto take = [](int io, int &to, bool out) { if (io < 0) return; if (out && among(board.readOnly, io)) hint("GPIO %d can only read. For I2S, it can only be the pin for data in.", io); else to = io; };
  take(pin->mck_io_num, f.mclk, true); take(pin->bck_io_num, f.clk, true); take(pin->ws_io_num, f.ws, true);
  if (p->tx) take(pin->data_out_num, f.out, true);
  if (p->rx) take(pin->data_in_num, f.in, false);
  simI2sFormat wires = f;
  if (f.pdm) { wires.clk = f.ws; wires.ws = -1; }   // PDM has one clock, and it comes out at the pin for WS
  for (i2s_chan_handle_t ch : {p->tx, p->rx}) if (ch) simI2sWires(ch, &wires);
  return ESP_OK;
}

esp_err_t i2s_write(i2s_port_t n, const void *data, size_t size, size_t *written, TickType_t wait) { return carry(n, true, static_cast<char *>(const_cast<void *>(data)), size, written, wait); }
esp_err_t i2s_read(i2s_port_t n, void *data, size_t size, size_t *read, TickType_t wait) { return carry(n, false, static_cast<char *>(data), size, read, wait); }
/** Makes the numbers wider: the new bytes are 0, and they come below the old ones. */
esp_err_t i2s_write_expand(i2s_port_t n, const void *data, size_t size, size_t fromBits, size_t toBits, size_t *written, TickType_t wait) {
  if (!exists(n)) return ESP_ERR_INVALID_ARG;
  const Port *p = installed[n];
  if (!p) return early("i2s_write_expand");
  if (!written) return crash("() needs a variable for the number of bytes, and not NULL.", "i2s_write_expand");
  *written = 0;
  const size_t from = fromBits / 8, to = toBits / 8;
  if (!size || !p->tx || !from || toBits < fromBits || size % from) return ESP_ERR_INVALID_ARG;
  if (!data) return crash("() has no data: the address is NULL.", "i2s_write_expand");
  if (simI2sBytes(p->tx) % to) { hint("i2s_write_expand() never comes back on the board here: a buffer has %d bytes, and the numbers need %d. Take another dma_buf_len.", simI2sBytes(p->tx), static_cast<int>(to)); return ESP_FAIL; }
  const char *source = static_cast<const char *>(data);
  for (const size_t most = std::max<size_t>(1, static_cast<size_t>(simI2sBytes(p->tx)) / to) * from; *written < size;) {
    const size_t part = std::min(size - *written, most);
    std::string wide(part / from * to, '\0');
    for (size_t i = 0; i < part / from; i++) memcpy(&wide[(i + 1) * to - from], source + *written + i * from, from);
    size_t done = 0;
    if (esp_err_t e = carry(n, true, &wide[0], wide.size(), &done, wait)) return e;
    *written += done / to * from;
    if (done < wide.size()) break;
  }
  return ESP_OK;
}

esp_err_t i2s_set_clk(i2s_port_t n, uint32_t rate, uint32_t bits, i2s_channel_t channels) {
  if (!exists(n)) return ESP_ERR_INVALID_ARG;
  Port *p = installed[n];
  if (!p) { hint("i2s_set_clk() is called before i2s_driver_install()."); return ESP_ERR_INVALID_ARG; }
  const int data = static_cast<int>(bits & 0xffff), slot = static_cast<int>(bits >> 16);   // some sketches write both
  if (!rate || !data) return zero("i2s_set_clk() and i2s_set_sample_rates() do not work with 0.");
  if (data % 8 || data > 32) { hint("i2s_set_clk() knows 8, 16, 24 and 32 bits, not %d.", data); return ESP_ERR_INVALID_ARG; }
  if (static_cast<int>(channels) >> 16) { hint("The simulator knows I2S only with one or two sides, not with I2S_TDM_ACTIVE_CH0 and the others."); return ESP_ERR_NOT_SUPPORTED; }
  start(p, false);
  simI2sFormat &f = p->f;
  f.rate = rate; f.words = channels == I2S_CHANNEL_MONO ? 1 : 2;
  if (f.words == 2) { f.sides = 3; p->right = false; } else f.sides = p->right ? 2 : 1;
  widths(f, data, slot, f.first);
  esp_err_t e = ESP_OK;
  for (i2s_chan_handle_t ch : {p->tx, p->rx}) if (!e && ch) { simI2sFormat mine = way(p, ch); if (f.pdm) { mine.clk = f.ws; mine.ws = -1; } e = simI2sInit(ch, &mine, true); }
  return e ? e : start(p, true);   // also when it was off before
}
esp_err_t i2s_set_sample_rates(i2s_port_t n, uint32_t rate) {
  if (!exists(n)) return ESP_ERR_INVALID_ARG;
  const Port *p = installed[n];
  return p ? i2s_set_clk(n, rate, static_cast<uint32_t>(p->f.bits), p->f.words == 1 ? I2S_CHANNEL_MONO : I2S_CHANNEL_STEREO) : early("i2s_set_sample_rates");
}
float i2s_get_clk(i2s_port_t n) { const Port *p = exists(n) ? installed[n].load() : nullptr; if (!p) early("i2s_get_clk"); return p ? static_cast<float>(p->f.rate) : 0; }
esp_err_t i2s_start(i2s_port_t n) { if (!exists(n)) return ESP_ERR_INVALID_ARG; Port *p = installed[n]; return p ? start(p, true) : early("i2s_start"); }
esp_err_t i2s_stop(i2s_port_t n) { if (!exists(n)) return ESP_ERR_INVALID_ARG; Port *p = installed[n]; return p ? start(p, false) : early("i2s_stop"); }
esp_err_t i2s_zero_dma_buffer(i2s_port_t n) {
  if (!exists(n)) return ESP_ERR_INVALID_ARG;
  const Port *p = installed[n];
  if (!p) return early("i2s_zero_dma_buffer");
  for (i2s_chan_handle_t ch : {p->tx, p->rx}) if (ch) simI2sEmpty(ch);
  return ESP_OK;
}
esp_err_t i2s_set_pdm_rx_down_sample(i2s_port_t n, i2s_pdm_dsr_t) { const Port *p = exists(n) ? installed[n].load() : nullptr; return p && p->rx && p->f.pdm ? ESP_OK : ESP_ERR_INVALID_ARG; }
esp_err_t i2s_set_pdm_tx_up_sample(i2s_port_t n, const i2s_pdm_tx_upsample_cfg_t *up) { const Port *p = exists(n) ? installed[n].load() : nullptr; return p && up && p->tx && p->f.pdm ? ESP_OK : ESP_ERR_INVALID_ARG; }
esp_err_t i2s_set_dac_mode(i2s_dac_mode_t mode) {
  if (mode >= I2S_DAC_CHANNEL_MAX) return ESP_ERR_INVALID_ARG;
  if (mode) hint("The simulator knows no sound at the DAC pins. Use an amplifier with I2S, and i2s_set_pin() with its pins.");
  return ESP_OK;
}
}
