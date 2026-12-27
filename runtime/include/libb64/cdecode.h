#pragma once
#include <stddef.h>
#define base64_decode_expected_len(n) (((n) * 3) / 4)
#ifdef __cplusplus
extern "C" {
#endif
int base64_decode_chars(const char *in, int size, char *out);
#ifdef __cplusplus
}
#endif
