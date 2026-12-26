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
#endif
#include <sys/ioctl.h>
#include <sys/socket.h>
#include <unistd.h>
#endif
#include <chrono>
#include <csignal>
#include <cstdio>
#include <cstdlib>
#include <ctime>
#include <random>

#include "port.h"

// ---------- the same everywhere ----------
uint64_t port::micros() {
  using namespace std::chrono;
  return static_cast<uint64_t>(duration_cast<microseconds>(steady_clock::now().time_since_epoch()).count());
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
void port::sleep(uint64_t us) {
  // Sleep() can only wait for steps of 1 to 16 ms. This timer exists since Windows 10, version 1803.
  static thread_local HANDLE timer = CreateWaitableTimerExW(nullptr, nullptr, CREATE_WAITABLE_TIMER_HIGH_RESOLUTION, TIMER_ALL_ACCESS);
  LARGE_INTEGER due;
  due.QuadPart = -static_cast<LONGLONG>(us) * 10;
  if (timer && us && SetWaitableTimer(timer, &due, 0, nullptr, nullptr, FALSE)) WaitForSingleObject(timer, INFINITE);
  else Sleep(static_cast<DWORD>((us + 999) / 1000));
}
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
