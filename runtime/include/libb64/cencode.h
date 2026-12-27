// Base64 in the form that some libraries expect. Own code, only the names are the same.
#pragma once
#include <stddef.h>
#define base64_encode_expected_len_nonewlines(n) ((((4 * (n)) / 3) + 3) & ~3)
#define base64_encode_expected_len(n) base64_encode_expected_len_nonewlines(n)
typedef struct { unsigned char rest[3]; int count; } base64_encodestate;
#ifdef __cplusplus
extern "C" {
#endif
void base64_init_encodestate(base64_encodestate *state);
void base64_init_encodestate_nonewlines(base64_encodestate *state);
int base64_encode_block(const char *in, int size, char *out, base64_encodestate *state);
int base64_encode_blockend(char *out, base64_encodestate *state);
int base64_encode_chars(const char *in, int size, char *out);
#ifdef __cplusplus
}
#endif
