// Sound over I2S, the easy way: for an amplifier such as the MAX98357A, a microphone such as the INMP441, or the PDM microphone of a board.
// The functions behave as in the ESP32 package 3.x. The real work is in runtime/src/i2s.cpp.
#pragma once
#include "Arduino.h"
#include "driver/i2s_pdm.h"
#include "driver/i2s_std.h"
#include "esp_err.h"

typedef enum { I2S_MODE_STD = 0,
#if SOC_I2S_SUPPORTS_TDM
  I2S_MODE_TDM = 1,
#endif
  I2S_MODE_PDM_TX = 2, I2S_MODE_PDM_RX = 3, I2S_MODE_MAX = 4 } i2s_mode_t;
typedef enum { I2S_RX_TRANSFORM_NONE, I2S_RX_TRANSFORM_32_TO_16, I2S_RX_TRANSFORM_16_STEREO_TO_MONO, I2S_RX_TRANSFORM_MAX } i2s_rx_transform_t;

class I2SClass : public Stream {
 public:
  I2SClass();
  ~I2SClass();
  void setPins(int8_t bclk, int8_t ws, int8_t dout, int8_t din = -1, int8_t mclk = -1);
  void setInverted(bool bclk, bool ws, bool mclk = false);
  void setPinsPdmTx(int8_t clk, int8_t dout0, int8_t dout1 = -1);
  void setPinsPdmRx(int8_t clk, int8_t din0, int8_t din1 = -1, int8_t din2 = -1, int8_t din3 = -1);
  void setInvertedPdm(bool clk) { turnedPdm_ = clk; }
  bool begin(i2s_mode_t mode, uint32_t rate, i2s_data_bit_width_t bits, i2s_slot_mode_t words, int8_t sides = -1);
  bool configureTX(uint32_t rate, i2s_data_bit_width_t bits, i2s_slot_mode_t words, int8_t sides = -1);
  bool configureRX(uint32_t rate, i2s_data_bit_width_t bits, i2s_slot_mode_t words, i2s_rx_transform_t change = I2S_RX_TRANSFORM_NONE);
  bool end();

  size_t readBytes(char *out, size_t size) override;
  size_t readBytes(uint8_t *out, size_t size) override { return readBytes(reinterpret_cast<char *>(out), size); }
  size_t write(const uint8_t *data, size_t size) override;
  size_t write(uint8_t b) override { return write(&b, 1); }
  using Print::write;
  int available() override;
  int peek() override { return -1; }
  int read() override;

  i2s_chan_handle_t txChan() { return tx_.channel; }
  uint32_t txSampleRate() { return tx_.rate; }
  i2s_data_bit_width_t txDataWidth() { return tx_.bits; }
  i2s_slot_mode_t txSlotMode() { return tx_.words; }
  i2s_chan_handle_t rxChan() { return rx_.channel; }
  uint32_t rxSampleRate() { return rx_.rate; }
  i2s_data_bit_width_t rxDataWidth() { return rx_.bits; }
  i2s_slot_mode_t rxSlotMode() { return rx_.words; }
  int lastError() { return error_; }

  uint8_t *recordWAV(size_t seconds, size_t *size);   // free() it when you do not need it any more
  void playWAV(uint8_t *data, size_t size);
  bool playMP3(uint8_t *data, size_t size);            // only in real hardware mode

  bool simUses(int gpio) const;

 private:
  struct Way { i2s_chan_handle_t channel = nullptr; uint32_t rate = 0; i2s_data_bit_width_t bits = I2S_DATA_BIT_WIDTH_16BIT; i2s_slot_mode_t words = I2S_SLOT_MODE_STEREO; } tx_, rx_;
  bool open(Way &way, simI2sFormat format);
  bool again(Way &way, uint32_t rate, i2s_data_bit_width_t bits, i2s_slot_mode_t words, int sides);
  bool change(i2s_rx_transform_t change);
  esp_err_t error_ = ESP_OK;
  int mode_ = I2S_MODE_MAX;
  i2s_rx_transform_t change_ = I2S_RX_TRANSFORM_NONE;
  int8_t pins_[5] = {-1, -1, -1, -1, -1}, pdmOut_[3] = {-1, -1, -1}, pdmIn_[5] = {-1, -1, -1, -1, -1};   // BCLK, WS, out, in, MCLK. PDM: the clock, then the data
  bool turnedWs_ = false, turnedPdm_ = false;
};
