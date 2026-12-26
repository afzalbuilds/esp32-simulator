// Inside of the runtime. Everything that Windows does in another way than macOS and Linux is in port.cpp, and only there.
#pragma once
#include <cstddef>
#include <cstdint>

namespace port {

void begin();                       // the first call of the program
[[noreturn]] void quit(int code);   // ends at once
uint64_t micros();                  // never goes back
void sleep(uint64_t microseconds);
uint32_t random();
void setTimeZone(const char *tz);
bool replaceFile(const char *from, const char *to);

// Serial is stdin and stdout.
void serialWrite(const char *data, size_t size);
int serialWaiting();
int serialRead();                   // -1 = nothing there

// A socket is a number, -1 means none. send and receive never wait. They return the number of bytes,
// 0 = not possible at the moment, -1 = the connection has ended.
int connectServer();                // to the server of the simulator, on this computer
int udpSocket();
void closeSocket(int s);
void endSending(int s);
bool waitFor(int s, int milliseconds);
int bytesWaiting(int s);
int send(int s, const void *data, size_t size);
int receive(int s, void *data, size_t size, bool keep = false);
bool sendTo(int s, uint32_t ip, uint16_t port, const void *data, size_t size);
int receiveFrom(int s, void *data, size_t size, uint32_t *ip, uint16_t *port);
bool findHost(const char *name, uint32_t *ip);

}  // namespace port
