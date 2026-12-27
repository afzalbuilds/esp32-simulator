// Numbers for the network have their biggest byte first.
#pragma once
#include <stdint.h>
static inline uint16_t lwip_htons(uint16_t x) { return (uint16_t)(x << 8 | x >> 8); }
static inline uint32_t lwip_htonl(uint32_t x) { return (uint32_t)lwip_htons((uint16_t)x) << 16 | lwip_htons((uint16_t)(x >> 16)); }
#define lwip_ntohs(x) lwip_htons(x)
#define lwip_ntohl(x) lwip_htonl(x)
#ifndef htons
#define htons(x) lwip_htons(x)
#endif
#ifndef ntohs
#define ntohs(x) lwip_htons(x)
#endif
#ifndef htonl
#define htonl(x) lwip_htonl(x)
#endif
#ifndef ntohl
#define ntohl(x) lwip_htonl(x)
#endif
