#pragma once
#include <string.h>
#define PROGMEM
#define PGM_P const char *
#define PGM_VOID_P const void *
#define PSTR(s) (s)
#define pgm_read_byte(a) (*(const unsigned char *)(a))
#define pgm_read_word(a) (*(const unsigned short *)(a))
#define pgm_read_dword(a) (*(const unsigned int *)(a))
#define pgm_read_float(a) (*(const float *)(a))
#define pgm_read_ptr(a) (*(const void *const *)(a))
#define pgm_read_byte_near(a) pgm_read_byte(a)
#define pgm_read_word_near(a) pgm_read_word(a)
#define pgm_read_dword_near(a) pgm_read_dword(a)
#define pgm_read_float_near(a) pgm_read_float(a)
#define pgm_read_ptr_near(a) pgm_read_ptr(a)
#define pgm_read_byte_far(a) pgm_read_byte(a)
#define pgm_read_word_far(a) pgm_read_word(a)
#define pgm_read_dword_far(a) pgm_read_dword(a)
#define pgm_read_float_far(a) pgm_read_float(a)
#define pgm_read_ptr_far(a) pgm_read_ptr(a)
#define pgm_get_far_address(a) (a)
#define strcpy_P strcpy
#define strncpy_P strncpy
#define strcmp_P strcmp
#define strncmp_P strncmp
#define strlen_P strlen
#define strcat_P strcat
#define strstr_P strstr
#define memcpy_P memcpy
#define memcmp_P memcmp
#define memmem_P memmem
#define memccpy_P memccpy
#define strncat_P strncat
#define strnlen_P strnlen
#define strcasecmp_P strcasecmp
#define strncasecmp_P strncasecmp
#define printf_P printf
#define sprintf_P sprintf
#define snprintf_P snprintf
#define vsnprintf_P vsnprintf
