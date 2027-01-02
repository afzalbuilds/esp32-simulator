// The few functions of the C library that the chip needs, for WebAssembly without any library.
#pragma once
#include <stdarg.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
typedef struct { int none; } FILE;
#define stderr ((FILE*)0)
#define NAN __builtin_nan("")
#define INFINITY __builtin_inf()
#define isnan(x) __builtin_isnan(x)
#define isinf(x) __builtin_isinf(x)
#define floor __builtin_floor
#define ceil __builtin_ceil
#define trunc __builtin_trunc
#define fabs __builtin_fabs
#define sqrt __builtin_sqrt
#define abort() __builtin_trap()
#define memcpy __builtin_memcpy
#define memmove __builtin_memmove
#define memset __builtin_memset

// Memory: blocks of 16, 32, 64 ... bytes. A block that is free waits for the next wish of the same size.
extern uint8_t __heap_base;
static uint8_t* heap = &__heap_base; static void* waiting_blocks[32];
static void* malloc(size_t n) {
  int size = 4; while (((size_t)16 << (size - 4)) < n + 16) size++;
  void* p = waiting_blocks[size];
  if (p) { waiting_blocks[size] = *(void**)p; return p; }
  size_t bytes = (size_t)16 << (size - 4); if (bytes > 65536) { bytes = (n + 31) & ~(size_t)15; size = 31; } // big ones are never used again
  p = (void*)(((uintptr_t)heap + 15) & ~(uintptr_t)15);
  size_t end = (uintptr_t)p + bytes, have = __builtin_wasm_memory_size(0) << 16;
  if (end > have && __builtin_wasm_memory_grow(0, ((end - have) >> 16) + 1) == (size_t)-1) __builtin_trap();
  heap = (uint8_t*)end; *(uint32_t*)p = size;
  return (uint8_t*)p + 16;
}
static void* calloc(size_t n, size_t each) { void* p = malloc(n * each); memset(p, 0, n * each); return p; }
static void free(void* p) { if (!p) return; int size = *(uint32_t*)((uint8_t*)p - 16); *(void**)p = waiting_blocks[size]; waiting_blocks[size] = p; }
static size_t strlen(const char* s) { size_t n = 0; while (s[n]) n++; return n; }
static int strcmp(const char* a, const char* b) { while (*a && *a == *b) a++, b++; return *(const uint8_t*)a - *(const uint8_t*)b; }
static int memcmp(const void* a, const void* b, size_t n) { const uint8_t *p = a, *q = b; for (; n; n--, p++, q++) if (*p != *q) return *p - *q; return 0; }
static double round(double x) { return floor(x + 0.5); }
/** The rest of a division, for the numbers that the emulator has: whole ones, and a clock. */
static double fmod(double x, double y) { if (fabs(x) < 9e15 && fabs(y) < 9e15 && x == trunc(x) && y == trunc(y) && y) return (double)((int64_t)x % (int64_t)y); return x - trunc(x / y) * y; }
/** Only for whole powers, as the emulator needs them. */
static double pow(double x, double n) {
  if (x == 2 && n > -1000 && n < 1000) { union { uint64_t bits; double value; } p = { (uint64_t)(1023 + (int)n) << 52 }; return p.value; }
  double r = 1; for (int i = n < 0 ? -(int)n : (int)n; i; i--) r *= x; return n < 0 ? 1 / r : r;
}
// The emulator can also read files and write messages. Here nobody calls these functions.
#define SEEK_SET 0
#define SEEK_END 2
static FILE* fopen(const char* path, const char* mode) { return 0; }
static size_t fread(void* to, size_t size, size_t n, FILE* f) { return 0; }
static int fseek(FILE* f, long to, int from) { return 0; }
static long ftell(FILE* f) { return 0; }
static int fclose(FILE* f) { return 0; }
static char* strdup(const char* s) { return (char*)s; }
static char* strtok_r(char* s, const char* by, char** rest) { return 0; }
static int vsnprintf(char* to, size_t n, const char* s, va_list all) { if (n) *to = 0; return 0; }
static unsigned long strtoul(const char* s, char** end, int base) { return 0; }
