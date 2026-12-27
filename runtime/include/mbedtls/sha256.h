#pragma once
#include "md.h"
typedef mbedtls_md_context_t mbedtls_sha256_context;
#ifdef __cplusplus
extern "C" {
#endif
void mbedtls_sha256_init(mbedtls_sha256_context *c);
void mbedtls_sha256_free(mbedtls_sha256_context *c);
int mbedtls_sha256_starts(mbedtls_sha256_context *c, int is224);
int mbedtls_sha256_update(mbedtls_sha256_context *c, const unsigned char *data, size_t size);
int mbedtls_sha256_finish(mbedtls_sha256_context *c, unsigned char *out);
int mbedtls_sha256(const unsigned char *data, size_t size, unsigned char *out, int is224);
#ifdef __cplusplus
}
#endif
