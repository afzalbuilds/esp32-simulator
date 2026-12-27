// The chip has a helper for SHA. Here the usual functions do its work.
#pragma once
#include "mbedtls/sha1.h"
#include "mbedtls/sha256.h"
typedef enum { SHA1 = 0, SHA2_256 } esp_sha_type;
static inline void esp_sha(esp_sha_type type, const unsigned char *input, size_t size, unsigned char *output) { if (type == SHA1) mbedtls_sha1(input, size, output); else mbedtls_sha256(input, size, output, 0); }
