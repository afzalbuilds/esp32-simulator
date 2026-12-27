#pragma once
#include "md.h"
typedef mbedtls_md_context_t mbedtls_md5_context;
#ifdef __cplusplus
extern "C" {
#endif
void mbedtls_md5_init(mbedtls_md5_context *c);
void mbedtls_md5_free(mbedtls_md5_context *c);
int mbedtls_md5_starts(mbedtls_md5_context *c);
int mbedtls_md5_update(mbedtls_md5_context *c, const unsigned char *data, size_t size);
int mbedtls_md5_finish(mbedtls_md5_context *c, unsigned char *out);
int mbedtls_md5(const unsigned char *data, size_t size, unsigned char *out);
#ifdef __cplusplus
}
#endif
