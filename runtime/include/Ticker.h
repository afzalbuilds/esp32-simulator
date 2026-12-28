// Calls a function again and again, or once after some time. It has its own thread, so it also works while loop() waits.
#pragma once
#include <atomic>
#include <functional>
#include <memory>

class Ticker {
 public:
  typedef std::function<void(void)> callback_function_t;
  typedef void (*callback_with_arg_t)(void *);

  Ticker() = default;
  Ticker(const Ticker &) = delete;
  Ticker &operator=(const Ticker &) = delete;
  ~Ticker() { detach(); }

  void attach(float seconds, callback_function_t f) { start(micro(seconds), std::move(f), true); }
  void attach_ms(uint64_t ms, callback_function_t f) { start(ms * 1000, std::move(f), true); }
  void attach_us(uint64_t us, callback_function_t f) { start(us, std::move(f), true); }
  void once(float seconds, callback_function_t f) { start(micro(seconds), std::move(f), false); }
  void once_ms(uint64_t ms, callback_function_t f) { start(ms * 1000, std::move(f), false); }
  void once_us(uint64_t us, callback_function_t f) { start(us, std::move(f), false); }

  template <typename T> void attach(float seconds, void (*f)(T), T value) { attach(seconds, [f, value] { f(value); }); }
  template <typename T> void attach_ms(uint64_t ms, void (*f)(T), T value) { attach_ms(ms, [f, value] { f(value); }); }
  template <typename T> void once(float seconds, void (*f)(T), T value) { once(seconds, [f, value] { f(value); }); }
  template <typename T> void once_ms(uint64_t ms, void (*f)(T), T value) { once_ms(ms, [f, value] { f(value); }); }

  void detach();
  void restart_ms(uint64_t ms) { restart_us(ms * 1000); }   // the same function again, with a new time
  void restart_us(uint64_t us);
  bool active() const;

 private:
  struct State;
  static uint64_t micro(float seconds) { return static_cast<uint64_t>(seconds * 1e6); }
  void start(uint64_t us, callback_function_t f, bool again);
  std::shared_ptr<State> state_;
};
