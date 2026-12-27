// Checksums under the names of the library Mbed TLS: MD5, SHA-1 and SHA-256, also with a key (HMAC).
#pragma once
#include <stddef.h>
#include <stdint.h>
typedef enum { MBEDTLS_MD_NONE = 0, MBEDTLS_MD_MD5 = 3, MBEDTLS_MD_SHA1 = 5, MBEDTLS_MD_SHA256 = 9 } mbedtls_md_type_t;
typedef struct mbedtls_md_info_t mbedtls_md_info_t;
typedef struct { const mbedtls_md_info_t *info; void *state; unsigned char key[64]; } mbedtls_md_context_t;
#ifdef __cplusplus
extern "C" {
#endif
const mbedtls_md_info_t *mbedtls_md_info_from_type(mbedtls_md_type_t type);
unsigned char mbedtls_md_get_size(const mbedtls_md_info_t *info);
void mbedtls_md_init(mbedtls_md_context_t *c);
void mbedtls_md_free(mbedtls_md_context_t *c);
int mbedtls_md_setup(mbedtls_md_context_t *c, const mbedtls_md_info_t *info, int hmac);
int mbedtls_md_starts(mbedtls_md_context_t *c);
int mbedtls_md_update(mbedtls_md_context_t *c, const unsigned char *data, size_t size);
int mbedtls_md_finish(mbedtls_md_context_t *c, unsigned char *out);
int mbedtls_md(const mbedtls_md_info_t *info, const unsigned char *data, size_t size, unsigned char *out);
int mbedtls_md_hmac_starts(mbedtls_md_context_t *c, const unsigned char *key, size_t size);
int mbedtls_md_hmac_update(mbedtls_md_context_t *c, const unsigned char *data, size_t size);
int mbedtls_md_hmac_finish(mbedtls_md_context_t *c, unsigned char *out);
int mbedtls_md_hmac(const mbedtls_md_info_t *info, const unsigned char *key, size_t keySize, const unsigned char *data, size_t size, unsigned char *out);
#ifdef __cplusplus
}
#endif
