// The build puts this file in front of every C++ file.
// On the board, strstr() and its relatives return "char *". The libraries of macOS, Linux and Windows return
// "const char *" for a constant text, and then some Arduino libraries do not compile. So they get these instead.
#pragma once
// The clock of a board starts in 1970, until configTime() or settimeofday() sets it. So a sketch gets the clock of the board, not the one of the computer.
// It must be here, in front of <time.h>. The functions are in core.cpp. On Windows time() is a part of the header itself, and stays as it is.
#if defined(__APPLE__) && defined(__clang__)   // here the name needs the underscore that macOS puts in front of every name
#pragma redefine_extname time _simTime
#pragma redefine_extname gettimeofday _simGetTimeOfDay
#elif !defined(_WIN32)
#pragma redefine_extname time simTime
#pragma redefine_extname gettimeofday simGetTimeOfDay
#endif
#include <cstring>
#include <string>
#include <string.h>

inline char *boardStrstr(const char *a, const char *b) { return const_cast<char *>(strstr(a, b)); }
inline char *boardStrchr(const char *a, int c) { return const_cast<char *>(strchr(a, c)); }
inline char *boardStrrchr(const char *a, int c) { return const_cast<char *>(strrchr(a, c)); }
inline char *boardStrpbrk(const char *a, const char *b) { return const_cast<char *>(strpbrk(a, b)); }
// The board has strlcpy() and strlcat(). Windows does not, and Linux only since 2023 (glibc 2.38). As templates, they step back when a library brings its own.
inline size_t boardStrlcpy(char *to, const char *from, size_t size) { size_t n = strlen(from); if (size) { size_t part = n < size ? n : size - 1; memcpy(to, from, part); to[part] = 0; } return n; }
inline size_t boardStrlcat(char *to, const char *from, size_t size) { size_t has = 0; while (has < size && to[has]) has++; return has + (has < size ? boardStrlcpy(to + has, from, size - has) : strlen(from)); }
#if defined(__GLIBC__) && defined(__GLIBC_PREREQ)
#if !__GLIBC_PREREQ(2, 38)
#define SIM_NO_STRLCPY
#endif
#elif defined(_WIN32)
#define SIM_NO_STRLCPY
#endif
#ifdef SIM_NO_STRLCPY
template <int = 0> size_t strlcpy(char *to, const char *from, size_t size) { return boardStrlcpy(to, from, size); }
template <int = 0> size_t strlcat(char *to, const char *from, size_t size) { return boardStrlcat(to, from, size); }
#endif
namespace std { using ::boardStrstr; using ::boardStrchr; using ::boardStrrchr; using ::boardStrpbrk; }
#define strstr boardStrstr
#define strchr boardStrchr
#define strrchr boardStrrchr
#define strpbrk boardStrpbrk
