#pragma once
#include "md.h"
typedef mbedtls_md_context_t mbedtls_sha1_context;
#ifdef __cplusplus
extern "C" {
#endif
void mbedtls_sha1_init(mbedtls_sha1_context *c);
void mbedtls_sha1_free(mbedtls_sha1_context *c);
int mbedtls_sha1_starts(mbedtls_sha1_context *c);
int mbedtls_sha1_update(mbedtls_sha1_context *c, const unsigned char *data, size_t size);
int mbedtls_sha1_finish(mbedtls_sha1_context *c, unsigned char *out);
int mbedtls_sha1(const unsigned char *data, size_t size, unsigned char *out);
#ifdef __cplusplus
}
#endif
