// The build puts this file in front of every C++ file.
// On the board, strstr() and its relatives return "char *". The libraries of macOS, Linux and Windows return
// "const char *" for a constant text, and then some Arduino libraries do not compile. So they get these instead.
#pragma once
#include <cstring>
#include <string>
#include <string.h>

inline char *boardStrstr(const char *a, const char *b) { return const_cast<char *>(strstr(a, b)); }
inline char *boardStrchr(const char *a, int c) { return const_cast<char *>(strchr(a, c)); }
inline char *boardStrrchr(const char *a, int c) { return const_cast<char *>(strrchr(a, c)); }
inline char *boardStrpbrk(const char *a, const char *b) { return const_cast<char *>(strpbrk(a, b)); }
namespace std { using ::boardStrstr; using ::boardStrchr; using ::boardStrrchr; using ::boardStrpbrk; }
#define strstr boardStrstr
#define strchr boardStrchr
#define strrchr boardStrrchr
#define strpbrk boardStrpbrk
