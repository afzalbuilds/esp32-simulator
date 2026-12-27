#pragma once
#include "HashBuilder.h"
#define ESP_ROM_MD5_DIGEST_LEN 16
class MD5Builder : public HashBuilder { public: MD5Builder() : HashBuilder(5, 16) {} };
