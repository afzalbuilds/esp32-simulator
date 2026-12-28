// The only place for the differences between Windows and the other systems. It does not include Arduino.h: windows.h has other ideas about INPUT.
#ifdef _WIN32
#define NOMINMAX
#define WIN32_LEAN_AND_MEAN
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <fcntl.h>
#include <io.h>
#ifndef CREATE_WAITABLE_TIMER_HIGH_RESOLUTION
#define CREATE_WAITABLE_TIMER_HIGH_RESOLUTION 0x2
#endif
#else
#include <arpa/inet.h>
#include <cerrno>
#include <fcntl.h>
#include <netdb.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <poll.h>
#ifdef __APPLE__
#include <sys/event.h>
#else
#include <pthread.h>
#endif
#include <sys/ioctl.h>
#include <sys/socket.h>
#include <sys/statvfs.h>
#include <unistd.h>
#endif
#include <chrono>
#include <csignal>
#include <cstdio>
#include <cstdlib>
#include <ctime>
#include <random>
#ifdef __APPLE__
#include <malloc/malloc.h>
#elif defined(__linux__)
#include <malloc.h>
#endif

#include "port.h"

// ---------- the same everywhere ----------
uint64_t port::micros() {
  using namespace std::chrono;
  return static_cast<uint64_t>(duration_cast<microseconds>(steady_clock::now().time_since_epoch()).count());
}
uint64_t port::worked() {
#ifdef _WIN32
  FILETIME a, b, kernel, user;
  if (!GetProcessTimes(GetCurrentProcess(), &a, &b, &kernel, &user)) return micros();
  auto us = [](const FILETIME &t) { return ((static_cast<uint64_t>(t.dwHighDateTime) << 32) + t.dwLowDateTime) / 10; };
  return us(kernel) + us(user);
#else
  timespec t = {};
  clock_gettime(CLOCK_PROCESS_CPUTIME_ID, &t);
  return static_cast<uint64_t>(t.tv_sec) * 1000000 + static_cast<uint64_t>(t.tv_nsec) / 1000;
#endif
}
size_t port::memoryInUse() {
#if defined(__APPLE__)
  malloc_statistics_t s = {};
  malloc_zone_statistics(nullptr, &s);
  return s.size_in_use;
#elif defined(__GLIBC__) && (__GLIBC__ > 2 || __GLIBC_MINOR__ >= 33)
  struct mallinfo2 i = mallinfo2();
  return i.uordblks + i.hblkhd;
#else
  return 0;
#endif
}
uint32_t port::random() { static thread_local std::random_device device; return device(); }

static sockaddr_in address(uint32_t ip, uint16_t port) {
  sockaddr_in a = {};
  a.sin_family = AF_INET;
  a.sin_port = htons(port);
  a.sin_addr.s_addr = ip;
  return a;
}
bool port::findHost(const char *name, uint32_t *ip) {
  addrinfo want = {}, *list = nullptr;
  want.ai_family = AF_INET;
  if (getaddrinfo(name, nullptr, &want, &list) || !list) return false;
  *ip = static_cast<uint32_t>(reinterpret_cast<sockaddr_in *>(list->ai_addr)->sin_addr.s_addr);
  freeaddrinfo(list);
  return true;
}

#ifdef _WIN32
// ---------- Windows ----------
static void neverWait(int s) { u_long on = 1; ioctlsocket(s, FIONBIO, &on); }
static bool later() { int e = WSAGetLastError(); return e == WSAEWOULDBLOCK || e == WSAEINTR; }
static constexpr int kNoSignal = 0;

void port::begin() {
  WSADATA data;
  WSAStartup(MAKEWORD(2, 2), &data);
  SetErrorMode(SEM_FAILCRITICALERRORS | SEM_NOGPFAULTERRORBOX);  // no window when the sketch crashes
  _setmode(_fileno(stdout), _O_BINARY);                          // "\n" stays "\n"
  setvbuf(stdout, nullptr, _IONBF, 0);                           // printf() shows its text at once
}
void port::quit(int code) { TerminateProcess(GetCurrentProcess(), static_cast<UINT>(code)); for (;;) Sleep(1000); }
static void (*lastWish)() = nullptr;
static void wish() { if (auto f = lastWish) { lastWish = nullptr; f(); } }
void port::onCrash(void (*last)()) {
  lastWish = last;
  SetUnhandledExceptionFilter([]([[maybe_unused]] EXCEPTION_POINTERS *why) -> LONG {
    wish();
#ifdef __aarch64__
    // A division by zero stops at "brk 0x5503", see server/build.mjs. Windows calls that an illegal instruction.
    const EXCEPTION_RECORD *e = why->ExceptionRecord;
    if (e->ExceptionCode == EXCEPTION_ILLEGAL_INSTRUCTION && *static_cast<const uint32_t *>(e->ExceptionAddress) == 0xD42AA060) port::quit(static_cast<int>(EXCEPTION_INT_DIVIDE_BY_ZERO));
#endif
    return EXCEPTION_CONTINUE_SEARCH;
  });
  signal(SIGABRT, [](int) { wish(); });   // abort() then ends the program with its usual number
}
void port::sleep(uint64_t us) {
  // Sleep() can only wait for steps of 1 to 16 ms. This timer exists since Windows 10, version 1803.
  static thread_local HANDLE timer = CreateWaitableTimerExW(nullptr, nullptr, CREATE_WAITABLE_TIMER_HIGH_RESOLUTION, TIMER_ALL_ACCESS);
  LARGE_INTEGER due;
  due.QuadPart = -static_cast<LONGLONG>(us) * 10;
  if (timer && us && SetWaitableTimer(timer, &due, 0, nullptr, nullptr, FALSE)) WaitForSingleObject(timer, INFINITE);
  else Sleep(static_cast<DWORD>((us + 999) / 1000));
}
port::Signal::Signal() {
  a_ = CreateEventW(nullptr, FALSE, FALSE, nullptr);
  b_ = CreateWaitableTimerExW(nullptr, nullptr, CREATE_WAITABLE_TIMER_HIGH_RESOLUTION, TIMER_ALL_ACCESS);
}
port::Signal::~Signal() { CloseHandle(a_); if (b_) CloseHandle(b_); }
void port::Signal::set() { SetEvent(a_); }
bool port::Signal::wait(uint64_t us) {
  if (us == kForever) return WaitForSingleObject(a_, INFINITE) == WAIT_OBJECT_0;
  LARGE_INTEGER due;
  due.QuadPart = -static_cast<LONGLONG>(us) * 10;
  HANDLE both[2] = {a_, b_};
  if (!us) return WaitForSingleObject(a_, 0) == WAIT_OBJECT_0;
  if (!b_ || !SetWaitableTimer(b_, &due, 0, nullptr, nullptr, FALSE)) return WaitForSingleObject(a_, static_cast<DWORD>((us + 999) / 1000)) == WAIT_OBJECT_0;
  bool woken = WaitForMultipleObjects(2, both, FALSE, INFINITE) == WAIT_OBJECT_0;
  if (woken) CancelWaitableTimer(b_);
  return woken;
}
bool port::freeSpace(const char *folder, uint64_t *bytes) { ULARGE_INTEGER n; if (!GetDiskFreeSpaceExA(folder, &n, nullptr, nullptr)) return false; *bytes = n.QuadPart; return true; }
void port::setTimeZone(const char *tz) { _putenv_s("TZ", tz); _tzset(); }
bool port::replaceFile(const char *from, const char *to) { return MoveFileExA(from, to, MOVEFILE_REPLACE_EXISTING) != 0; }

void port::serialWrite(const char *data, size_t size) {
  HANDLE out = GetStdHandle(STD_OUTPUT_HANDLE);
  for (DWORD n = 0; size; data += n, size -= n) if (!WriteFile(out, data, static_cast<DWORD>(size), &n, nullptr) || !n) return;
}
int port::serialWaiting() { DWORD n = 0; return PeekNamedPipe(GetStdHandle(STD_INPUT_HANDLE), nullptr, 0, nullptr, &n, nullptr) ? static_cast<int>(n) : 0; }
int port::serialRead() {
  unsigned char c;
  DWORD n = 0;
  return serialWaiting() > 0 && ReadFile(GetStdHandle(STD_INPUT_HANDLE), &c, 1, &n, nullptr) && n == 1 ? c : -1;
}

void port::closeSocket(int s) { closesocket(s); }
void port::endSending(int s) { shutdown(s, SD_SEND); }
bool port::waitFor(int s, int ms) { WSAPOLLFD p = {static_cast<SOCKET>(s), POLLIN, 0}; return WSAPoll(&p, 1, ms) > 0; }
int port::bytesWaiting(int s) { u_long n = 0; return ioctlsocket(s, FIONREAD, &n) ? 0 : static_cast<int>(n); }

#else
// ---------- macOS and Linux ----------
static void neverWait(int s) { fcntl(s, F_SETFL, O_NONBLOCK); }
static bool later() { return errno == EAGAIN || errno == EWOULDBLOCK || errno == EINTR; }
#ifdef MSG_NOSIGNAL
static constexpr int kNoSignal = MSG_NOSIGNAL;
#else
static constexpr int kNoSignal = 0;
#endif

void port::begin() {
  signal(SIGPIPE, SIG_IGN);
  setvbuf(stdout, nullptr, _IONBF, 0);  // printf() shows its text at once
}
void port::quit(int code) { _exit(code); }
static void (*lastWish)() = nullptr;
void port::onCrash(void (*last)()) {
  lastWish = last;
#if !defined(__SANITIZE_ADDRESS__) && !defined(__SANITIZE_THREAD__)   // the memory check wants to see the crash itself
  struct sigaction a = {};
  a.sa_sigaction = [](int number, siginfo_t *info, void *) {
#ifdef __aarch64__
    // A division by zero stops at a "brk" that the compiler put there: number 0x5503 from Clang, 1000 from GCC. See server/build.mjs.
    if (number == SIGTRAP && info->si_addr) {
      uint32_t code = *static_cast<const uint32_t *>(info->si_addr), which = code >> 5 & 0xFFFF;
      if ((code & 0xFFE0001F) == 0xD4200000 && (which == 0x5503 || which == 1000)) number = SIGFPE;
    }
#endif
    signal(number, SIG_DFL);
    if (auto f = lastWish) { lastWish = nullptr; f(); }
    raise(number);
  };
  a.sa_flags = SA_ONSTACK | SA_SIGINFO;
  for (int number : {SIGSEGV, SIGBUS, SIGFPE, SIGILL, SIGABRT, SIGTRAP}) sigaction(number, &a, nullptr);
  static char stack[65536];   // a function that calls itself forever has used up the normal one
  stack_t s = {};
  s.ss_sp = stack; s.ss_size = sizeof stack;
  sigaltstack(&s, nullptr);
#endif
}
void port::sleep(uint64_t us) {
#ifdef __APPLE__
  // To save energy, macOS lets nanosleep(20 ms) take 28 ms, and in a program without a window sometimes 170 ms. A "critical" timer is exact.
  static thread_local struct Queue { int id = kqueue(); ~Queue() { ::close(id); } } queue;
  struct kevent timer, done;
  EV_SET(&timer, 1, EVFILT_TIMER, EV_ADD | EV_ONESHOT, NOTE_USECONDS | NOTE_CRITICAL, static_cast<intptr_t>(us), nullptr);
  for (int changes = 1;; changes = 0) {   // after an interruption, the timer still runs
    int n = kevent(queue.id, &timer, changes, &done, 1, nullptr);
    if (n > 0 && !(done.flags & EV_ERROR)) return;
    if (n >= 0 || errno != EINTR) break;
  }
#endif
  timespec t = {static_cast<time_t>(us / 1000000), static_cast<long>(us % 1000000 * 1000)};
  while (nanosleep(&t, &t) && errno == EINTR) {}
}
#ifdef __APPLE__
port::Signal::Signal() : id_(kqueue()) {
  struct kevent e;
  EV_SET(&e, 2, EVFILT_USER, EV_ADD | EV_CLEAR, 0, 0, nullptr);
  kevent(id_, &e, 1, nullptr, 0, nullptr);
}
port::Signal::~Signal() { ::close(id_); }
void port::Signal::set() {
  struct kevent e;
  EV_SET(&e, 2, EVFILT_USER, 0, NOTE_TRIGGER, 0, nullptr);
  kevent(id_, &e, 1, nullptr, 0, nullptr);
}
bool port::Signal::wait(uint64_t us) {
  struct kevent timer, done;
  timespec now = {0, 0};
  EV_SET(&timer, 1, EVFILT_TIMER, EV_ADD | EV_ONESHOT, NOTE_USECONDS | NOTE_CRITICAL, static_cast<intptr_t>(us), nullptr);
  bool timed = us && us != kForever;
  for (int changes = timed ? 1 : 0;; changes = 0) {
    int n = kevent(id_, &timer, changes, &done, 1, us ? nullptr : &now);
    if (n < 0 && errno == EINTR) continue;
    if (n <= 0 || done.filter == EVFILT_TIMER) return false;
    if (timed) { EV_SET(&timer, 1, EVFILT_TIMER, EV_DELETE, 0, 0, nullptr); kevent(id_, &timer, 1, nullptr, 0, nullptr); }
    return true;
  }
}
#else
namespace { struct Waiter { pthread_mutex_t m = PTHREAD_MUTEX_INITIALIZER; pthread_cond_t c; bool on = false; }; }
port::Signal::Signal() {
  auto *w = new Waiter;
  pthread_condattr_t how;
  pthread_condattr_init(&how);
  pthread_condattr_setclock(&how, CLOCK_MONOTONIC);   // a change of the clock must not wake anybody
  pthread_cond_init(&w->c, &how);
  a_ = w;
}
port::Signal::~Signal() { delete static_cast<Waiter *>(a_); }
void port::Signal::set() {
  auto *w = static_cast<Waiter *>(a_);
  pthread_mutex_lock(&w->m);
  w->on = true;
  pthread_cond_signal(&w->c);
  pthread_mutex_unlock(&w->m);
}
bool port::Signal::wait(uint64_t us) {
  auto *w = static_cast<Waiter *>(a_);
  timespec end;
  clock_gettime(CLOCK_MONOTONIC, &end);
  if (us != kForever) { uint64_t ns = static_cast<uint64_t>(end.tv_nsec) + us % 1000000 * 1000; end.tv_sec += static_cast<time_t>(us / 1000000 + ns / 1000000000); end.tv_nsec = static_cast<long>(ns % 1000000000); }
  pthread_mutex_lock(&w->m);
  while (!w->on && us) if ((us == kForever ? pthread_cond_wait(&w->c, &w->m) : pthread_cond_timedwait(&w->c, &w->m, &end)) == ETIMEDOUT) break;
  bool woken = w->on;
  w->on = false;
  pthread_mutex_unlock(&w->m);
  return woken;
}
#endif
bool port::freeSpace(const char *folder, uint64_t *bytes) { struct statvfs s; if (statvfs(folder, &s)) return false; *bytes = static_cast<uint64_t>(s.f_bavail) * s.f_frsize; return true; }
void port::setTimeZone(const char *tz) { setenv("TZ", tz, 1); tzset(); }
bool port::replaceFile(const char *from, const char *to) { return rename(from, to) == 0; }

void port::serialWrite(const char *data, size_t size) {
  while (size) {
    ssize_t n = ::write(1, data, size);
    if (n > 0) { data += n; size -= static_cast<size_t>(n); }
    else if (later()) port::sleep(200);
    else return;
  }
}
int port::serialWaiting() { int n = 0; return ioctl(0, FIONREAD, &n) ? 0 : n; }
int port::serialRead() { unsigned char c; return serialWaiting() > 0 && ::read(0, &c, 1) == 1 ? c : -1; }

void port::closeSocket(int s) { ::close(s); }
void port::endSending(int s) { shutdown(s, SHUT_WR); }
bool port::waitFor(int s, int ms) { pollfd p = {s, POLLIN, 0}; return poll(&p, 1, ms) > 0; }
int port::bytesWaiting(int s) { int n = 0; return ioctl(s, FIONREAD, &n) ? 0 : n; }
#endif

// ---------- sockets, the same everywhere ----------
int port::connectServer() {
  const char *number = getenv("SIM_PORT");
  int s = static_cast<int>(socket(AF_INET, SOCK_STREAM, 0)), on = 1;
  if (s < 0) return -1;
  sockaddr_in a = address(htonl(INADDR_LOOPBACK), static_cast<uint16_t>(number ? atoi(number) : 0));
  if (::connect(s, reinterpret_cast<sockaddr *>(&a), sizeof a)) { closeSocket(s); return -1; }
  setsockopt(s, IPPROTO_TCP, TCP_NODELAY, reinterpret_cast<const char *>(&on), sizeof on);
  neverWait(s);
  return s;
}
int port::udpSocket() {
  int s = static_cast<int>(socket(AF_INET, SOCK_DGRAM, 0));
  if (s >= 0) neverWait(s);
  return s;
}
int port::send(int s, const void *data, size_t size) {
  auto n = ::send(s, static_cast<const char *>(data), size, kNoSignal);
  return n >= 0 ? static_cast<int>(n) : later() ? 0 : -1;
}
int port::receive(int s, void *data, size_t size, bool keep) {
  auto n = ::recv(s, static_cast<char *>(data), size, keep ? MSG_PEEK : 0);
  return n > 0 ? static_cast<int>(n) : n < 0 && later() ? 0 : -1;
}
bool port::sendTo(int s, uint32_t ip, uint16_t port, const void *data, size_t size) {
  sockaddr_in a = address(ip, port);
  return ::sendto(s, static_cast<const char *>(data), size, 0, reinterpret_cast<sockaddr *>(&a), sizeof a) == static_cast<decltype(::sendto(0, nullptr, 0, 0, nullptr, 0))>(size);
}
int port::receiveFrom(int s, void *data, size_t size, uint32_t *ip, uint16_t *port) {
  sockaddr_in a = {};
  socklen_t length = sizeof a;
  auto n = ::recvfrom(s, static_cast<char *>(data), size, 0, reinterpret_cast<sockaddr *>(&a), &length);
  if (n <= 0) return 0;
  *ip = static_cast<uint32_t>(a.sin_addr.s_addr);
  *port = ntohs(a.sin_port);
  return static_cast<int>(n);
}
