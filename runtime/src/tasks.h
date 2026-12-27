// Inside of the runtime: tasks, interrupts and alarms.
#pragma once
#include <functional>
#include <mutex>
#include "port.h"

namespace sim {

/** Every function that waits, reads or writes calls this. A task that was deleted ends here, a suspended one waits here. */
void checkpoint();
/** Waits, but a deleted or suspended task reacts at once. */
void rest(uint64_t us);
void startTasks();                  // the calling thread becomes the loop task
[[noreturn]] void parkLoopTask();   // vTaskDelete(NULL) in setup() or loop()
struct TaskEnd {};

/** Interrupts have their own thread, so that they work while the sketch waits. No handler runs during a critical section. */
extern std::recursive_mutex interruptLock;
void interrupt(std::function<void()> handler);                          // as soon as possible
uint64_t interruptAt(uint64_t time, std::function<void()> handler);      // at this value of realMicros(). Returns a number for forget().
void forget(uint64_t alarm);
bool inInterrupt();

}  // namespace sim
