// FreeRTOS on top of the threads of this computer, and the thread for interrupts.
// What is different from the board is in docs/LIMITS.md: priorities change nothing, and a task that another task deletes or
// suspends stops at its next call of a function that waits, reads or writes.
#include <algorithm>
#include <atomic>
#include <cstring>
#include <deque>
#include <list>
#include <map>
#include <memory>
#include <string>
#include <thread>
#include <vector>
#include <system_error>

#include "../include/Arduino.h"
#include "../include/esp_timer.h"
#include "../include/freertos/FreeRTOS.h"
#include "../include/freertos/event_groups.h"
#include "../include/freertos/queue.h"
#include "../include/freertos/semphr.h"
#include "../include/freertos/stream_buffer.h"
#include "../include/freertos/task.h"
#include "../include/freertos/timers.h"
#include "sim.h"
#include "tasks.h"

using namespace sim;

static std::mutex kernel;   // protects everything in this file
typedef std::unique_lock<std::mutex> Lock;

struct tskTaskControlBlock {
  std::string name;
  UBaseType_t priority = 1;
  BaseType_t core = board.cores - 1;          // loop() runs on the last core
  uint32_t stack = 8192;
  std::atomic<bool> stopped{false};           // deleted or suspended: look at the two below
  bool deleted = false, suspended = false, ended = false, waiting = false, aborted = false;
  uint32_t notes[4] = {}; bool noted[4] = {};
  port::Signal signal;
  std::string label;
};
static std::vector<TaskHandle_t> allTasks;
static thread_local TaskHandle_t self = nullptr;
static thread_local bool handler = false;
static TaskHandle_t loopTask = nullptr;

static uint64_t endOf(TickType_t ticks) { return ticks == portMAX_DELAY ? port::kForever : realMicros() + ticks * 1000ULL; }

/** Threads that are not a task, for example the one for interrupts, get an entry when they need one. */
static TaskHandle_t me() {
  if (!self) { self = new tskTaskControlBlock; self->name = handler ? "interrupt" : "system"; self->priority = 22; self->core = 0; }
  return self;
}
static void stopHere(Lock &lock) {
  TaskHandle_t t = me();
  while (t->suspended && !t->deleted) { lock.unlock(); t->signal.wait(port::kForever); lock.lock(); }
  if (t->deleted) { lock.unlock(); throw TaskEnd(); }
  t->stopped = false;
}
void sim::checkpoint() { ports(); if (self && self->stopped) { Lock lock(kernel); stopHere(lock); } }
void sim::rest(uint64_t us) {
  TaskHandle_t t = me();
  checkpoint();
  for (uint64_t end = realMicros() + us, now; (now = realMicros()) < end;) {
    t->signal.wait(end - now);
    if (t->stopped) checkpoint();
    if (t->aborted) { t->aborted = false; return; }
  }
}

/** Waits until ready() is true or the time is over. Whoever changes something calls wake(). */
static std::vector<TaskHandle_t> sleepers;
template <class Ready> static bool until(Lock &lock, uint64_t end, Ready ready) {
  TaskHandle_t t = me();
  for (;;) {
    if (t->stopped) stopHere(lock);
    if (ready()) return true;
    uint64_t now = realMicros();
    if (now >= end || t->aborted) { t->aborted = false; return false; }
    t->waiting = true;
    sleepers.push_back(t);
    lock.unlock();
    t->signal.wait(end == port::kForever ? port::kForever : end - now);
    lock.lock();
    t->waiting = false;
    sleepers.erase(std::remove(sleepers.begin(), sleepers.end(), t), sleepers.end());
  }
}
static void wake() { for (TaskHandle_t t : sleepers) t->signal.set(); }

// ---------- tasks ----------
void sim::startTasks() {
  self = loopTask = new tskTaskControlBlock;
  self->name = "loopTask";
  allTasks.push_back(self);
}
void sim::parkLoopTask() {
  { Lock lock(kernel); loopTask->ended = true; allTasks.erase(std::remove(allTasks.begin(), allTasks.end(), loopTask), allTasks.end()); }
  for (;;) port::sleep(1000000000);
}
TaskHandle_t getArduinoLoopTaskHandle() { return loopTask; }
size_t getArduinoLoopTaskStackSize() { return 8192; }

static void leave(TaskHandle_t t) { t->ended = true; allTasks.erase(std::remove(allTasks.begin(), allTasks.end(), t), allTasks.end()); wake(); }

extern "C" {
BaseType_t xTaskCreatePinnedToCore(TaskFunction_t code, const char *name, uint32_t stack, void *parameter, UBaseType_t priority, TaskHandle_t *handle, BaseType_t core) {
  if (!code) return pdFAIL;
  if (core != tskNO_AFFINITY && (core < 0 || core >= board.cores)) {   // the real board stops with an error and starts again
    if (board.cores == 1) hint("The task \"%s\" wants to run on core %d, but the %s has only core 0. Use xTaskCreate(), it works on every board.", name ? name : "", static_cast<int>(core), board.chip);
    else hint("The task \"%s\" wants to run on core %d, but the %s has only the cores 0 and 1.", name ? name : "", static_cast<int>(core), board.chip);
    sync();
    fprintf(stderr, "assert failed: xTaskCreatePinnedToCore() with core %d", static_cast<int>(core));
    abort();
  }
  if (stack < 1024) hint("The task \"%s\" gets only %u bytes for its stack. On the board that is too small. Give it 2048 or more.", name ? name : "", static_cast<unsigned>(stack));
  auto *t = new tskTaskControlBlock;
  t->name = std::string(name ? name : "").substr(0, configMAX_TASK_NAME_LEN - 1);
  t->priority = priority; t->core = core; t->stack = stack;
  { Lock lock(kernel); allTasks.push_back(t); }
  if (handle) *handle = t;
  try {
    std::thread([t, code, parameter] {
      self = t;
      try {
        checkpoint();
        code(parameter);
        hint("The task \"%s\" came to its end without vTaskDelete(NULL). The real board restarts with an error then.", t->name.c_str());
      } catch (const TaskEnd &) {}
      Lock lock(kernel);
      leave(t);
      self = nullptr;   // the entry stays: other tasks may still have its handle
    }).detach();
  } catch (const std::system_error &) {
    Lock lock(kernel);
    leave(t);
    if (handle) *handle = nullptr;
    return errCOULD_NOT_ALLOCATE_REQUIRED_MEMORY;
  }
  return pdPASS;
}
BaseType_t xTaskCreate(TaskFunction_t c, const char *n, uint32_t s, void *p, UBaseType_t prio, TaskHandle_t *h) { return xTaskCreatePinnedToCore(c, n, s, p, prio, h, tskNO_AFFINITY); }
BaseType_t xTaskCreateUniversal(TaskFunction_t c, const char *n, uint32_t s, void *p, UBaseType_t prio, TaskHandle_t *h, BaseType_t core) { return xTaskCreatePinnedToCore(c, n, s, p, prio, h, board.cores > 1 && core >= 0 && core < board.cores ? core : tskNO_AFFINITY); }
TaskHandle_t xTaskCreateStaticPinnedToCore(TaskFunction_t c, const char *n, uint32_t s, void *p, UBaseType_t prio, StackType_t *, StaticTask_t *, BaseType_t core) { TaskHandle_t h = nullptr; xTaskCreatePinnedToCore(c, n, s, p, prio, &h, core); return h; }
TaskHandle_t xTaskCreateStatic(TaskFunction_t c, const char *n, uint32_t s, void *p, UBaseType_t prio, StackType_t *m, StaticTask_t *t) { return xTaskCreateStaticPinnedToCore(c, n, s, p, prio, m, t, tskNO_AFFINITY); }

void vTaskDelete(TaskHandle_t task) {
  TaskHandle_t t = task ? task : me();
  Lock lock(kernel);
  if (t->ended) return;
  t->deleted = true;
  t->stopped = true;
  if (t == self) { lock.unlock(); throw TaskEnd(); }
  t->signal.set();
}
void vTaskSuspend(TaskHandle_t task) {
  TaskHandle_t t = task ? task : me();
  Lock lock(kernel);
  t->suspended = true;
  t->stopped = true;
  if (t == self) stopHere(lock);
}
void vTaskResume(TaskHandle_t t) { if (!t) return; Lock lock(kernel); t->suspended = false; t->signal.set(); }
BaseType_t xTaskResumeFromISR(TaskHandle_t t) { vTaskResume(t); return pdTRUE; }
BaseType_t xTaskAbortDelay(TaskHandle_t t) { Lock lock(kernel); t->aborted = true; t->signal.set(); return pdPASS; }
void vTaskDelay(TickType_t ticks) { if (ticks == portMAX_DELAY) for (;;) rest(3600000000ULL); if (ticks) rest(ticks * 1000ULL); else { checkpoint(); std::this_thread::yield(); } }
BaseType_t xTaskDelayUntil(TickType_t *last, TickType_t period) {
  uint64_t now = realMicros(), next = (static_cast<uint64_t>(*last) + period) * 1000ULL;
  *last += period;
  if (next <= now) { checkpoint(); return pdFALSE; }
  rest(next - now);
  return pdTRUE;
}
void vTaskSuspendAll() { interruptLock.lock(); }
BaseType_t xTaskResumeAll() { interruptLock.unlock(); return pdFALSE; }
TickType_t xTaskGetTickCount() { return static_cast<TickType_t>(realMicros() / 1000); }
TickType_t xTaskGetTickCountFromISR() { return xTaskGetTickCount(); }
TaskHandle_t xTaskGetCurrentTaskHandle() { return me(); }
TaskHandle_t xTaskGetHandle(const char *name) { Lock lock(kernel); for (TaskHandle_t t : allTasks) if (t->name == name) return t; return nullptr; }
char *pcTaskGetName(TaskHandle_t t) { return &(t ? t : me())->name[0]; }
UBaseType_t uxTaskPriorityGet(TaskHandle_t t) { return (t ? t : me())->priority; }
void vTaskPrioritySet(TaskHandle_t t, UBaseType_t priority) { (t ? t : me())->priority = priority; }
UBaseType_t uxTaskGetStackHighWaterMark(TaskHandle_t t) { return (t ? t : me())->stack / 2; }   // invented: a program for this computer needs another amount
UBaseType_t uxTaskGetNumberOfTasks() { Lock lock(kernel); return static_cast<UBaseType_t>(allTasks.size()); }
BaseType_t xTaskGetSchedulerState() { return taskSCHEDULER_RUNNING; }
eTaskState eTaskGetState(TaskHandle_t t) { Lock lock(kernel); return !t ? eInvalid : t->ended || t->deleted ? eDeleted : t->suspended ? eSuspended : t == self ? eRunning : t->waiting ? eBlocked : eReady; }
BaseType_t xTaskGetCoreID(TaskHandle_t t) { return (t ? t : me())->core; }
BaseType_t xTaskGetAffinity(TaskHandle_t t) { return (t ? t : me())->core; }
BaseType_t xPortGetCoreID() { BaseType_t core = me()->core; return core == tskNO_AFFINITY ? 0 : core; }
BaseType_t xPortInIsrContext() { return handler; }
size_t xPortGetFreeHeapSize() { return ESP.getFreeHeap(); }
size_t xPortGetMinimumEverFreeHeapSize() { return ESP.getMinFreeHeap(); }
void *pvPortMalloc(size_t size) { return malloc(size); }
void vPortFree(void *memory) { free(memory); }
void vPortYield() { checkpoint(); std::this_thread::yield(); }
void simAssert(const char *file, int line, const char *what) { fprintf(stderr, "assert failed: %s, in %s line %d", what, file, line); abort(); }

// ---------- notifications ----------
BaseType_t xTaskGenericNotify(TaskHandle_t t, UBaseType_t i, uint32_t value, eNotifyAction action, uint32_t *previous) {
  if (!t || i > 3) return pdFAIL;
  Lock lock(kernel);
  if (previous) *previous = t->notes[i];
  if (action == eSetValueWithoutOverwrite && t->noted[i]) return pdFAIL;
  if (action == eSetBits) t->notes[i] |= value;
  else if (action == eIncrement) t->notes[i]++;
  else if (action != eNoAction) t->notes[i] = value;
  t->noted[i] = true;
  t->signal.set();
  return pdPASS;
}
uint32_t ulTaskGenericNotifyTake(UBaseType_t i, BaseType_t clear, TickType_t ticks) {
  TaskHandle_t t = me();
  Lock lock(kernel);
  until(lock, endOf(ticks), [&] { return t->notes[i] != 0; });
  uint32_t value = t->notes[i];
  if (value) t->notes[i] = clear ? 0 : value - 1;
  t->noted[i] = false;
  return value;
}
BaseType_t xTaskGenericNotifyWait(UBaseType_t i, uint32_t before, uint32_t after, uint32_t *value, TickType_t ticks) {
  TaskHandle_t t = me();
  Lock lock(kernel);
  if (!t->noted[i]) t->notes[i] &= ~before;
  bool got = until(lock, endOf(ticks), [&] { return t->noted[i]; });
  if (value) *value = t->notes[i];
  if (got) t->notes[i] &= ~after;
  t->noted[i] = false;
  return got;
}
BaseType_t xTaskGenericNotifyStateClear(TaskHandle_t task, UBaseType_t i) { TaskHandle_t t = task ? task : me(); Lock lock(kernel); bool was = t->noted[i]; t->noted[i] = false; return was; }
}  // extern "C"

// ---------- queues and semaphores ----------
struct QueueDefinition {
  enum Kind { kQueue, kCounting, kMutex, kRecursive, kSet } kind = kQueue;
  size_t length = 0, itemSize = 0, count = 0, depth = 0;
  std::deque<std::string> items;
  TaskHandle_t holder = nullptr;
  QueueSetHandle_t set = nullptr;
  size_t used() const { return kind == kQueue || kind == kSet ? items.size() : count; }
};
static void tell(QueueHandle_t q) {   // the queue has something new: also for the set that it belongs to
  if (q->set) q->set->items.emplace_back(reinterpret_cast<const char *>(&q), sizeof q);
  wake();
}
extern "C" {
QueueHandle_t xQueueCreate(UBaseType_t length, UBaseType_t itemSize) { if (!length) return nullptr; auto *q = new QueueDefinition; q->length = length; q->itemSize = itemSize; return q; }
void vQueueDelete(QueueHandle_t q) { delete q; }
BaseType_t simQueueSend(QueueHandle_t q, const void *item, TickType_t ticks, int place) {
  if (!q) { hint("A queue is used before xQueueCreate(). On the board this is a crash."); return pdFAIL; }
  checkpoint();
  Lock lock(kernel);
  if (place == 2) q->items.clear();
  else if (!until(lock, endOf(ticks), [&] { return q->items.size() < q->length; })) return errQUEUE_FULL;
  std::string data(static_cast<const char *>(item), q->itemSize);
  if (place == 1) q->items.push_front(data); else q->items.push_back(data);
  tell(q);
  return pdPASS;
}
BaseType_t simQueueReceive(QueueHandle_t q, void *item, TickType_t ticks, bool keep) {
  if (!q) { hint("A queue is used before xQueueCreate(). On the board this is a crash."); return pdFAIL; }
  checkpoint();
  Lock lock(kernel);
  if (!until(lock, endOf(ticks), [&] { return !q->items.empty(); })) return errQUEUE_EMPTY;
  memcpy(item, q->items.front().data(), q->itemSize);
  if (!keep) { q->items.pop_front(); wake(); }
  return pdPASS;
}
BaseType_t xQueueReset(QueueHandle_t q) { Lock lock(kernel); q->items.clear(); wake(); return pdPASS; }
UBaseType_t uxQueueMessagesWaiting(QueueHandle_t q) { Lock lock(kernel); return static_cast<UBaseType_t>(q->used()); }
UBaseType_t uxQueueSpacesAvailable(QueueHandle_t q) { Lock lock(kernel); return static_cast<UBaseType_t>(q->length - q->used()); }
QueueSetHandle_t xQueueCreateSet(UBaseType_t length) { QueueHandle_t q = xQueueCreate(length, sizeof(QueueHandle_t)); if (q) q->kind = QueueDefinition::kSet; return q; }
BaseType_t xQueueAddToSet(QueueSetMemberHandle_t member, QueueSetHandle_t set) { Lock lock(kernel); if (member->set || member->used()) return pdFAIL; member->set = set; return pdPASS; }
QueueSetMemberHandle_t xQueueSelectFromSet(QueueSetHandle_t set, TickType_t ticks) { QueueHandle_t q = nullptr; return simQueueReceive(set, &q, ticks, false) ? q : nullptr; }

SemaphoreHandle_t simSemaphoreCreate(int kind, UBaseType_t most, UBaseType_t first) {
  auto *q = new QueueDefinition;
  q->kind = kind == 1 ? QueueDefinition::kMutex : kind == 2 ? QueueDefinition::kRecursive : QueueDefinition::kCounting;
  q->length = most; q->count = first;
  return q;
}
BaseType_t xSemaphoreTake(SemaphoreHandle_t s, TickType_t ticks) {
  if (!s) { hint("A semaphore is used before it was created. On the board this is a crash."); return pdFAIL; }
  checkpoint();
  Lock lock(kernel);
  if (s->kind == QueueDefinition::kRecursive && s->holder == me()) { s->depth++; return pdTRUE; }
  if (!until(lock, endOf(ticks), [&] { return s->count > 0; })) return pdFALSE;
  s->count--;
  if (s->kind != QueueDefinition::kCounting) { s->holder = me(); s->depth = 1; }
  return pdTRUE;
}
BaseType_t xSemaphoreGive(SemaphoreHandle_t s) {
  if (!s) { hint("A semaphore is used before it was created. On the board this is a crash."); return pdFAIL; }
  Lock lock(kernel);
  if (s->kind != QueueDefinition::kCounting) {
    if (s->holder != me()) return pdFALSE;
    if (--s->depth) return pdTRUE;
    s->holder = nullptr;
  }
  if (s->count >= s->length) return pdFALSE;
  s->count++;
  tell(s);
  return pdTRUE;
}
TaskHandle_t xSemaphoreGetMutexHolder(SemaphoreHandle_t s) { Lock lock(kernel); return s->holder; }
}

// ---------- event groups ----------
struct EventGroupDef_t { EventBits_t bits = 0; uint64_t turn = 0; EventBits_t last = 0; };
extern "C" {
EventGroupHandle_t xEventGroupCreate() { return new EventGroupDef_t; }
void vEventGroupDelete(EventGroupHandle_t g) { delete g; }
EventBits_t xEventGroupSetBits(EventGroupHandle_t g, EventBits_t bits) { Lock lock(kernel); g->bits |= bits; EventBits_t now = g->bits; wake(); return now; }
EventBits_t xEventGroupClearBits(EventGroupHandle_t g, EventBits_t bits) { Lock lock(kernel); EventBits_t was = g->bits; g->bits &= ~bits; return was; }
EventBits_t xEventGroupWaitBits(EventGroupHandle_t g, EventBits_t bits, BaseType_t clear, BaseType_t all, TickType_t ticks) {
  Lock lock(kernel);
  bool got = until(lock, endOf(ticks), [&] { return all ? (g->bits & bits) == bits : (g->bits & bits) != 0; });
  EventBits_t now = g->bits;
  if (got && clear) g->bits &= ~bits;
  return now;
}
EventBits_t xEventGroupSync(EventGroupHandle_t g, EventBits_t set, EventBits_t want, TickType_t ticks) {
  Lock lock(kernel);
  g->bits |= set;
  if ((g->bits & want) == want) { EventBits_t all = g->last = g->bits; g->bits &= ~want; g->turn++; wake(); return all; }   // the last one opens the door for all
  uint64_t turn = g->turn;
  return until(lock, endOf(ticks), [&] { return g->turn != turn; }) ? g->last : g->bits;
}
}

// ---------- stream buffers ----------
struct StreamBufferDef_t { std::deque<std::string> messages; std::string bytes; size_t size = 0, trigger = 1, used = 0; bool whole = false; };
extern "C" {
StreamBufferHandle_t simStreamCreate(size_t size, size_t trigger, bool messages) { auto *b = new StreamBufferDef_t; b->size = size; b->trigger = trigger ? trigger : 1; b->whole = messages; return b; }
void vStreamBufferDelete(StreamBufferHandle_t b) { delete b; }
size_t xStreamBufferSend(StreamBufferHandle_t b, const void *data, size_t size, TickType_t ticks) {
  Lock lock(kernel);
  size_t need = b->whole ? size + 4 : 1;
  if (!until(lock, endOf(ticks), [&] { return b->size - b->used >= need; })) return 0;
  if (!b->whole) size = std::min(size, b->size - b->used);
  if (b->whole) { b->messages.emplace_back(static_cast<const char *>(data), size); b->used += need; }
  else { b->bytes.append(static_cast<const char *>(data), size); b->used += size; }
  wake();
  return size;
}
size_t xStreamBufferReceive(StreamBufferHandle_t b, void *out, size_t size, TickType_t ticks) {
  Lock lock(kernel);
  until(lock, endOf(ticks), [&] { return b->whole ? !b->messages.empty() : b->bytes.size() >= b->trigger; });
  if (b->whole) {
    if (b->messages.empty() || b->messages.front().size() > size) return 0;
    std::string m = b->messages.front();
    b->messages.pop_front(); b->used -= m.size() + 4;
    memcpy(out, m.data(), m.size());
    wake();
    return m.size();
  }
  size = std::min(size, b->bytes.size());
  memcpy(out, b->bytes.data(), size);
  b->bytes.erase(0, size); b->used -= size;
  wake();
  return size;
}
size_t xStreamBufferBytesAvailable(StreamBufferHandle_t b) { Lock lock(kernel); return b->whole ? (b->messages.empty() ? 0 : b->messages.front().size()) : b->bytes.size(); }
size_t xStreamBufferSpacesAvailable(StreamBufferHandle_t b) { Lock lock(kernel); return b->size - b->used; }
BaseType_t xStreamBufferReset(StreamBufferHandle_t b) { Lock lock(kernel); b->messages.clear(); b->bytes.clear(); b->used = 0; wake(); return pdPASS; }
}

// ---------- alarms: one thread that calls functions at their time ----------
namespace {
class Alarms {
 public:
  Alarms(const char *name, UBaseType_t priority, bool interrupts) : name_(name), priority_(priority), interrupts_(interrupts) {}
  uint64_t at(uint64_t time, std::function<void()> f) { std::lock_guard<std::mutex> lock(m_); return add(time, std::move(f)); }
  void all(std::vector<std::pair<uint64_t, std::function<void()>>> list) { std::lock_guard<std::mutex> lock(m_); for (auto &a : list) add(a.first, std::move(a.second)); }
  void forget(uint64_t id) {
    std::lock_guard<std::mutex> lock(m_);
    for (auto i = list_.begin(); i != list_.end(); ++i) if (i->first.second == id) { list_.erase(i); return; }
  }

 private:
  uint64_t add(uint64_t time, std::function<void()> f) {   // m_ is locked
    if (!running_) { running_ = true; std::thread([this] { loop(); }).detach(); }
    uint64_t id = ++last_;
    bool first = list_.empty() || time < list_.begin()->first.first;
    list_[{time, id}] = std::move(f);
    if (first) signal_.set();
    return id;
  }
  void loop() {
    if (interrupts_) handler = true;
    else { self = new tskTaskControlBlock; self->name = name_; self->priority = priority_; self->core = 0; }
    for (;;) {
      std::function<void()> f;
      uint64_t wait = port::kForever;
      {
        std::lock_guard<std::mutex> lock(m_);
        if (!list_.empty()) {
          uint64_t now = realMicros(), time = list_.begin()->first.first;
          if (time <= now) { f = std::move(list_.begin()->second); list_.erase(list_.begin()); } else wait = time - now;
        }
      }
      if (!f) { signal_.wait(wait); continue; }
      if (interrupts_) { std::lock_guard<std::recursive_mutex> lock(interruptLock); f(); } else f();
    }
  }
  const char *name_;
  UBaseType_t priority_;
  bool interrupts_, running_ = false;
  std::mutex m_;
  std::map<std::pair<uint64_t, uint64_t>, std::function<void()>> list_;
  uint64_t last_ = 0;
  port::Signal signal_;
};
Alarms &interruptAlarms() { static auto *a = new Alarms("interrupt", 25, true); return *a; }
Alarms &timerAlarms() { static auto *a = new Alarms("esp_timer", 22, false); return *a; }
Alarms &softAlarms() { static auto *a = new Alarms("Tmr Svc", 1, false); return *a; }
}
std::recursive_mutex sim::interruptLock;
void sim::interrupt(std::function<void()> f) { interruptAlarms().at(0, std::move(f)); }
uint64_t sim::interruptAt(uint64_t time, std::function<void()> f) { return interruptAlarms().at(time, std::move(f)); }
void sim::interruptsAt(std::vector<std::pair<uint64_t, std::function<void()>>> list) { interruptAlarms().all(std::move(list)); }
void sim::forget(uint64_t id) { interruptAlarms().forget(id); }


static thread_local bool disabled = false;   // noInterrupts() can be called twice, and interrupts() once is enough then
bool sim::inInterrupt() { return handler; }
void sim::interruptNow(const std::function<void()> &f) {
  if (handler || disabled) return interrupt(f);   // it has to wait
  std::lock_guard<std::recursive_mutex> lock(interruptLock);
  handler = true; f(); handler = false;
}
static std::atomic<uint64_t> closed{0};   // since when no interrupt can come
static int deep = 0;   // only while interruptLock is ours
extern "C" void simEnterCritical(portMUX_TYPE *mux) { if (!mux) { if (disabled) return; disabled = true; } interruptLock.lock(); if (!deep++) closed = realMicros() + 1; }
extern "C" void simExitCritical(portMUX_TYPE *mux) { if (!mux) { if (!disabled) return; disabled = false; } if (!--deep) closed = 0; interruptLock.unlock(); }
/** The board restarts after 0.3 s without interrupts. Here the sketch must work for a whole second: on a busy computer it often stands still,
 *  or it waits for the answer of a part, and both are no mistakes of the sketch. */
bool sim::interruptsStuck() {
  static uint64_t last = 0, before = 0;   // only the watchdog asks
  uint64_t since = closed;
  if (since != last) { last = since; before = port::worked(); }
  return since && realMicros() > since + 1000000 && port::worked() - before > 1000000;
}

// ---------- timers of FreeRTOS and of the ESP-IDF ----------
namespace {
/** The callback may start, stop or delete its own timer. So everything that it needs is in a shared part. */
struct Repeater {
  struct State { std::mutex m; uint64_t period = 0, next = 0, alarm = 0, turn = 0; bool again = false, on = false; std::function<void()> f; };
  std::shared_ptr<State> s = std::make_shared<State>();
  Alarms &alarms;
  explicit Repeater(Alarms &a) : alarms(a) {}
  static void plan(Alarms &alarms, const std::shared_ptr<State> &s, uint64_t turn) {   // s->m is locked
    s->alarm = alarms.at(s->next, [&alarms, s, turn] {
      std::function<void()> f;
      {
        std::lock_guard<std::mutex> lock(s->m);
        if (!s->on || s->turn != turn) return;
        f = s->f;
        if (s->again) { s->next += s->period; plan(alarms, s, turn); } else s->on = false;
      }
      f();
    });
  }
  void start(uint64_t us, bool again) {
    stop();
    std::lock_guard<std::mutex> lock(s->m);
    s->period = us; s->next = realMicros() + us; s->again = again; s->on = true;
    plan(alarms, s, ++s->turn);
  }
  bool stop() { uint64_t alarm; { std::lock_guard<std::mutex> lock(s->m); if (!s->on) return false; s->on = false; s->turn++; alarm = s->alarm; } alarms.forget(alarm); return true; }
  bool on() { std::lock_guard<std::mutex> lock(s->m); return s->on; }
};
}
struct esp_timer { Repeater r{timerAlarms()}; };
extern "C" {
esp_err_t esp_timer_create(const esp_timer_create_args_t *a, esp_timer_handle_t *out) {
  if (!a || !a->callback || !out) return ESP_ERR_INVALID_ARG;
  auto *t = new esp_timer;
  auto callback = a->callback; void *arg = a->arg;
  t->r.s->f = [callback, arg] { callback(arg); };
  *out = t;
  return ESP_OK;
}
esp_err_t esp_timer_start_once(esp_timer_handle_t t, uint64_t us) { if (!t) return ESP_ERR_INVALID_ARG; if (t->r.on()) return ESP_ERR_INVALID_STATE; t->r.start(us, false); return ESP_OK; }
esp_err_t esp_timer_start_periodic(esp_timer_handle_t t, uint64_t us) { if (!t) return ESP_ERR_INVALID_ARG; if (t->r.on()) return ESP_ERR_INVALID_STATE; t->r.start(us < 50 ? 50 : us, true); return ESP_OK; }
esp_err_t esp_timer_restart(esp_timer_handle_t t, uint64_t us) { if (!t) return ESP_ERR_INVALID_ARG; if (!t->r.on()) return ESP_ERR_INVALID_STATE; t->r.start(us, t->r.s->again); return ESP_OK; }
esp_err_t esp_timer_stop(esp_timer_handle_t t) { if (!t) return ESP_ERR_INVALID_ARG; return t->r.stop() ? ESP_OK : ESP_ERR_INVALID_STATE; }
esp_err_t esp_timer_delete(esp_timer_handle_t t) { if (!t) return ESP_ERR_INVALID_ARG; if (t->r.on()) return ESP_ERR_INVALID_STATE; delete t; return ESP_OK; }
bool esp_timer_is_active(esp_timer_handle_t t) { return t && t->r.on(); }
}

struct tmrTimerControl { Repeater r{softAlarms()}; std::string name; uint64_t period; bool again; void *id; };
extern "C" {
TimerHandle_t xTimerCreate(const char *name, TickType_t period, UBaseType_t again, void *id, TimerCallbackFunction_t callback) {
  if (!period || !callback) return nullptr;
  auto *t = new tmrTimerControl;
  t->name = name ? name : ""; t->period = period * 1000ULL; t->again = again != 0; t->id = id;
  t->r.s->f = [t, callback] { callback(t); };
  return t;
}
BaseType_t xTimerStart(TimerHandle_t t, TickType_t) { if (!t) return pdFAIL; t->r.start(t->period, t->again); return pdPASS; }
BaseType_t xTimerStop(TimerHandle_t t, TickType_t) { if (!t) return pdFAIL; t->r.stop(); return pdPASS; }
BaseType_t xTimerReset(TimerHandle_t t, TickType_t) { return xTimerStart(t, 0); }
BaseType_t xTimerChangePeriod(TimerHandle_t t, TickType_t period, TickType_t) { if (!t || !period) return pdFAIL; t->period = period * 1000ULL; return xTimerStart(t, 0); }
BaseType_t xTimerDelete(TimerHandle_t t, TickType_t) { if (!t) return pdFAIL; t->r.stop(); return pdPASS; }   // its memory stays: the callback may still run
BaseType_t xTimerIsTimerActive(TimerHandle_t t) { return t && t->r.on(); }
void *pvTimerGetTimerID(TimerHandle_t t) { return t->id; }
void vTimerSetTimerID(TimerHandle_t t, void *id) { t->id = id; }
const char *pcTimerGetName(TimerHandle_t t) { return t->name.c_str(); }
TickType_t xTimerGetPeriod(TimerHandle_t t) { return static_cast<TickType_t>(t->period / 1000); }
}

// ---------- hardware timers: they count, and an alarm at a number is an interrupt ----------
struct timer_struct_t {
  std::mutex m;
  uint32_t frequency = 1000000;
  bool on = true, again = false, alarm = false, ended = false;
  uint64_t base = 0, since = 0, target = 0, times = 0, done = 0, id = 0, turn = 0;   // base: the number at the time `since`
  std::function<void()> f;
  uint64_t count(uint64_t now) const { return on ? base + static_cast<uint64_t>(static_cast<double>(now - since) * frequency / 1e6) : base; }
  uint64_t timeOf(uint64_t value) const { return value <= base ? since : since + static_cast<uint64_t>(static_cast<double>(value - base) * 1e6 / frequency); }
};
static void planTimer(hw_timer_t *t) {   // t->m is locked
  if (t->id) forget(t->id);
  t->id = 0;
  uint64_t turn = ++t->turn;
  if (!t->on || !t->alarm) return;
  uint64_t planned = t->timeOf(t->target);
  t->id = interruptAt(planned, [t, turn, planned] {
    std::function<void()> f;
    {
      std::lock_guard<std::mutex> lock(t->m);
      if (t->turn != turn) return;
      t->id = 0;
      f = t->f;
      t->done++;
      if (t->again && (!t->times || t->done < t->times)) { t->since = t->timeOf(t->target); t->base = 0; planTimer(t); }   // counts from 0 again, without losing time
      else t->alarm = false;
    }
    Punctual here(planned);   // on a busy computer it comes too late, but it reads the pins as they were at its time
    if (f) f();
  });
}
static std::atomic<int> timersInUse{0};
extern "C" {
hw_timer_t *timerBegin(uint32_t frequency) {
  // The dividers go from 2 to 65536. Measured on a real ESP32, and in real hardware mode for the other chips.
  if (frequency < board.timerHz[0] || frequency > board.timerHz[1]) { hint("timerBegin(%u) gives no timer: the frequency can be %u to %u on the %s. Most sketches use 1000000 and count the microseconds in timerAlarm().", static_cast<unsigned>(frequency), static_cast<unsigned>(board.timerHz[0]), static_cast<unsigned>(board.timerHz[1]), board.chip); return nullptr; }
  if (timersInUse >= board.timers) { hint("timerBegin() gives no timer: the %s has only %d of them. End another one with timerEnd() first. Ticker and esp_timer have no such limit.", board.chip, board.timers); return nullptr; }
  timersInUse++;
  auto *t = new timer_struct_t;
  t->frequency = frequency; t->since = realMicros();
  return t;
}
void timerEnd(hw_timer_t *t) { if (!t) return; std::lock_guard<std::mutex> lock(t->m); if (!t->ended) timersInUse--; t->ended = true; t->on = false; t->alarm = false; planTimer(t); }
void timerStart(hw_timer_t *t) { std::lock_guard<std::mutex> lock(t->m); if (t->on) return; t->since = realMicros(); t->on = true; planTimer(t); }
void timerStop(hw_timer_t *t) { std::lock_guard<std::mutex> lock(t->m); t->base = t->count(realMicros()); t->on = false; planTimer(t); }
void timerWrite(hw_timer_t *t, uint64_t value) { std::lock_guard<std::mutex> lock(t->m); t->base = value; t->since = realMicros(); planTimer(t); }
void timerRestart(hw_timer_t *t) { timerWrite(t, 0); }
uint64_t timerRead(hw_timer_t *t) { std::lock_guard<std::mutex> lock(t->m); return t->count(realMicros()); }
uint64_t timerReadMicros(hw_timer_t *t) { return static_cast<uint64_t>(static_cast<double>(timerRead(t)) * 1e6 / t->frequency); }
uint64_t timerReadMillis(hw_timer_t *t) { return timerReadMicros(t) / 1000; }
double timerReadSeconds(hw_timer_t *t) { return static_cast<double>(timerRead(t)) / t->frequency; }
uint32_t timerGetFrequency(hw_timer_t *t) { return t->frequency; }
void timerAttachInterrupt(hw_timer_t *t, void (*f)(void)) { std::lock_guard<std::mutex> lock(t->m); t->f = f; }
void timerAttachInterruptArg(hw_timer_t *t, void (*f)(void *), void *arg) { std::lock_guard<std::mutex> lock(t->m); t->f = [f, arg] { f(arg); }; }
void timerDetachInterrupt(hw_timer_t *t) { std::lock_guard<std::mutex> lock(t->m); t->f = nullptr; }
void timerAlarm(hw_timer_t *t, uint64_t value, bool again, uint64_t times) {
  std::lock_guard<std::mutex> lock(t->m);
  t->target = value; t->again = again; t->times = times; t->done = 0; t->alarm = true;
  planTimer(t);
}
}
